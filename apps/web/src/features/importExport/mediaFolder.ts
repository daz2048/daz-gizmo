import type { AppDb } from '../../db/dexie.ts';
import { putMediaBlob } from '../../db/repositories/media.ts';
import { sha256OfBlob } from '../../lib/binary.ts';

export interface MediaLoadResult {
  loaded: number;
  alreadyHad: number;
  ignored: string[];
  mismatched: string[];
}

const MEDIA_FILE = /^([a-f0-9]{64})(?:\.([a-z0-9]+))?$/i;

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
};

/**
 * Loads image bytes from files named `<sha256>.<ext>`. Each file is checked against the hash in
 * its name, so a renamed or damaged file cannot end up under the wrong id.
 */
export async function importMediaFiles(
  db: AppDb,
  files: readonly File[],
  onProgress?: (done: number, total: number) => void,
): Promise<MediaLoadResult> {
  const result: MediaLoadResult = { loaded: 0, alreadyHad: 0, ignored: [], mismatched: [] };
  let done = 0;
  for (const file of files) {
    onProgress?.(done++, files.length);
    const match = MEDIA_FILE.exec(file.name);
    if (!match) {
      result.ignored.push(file.name);
      continue;
    }
    const id = (match[1] as string).toLowerCase();
    if ((await db.media.get(id))?.blob) {
      result.alreadyHad++;
      continue;
    }
    if ((await sha256OfBlob(file)) !== id) {
      result.mismatched.push(file.name);
      continue;
    }
    const mime =
      file.type || MIME_BY_EXT[(match[2] ?? '').toLowerCase()] || 'application/octet-stream';
    await putMediaBlob(db, file, { id, mime });
    result.loaded++;
  }
  onProgress?.(files.length, files.length);
  return result;
}
