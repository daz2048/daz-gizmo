import { unzipSync } from 'fflate';
import type { SqlJsStatic } from 'sql.js';
import type { AnkiCollection } from '@julia-studyfox/core';

export type ApkgErrorCode = 'notApkg' | 'modern' | 'noCollection' | 'tooBig' | 'unreadable';

export class ApkgError extends Error {
  constructor(readonly code: ApkgErrorCode) {
    super(code);
  }
}

/** Limits for an untrusted package, checked against the zip's declared sizes before anything is inflated. */
export const MAX_UNPACKED_BYTES = 1_000_000_000;
export const MAX_ENTRIES = 200_000;

export interface ApkgContents {
  collection: AnkiCollection;
  /** Media files by the name notes use for them. */
  media: Map<string, Uint8Array>;
}

const COLLECTION_NAMES = ['collection.anki21', 'collection.anki2'];

interface ModelJson {
  name?: unknown;
  type?: unknown;
  flds?: { name?: unknown; ord?: unknown }[];
  tmpls?: unknown[];
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Reads a legacy Anki package (zip with a schema 11 `collection.anki2`/`.anki21` and numbered media files). */
export function readApkg(data: Uint8Array, SQL: SqlJsStatic): ApkgContents {
  const names = new Set<string>();
  let entries = 0;
  let unpacked = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (file) => {
        names.add(file.name);
        entries++;
        const wanted =
          COLLECTION_NAMES.includes(file.name) || file.name === 'media' || /^\d+$/.test(file.name);
        if (wanted) unpacked += file.originalSize;
        if (entries > MAX_ENTRIES || unpacked > MAX_UNPACKED_BYTES) throw new ApkgError('tooBig');
        return wanted;
      },
    });
  } catch (e) {
    if (e instanceof ApkgError) throw e;
    throw new ApkgError('notApkg');
  }

  const dbName = COLLECTION_NAMES.find((n) => files[n] !== undefined);
  if (!dbName) throw new ApkgError(names.has('collection.anki21b') ? 'modern' : 'noCollection');
  if (dbName === 'collection.anki2' && names.has('collection.anki21b'))
    throw new ApkgError('modern');

  const collection = readCollection(files[dbName] as Uint8Array, SQL);
  return { collection, media: readMedia(files) };
}

function readCollection(bytes: Uint8Array, SQL: SqlJsStatic): AnkiCollection {
  let db;
  try {
    db = new SQL.Database(bytes);
  } catch {
    throw new ApkgError('unreadable');
  }
  try {
    const col = db.exec('SELECT models, decks FROM col LIMIT 1')[0]?.values[0];
    if (!col) throw new ApkgError('unreadable');
    const modelsJson = JSON.parse(str(col[0])) as Record<string, ModelJson>;
    const decksJson = JSON.parse(str(col[1])) as Record<string, { name?: unknown }>;

    const models: Record<string, AnkiCollection['models'][string]> = {};
    for (const [id, m] of Object.entries(modelsJson)) {
      const fields = [...(m.flds ?? [])]
        .sort((a, b) => Number(a.ord ?? 0) - Number(b.ord ?? 0))
        .map((f) => str(f.name));
      models[id] = {
        name: str(m.name) || '(unnamed)',
        cloze: m.type === 1,
        fields,
        templates: m.tmpls?.length ?? 1,
      };
    }
    const decks: Record<string, string> = {};
    for (const [id, d] of Object.entries(decksJson)) decks[id] = str(d.name);

    const rows =
      db.exec(
        `SELECT n.guid, n.mid, n.flds, n.tags,
                (SELECT CASE WHEN c.odid != 0 THEN c.odid ELSE c.did END
                   FROM cards c WHERE c.nid = n.id ORDER BY c.ord LIMIT 1)
           FROM notes n ORDER BY n.id`,
      )[0]?.values ?? [];
    const notes = rows.map((r) => ({
      guid: str(r[0]),
      modelId: String(r[1]),
      fields: str(r[2]).split('\u001f'),
      tags: str(r[3]),
      deckId: r[4] === null ? '' : String(r[4]),
    }));
    return { decks, models, notes };
  } catch (e) {
    if (e instanceof ApkgError) throw e;
    throw new ApkgError('unreadable');
  } finally {
    db.close();
  }
}

function readMedia(files: Record<string, Uint8Array>): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  const mapFile = files['media'];
  if (!mapFile) return out;
  let map: Record<string, unknown>;
  try {
    map = JSON.parse(new TextDecoder().decode(mapFile)) as Record<string, unknown>;
  } catch {
    // A modern package stores this map as protobuf; the collection check has already refused those.
    return out;
  }
  for (const [index, name] of Object.entries(map)) {
    const bytes = files[index];
    if (bytes && typeof name === 'string') out.set(name, bytes);
  }
  return out;
}
