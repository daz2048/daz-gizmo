import type Dexie from 'dexie';
import type { Transaction } from 'dexie';

export interface DbVersion {
  version: number;
  /** Only the tables whose schema changed need to be listed from v2 onwards. */
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => PromiseLike<unknown> | void;
}

// `starred` is deliberately not indexed: booleans are not valid IndexedDB keys, so such an
// index would stay empty. Starred cards are found by filtering the (small) per-deck result.
export const V1_STORES = {
  folders: 'id, parentId',
  decks: 'id, folderId, origin.gizmoId',
  cards: 'id, deckId, [deckId+position], origin.gizmoId',
  schedule: 'cardId, due, state, [state+due]',
  reviewLogs: 'id, cardId, reviewedAt, deckId',
  media: 'id',
  settings: 'key',
  importRuns: 'id, startedAt',
} as const;

/** Append new versions here; never edit an existing entry once data has shipped. */
export const DB_VERSIONS: DbVersion[] = [
  { version: 1, stores: V1_STORES },
  // Remembers deleted decks and cards so imports do not bring them back and their history stays valid.
  { version: 2, stores: { deletions: '[kind+id]' } },
  // Home-page mascots the user uploaded; their bytes live in `media` under the same sha-256 id.
  { version: 3, stores: { mascots: 'id' } },
  // Gem grants, purchases and uses; earned gems are derived from review logs and never stored.
  { version: 4, stores: { gemLedger: 'id, at, kind' } },
];

export function applyVersions(db: Dexie, versions: readonly DbVersion[]): void {
  for (const v of [...versions].sort((a, b) => a.version - b.version)) {
    const version = db.version(v.version).stores(v.stores);
    if (v.upgrade) version.upgrade(v.upgrade);
  }
}
