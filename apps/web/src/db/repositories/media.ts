import { readBlob, sha256OfBlob } from '../../lib/binary.ts';
import type { AppDb } from '../dexie.ts';
import type { MediaRow } from '../types.ts';

export const getMedia = (db: AppDb, id: string) => db.media.get(id);

/**
 * Stores an image keyed by the sha-256 of its bytes. Re-adding the same image is a no-op, and a
 * metadata-only row (listed by a bundle, bytes not loaded yet) is completed with the blob.
 */
export async function putMediaBlob(
  db: AppDb,
  blob: Blob,
  opts: { id?: string; mime?: string; sourceUrl?: string; data?: ArrayBuffer } = {},
): Promise<MediaRow> {
  const id = opts.id ?? (await sha256OfBlob(blob));
  const data = opts.data ?? (await readBlob(blob));
  return db.transaction('rw', db.media, async () => {
    const existing = await db.media.get(id);
    if (existing?.blob) return existing;
    const row: MediaRow = {
      id,
      mime: existing?.mime ?? (opts.mime || blob.type || 'application/octet-stream'),
      size: blob.size,
      blob: data,
      ...(existing?.sourceUrl || opts.sourceUrl
        ? { sourceUrl: existing?.sourceUrl ?? opts.sourceUrl }
        : {}),
    };
    await db.media.put(row);
    return row;
  });
}

export async function countMissingMediaBlobs(db: AppDb): Promise<number> {
  return db.media.filter((m) => !m.blob).count();
}
