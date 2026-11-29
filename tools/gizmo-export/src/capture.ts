import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { redactJson, redactUrl, urlPattern } from './redact.ts';

/** One recorded API response. URL and body are already redacted. */
export interface RawResponse {
  seq: number;
  url: string;
  pattern: string;
  method: string;
  status: number;
  capturedAt: number;
  contentType?: string;
  body: unknown;
}

export type CaptureSink = (capture: RawResponse) => void | Promise<void>;

export interface ResponseInfo {
  url: string;
  method: string;
  status: number;
  contentType: string | undefined;
  bodyText: string;
  capturedAt: number;
}

export const isJsonContentType = (contentType: string | undefined): boolean =>
  /json/i.test(contentType ?? '');

/** Returns undefined for anything that is not a parseable JSON response. */
export function captureFromResponse(info: ResponseInfo, seq: number): RawResponse | undefined {
  if (!isJsonContentType(info.contentType)) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(info.bodyText);
  } catch {
    return undefined;
  }
  return {
    seq,
    url: redactUrl(info.url),
    pattern: urlPattern(info.url),
    method: info.method.toUpperCase(),
    status: info.status,
    capturedAt: info.capturedAt,
    ...(info.contentType ? { contentType: info.contentType.split(';')[0]?.trim() ?? '' } : {}),
    body: redactJson(body),
  };
}

export function slugFor(pattern: string): string {
  const slug = pattern
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'response';
}

export const responseFileName = (capture: Pick<RawResponse, 'seq' | 'pattern'>): string =>
  `${String(capture.seq).padStart(5, '0')}-${slugFor(capture.pattern)}.json`;

export interface RunManifest {
  runId: string;
  mode: 'assisted' | 'auto' | 'recon';
  startedAt: number;
  finishedAt?: number;
  responseCount: number;
  endpoints: Record<string, number>;
  stoppedBy?: string;
}

/** Writes captures to `<dir>/responses/` plus `<dir>/manifest.json`; reopening resumes the sequence. */
export class RawStore {
  private constructor(
    readonly dir: string,
    private readonly manifest: RunManifest,
    private nextSeq: number,
  ) {}

  static async open(dir: string, runId: string, mode: RunManifest['mode'], now = Date.now()) {
    await mkdir(join(dir, 'responses'), { recursive: true });
    let manifest: RunManifest = { runId, mode, startedAt: now, responseCount: 0, endpoints: {} };
    try {
      manifest = {
        ...manifest,
        ...(JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as RunManifest),
      };
      delete manifest.finishedAt;
      delete manifest.stoppedBy;
    } catch {
      // fresh run
    }
    const existing = (await readdir(join(dir, 'responses'))).map((f) => Number.parseInt(f, 10));
    const nextSeq = Math.max(0, ...existing.filter(Number.isFinite)) + 1;
    return new RawStore(dir, manifest, nextSeq);
  }

  get count(): number {
    return this.manifest.responseCount;
  }

  allocateSeq(): number {
    return this.nextSeq++;
  }

  async write(capture: RawResponse): Promise<void> {
    await writeFile(
      join(this.dir, 'responses', responseFileName(capture)),
      `${JSON.stringify(capture, null, 2)}\n`,
      'utf8',
    );
    this.manifest.responseCount += 1;
    this.manifest.endpoints[capture.pattern] = (this.manifest.endpoints[capture.pattern] ?? 0) + 1;
  }

  endpoints(): Record<string, number> {
    return { ...this.manifest.endpoints };
  }

  async finish(stoppedBy?: string, now = Date.now()): Promise<void> {
    this.manifest.finishedAt = now;
    if (stoppedBy) this.manifest.stoppedBy = stoppedBy;
    const file = join(this.dir, 'manifest.json');
    await writeFile(`${file}.tmp`, `${JSON.stringify(this.manifest, null, 2)}\n`, 'utf8');
    await rename(`${file}.tmp`, file);
  }
}
