import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { checkRequest, type HostConfig, type KillSwitch, type Throttle } from '../guard.ts';
import { redactUrl } from '../redact.ts';
import { imageType, mediaKey } from './collect.ts';

export interface MediaEntry {
  sha256: string;
  mime: string;
  size: number;
}
/** `data/media/index.json`: media key (URL without signature params) -> downloaded file. */
export type MediaIndex = Record<string, MediaEntry>;

export interface FetchResult {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
}
/** Must not follow redirects itself; `downloadMedia` re-checks every hop against the guard. */
export type Fetcher = (url: string) => Promise<FetchResult>;

export interface MediaStore {
  exists(fileName: string): Promise<boolean>;
  write(fileName: string, bytes: Uint8Array): Promise<void>;
}

/** Files are content-addressed: `<sha256>.<ext>`. */
export const mediaFileName = (entry: MediaEntry): string =>
  `${entry.sha256}.${imageType(entry.mime, 'x')?.ext ?? 'bin'}`;

export function fsMediaStore(dir: string): MediaStore {
  return {
    async exists(fileName) {
      try {
        await stat(join(dir, fileName));
        return true;
      } catch {
        return false;
      }
    },
    async write(fileName, bytes) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, fileName), bytes);
    },
  };
}

export async function loadMediaIndex(file: string): Promise<MediaIndex> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as MediaIndex;
  } catch {
    return {};
  }
}

export async function saveMediaIndex(file: string, index: MediaIndex): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
  await rename(`${file}.tmp`, file);
}

const MAX_BYTES = 30 * 1024 * 1024;
const MAX_REDIRECTS = 3;

async function fetchFollowingAllowedRedirects(
  url: string,
  fetcher: Fetcher,
  config: HostConfig,
): Promise<FetchResult & { finalUrl: string }> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const verdict = checkRequest({ method: 'GET', url: current }, config);
    if (!verdict.allowed) throw new Error(`blocked: ${verdict.reason}`);
    const result = await fetcher(current);
    const location = result.headers['location'];
    if (result.status >= 300 && result.status < 400 && location) {
      current = new URL(location, current).toString();
      continue;
    }
    return { ...result, finalUrl: current };
  }
  throw new Error('too many redirects');
}

export interface DownloadDeps {
  fetcher: Fetcher;
  config: HostConfig;
  throttle: Throttle;
  killSwitch: KillSwitch;
  store: MediaStore;
  index: MediaIndex;
  /** Called after every index change so progress survives a crash. */
  onIndexChange?: (index: MediaIndex) => Promise<void> | void;
  onProgress?: (done: number, total: number, outcome: 'downloaded' | 'skipped' | 'failed') => void;
}

export interface DownloadReport {
  downloaded: number;
  skipped: number;
  failures: { url: string; error: string }[];
}

/**
 * Sequential, throttled download. Throws KillSwitchError on 429/403 (progress so far is kept
 * in `index`); every other problem is recorded as a per-URL failure.
 */
export async function downloadMedia(urls: string[], deps: DownloadDeps): Promise<DownloadReport> {
  const report: DownloadReport = { downloaded: 0, skipped: 0, failures: [] };
  const { index, store, killSwitch, throttle } = deps;
  let done = 0;
  const finish = (outcome: 'downloaded' | 'skipped' | 'failed') => {
    done += 1;
    deps.onProgress?.(done, urls.length, outcome);
  };

  for (const url of urls) {
    killSwitch.assertOk();
    const key = mediaKey(url);
    const known = index[key];
    if (known && (await store.exists(mediaFileName(known)))) {
      report.skipped += 1;
      finish('skipped');
      continue;
    }
    await throttle.wait();
    try {
      const result = await fetchFollowingAllowedRedirects(url, deps.fetcher, deps.config);
      killSwitch.checkStatus(result.status, redactUrl(url));
      killSwitch.assertOk();
      if (result.status !== 200) throw new Error(`HTTP ${result.status}`);
      if (result.body.byteLength === 0) throw new Error('empty response');
      if (result.body.byteLength > MAX_BYTES) throw new Error('larger than 30 MB');
      const type = imageType(result.headers['content-type'], result.finalUrl);
      if (!type)
        throw new Error(`not an image (${result.headers['content-type'] ?? 'no content-type'})`);

      const entry: MediaEntry = {
        sha256: createHash('sha256').update(result.body).digest('hex'),
        mime: type.mime,
        size: result.body.byteLength,
      };
      const fileName = mediaFileName(entry);
      if (!(await store.exists(fileName))) await store.write(fileName, result.body);
      index[key] = entry;
      await deps.onIndexChange?.(index);
      report.downloaded += 1;
      finish('downloaded');
    } catch (error) {
      if (killSwitch.tripped) throw error;
      report.failures.push({
        url: redactUrl(url),
        error: error instanceof Error ? error.message : String(error),
      });
      finish('failed');
    } finally {
      throttle.done();
    }
  }
  return report;
}
