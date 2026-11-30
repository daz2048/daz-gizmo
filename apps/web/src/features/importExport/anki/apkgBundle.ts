import { ankiToDrafts, draftsToBundle, type ImportNotes, type Media } from '@julia-studyfox/core';
import type { SqlJsStatic } from 'sql.js';
import { bytesToBase64, sha256Hex } from '../../../lib/binary.ts';
import { validateBundle, type PreparedBundle } from '../importBundle.ts';
import { readApkg } from './readApkg.ts';

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
};

const IMG_SRC = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

const lookupNames = (src: string): string[] => {
  const names = [src];
  try {
    names.push(decodeURIComponent(src));
  } catch {
    // keep the raw name only
  }
  return names;
};

export interface ApkgImport {
  /** Null when the package holds no note this import can read. */
  prepared: PreparedBundle | null;
  notes: ImportNotes;
  /** Notes the package holds, before skipping any. */
  noteCount: number;
}

/** Reads an Anki package into a content-only bundle: notes become cards, images keep their bytes, scheduling is left out. */
export async function apkgToBundle(
  data: Uint8Array,
  SQL: SqlJsStatic,
  now = Date.now(),
): Promise<ApkgImport> {
  const { collection, media } = readApkg(data, SQL);

  // Hash only the images the notes actually show.
  const referenced = new Set<string>();
  for (const note of collection.notes) {
    for (const field of note.fields) {
      for (const m of field.matchAll(IMG_SRC)) {
        const src = m[1] ?? m[2] ?? m[3];
        if (src) lookupNames(src.replace(/&amp;/g, '&')).forEach((n) => referenced.add(n));
      }
    }
  }
  const byName = new Map<string, string>();
  const mediaById = new Map<string, Media>();
  for (const name of referenced) {
    const bytes = media.get(name);
    const mime = IMAGE_MIME[(name.split('.').pop() ?? '').toLowerCase()];
    if (!bytes || !mime) continue;
    const id = await sha256Hex(bytes);
    byName.set(name, id);
    if (!mediaById.has(id)) {
      mediaById.set(id, { id, mime, size: bytes.length, dataBase64: bytesToBase64(bytes) });
    }
  }

  const { drafts, notes } = ankiToDrafts(collection, {
    image: (src) =>
      lookupNames(src)
        .map((n) => byName.get(n))
        .find((id) => id !== undefined),
  });
  const bundle = draftsToBundle(drafts, { now, media: mediaById });
  const prepared: PreparedBundle | null =
    drafts.length === 0 ? null : validateBundle(bundle, await sha256Hex(data));
  return { prepared, notes, noteCount: collection.notes.length };
}
