import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { AppDb } from '../../src/db/dexie.ts';
import { DB_VERSIONS } from '../../src/db/migrations.ts';

/**
 * Every Dexie version must open on a database written by the version before it, without losing
 * rows or indexes (AGENTS.md: a schema change needs a new version() and a migration test). The test
 * is generic: add a version to DB_VERSIONS and it is checked automatically. A new table also needs
 * a sample row below, which keeps the data it holds covered by the contract.
 */
const T = 1_767_225_600_000;
const SEEDS: Record<string, Record<string, unknown>> = {
  folders: { id: 'f1', parentId: 'f0', name: 'F', position: 0, createdAt: T, updatedAt: T },
  decks: {
    id: 'd1',
    folderId: 'f1',
    title: 'D',
    createdAt: T,
    updatedAt: T,
    origin: { source: 'gizmo', gizmoId: 'g-deck' },
  },
  cards: {
    id: 'c1',
    deckId: 'd1',
    position: 0,
    type: 'qa',
    starred: false,
    createdAt: T,
    updatedAt: T,
    content: { question: { md: 'Q' } },
    contentHash: 'h',
    origin: { source: 'gizmo', gizmoId: 'g-card' },
  },
  schedule: {
    cardId: 'c1',
    due: T,
    state: 2,
    stability: 3,
    stabilityFast: 0,
    difficulty: 5,
    scheduledDays: 3,
    learningStep: 0,
    reps: 1,
    lapses: 0,
    lastReview: T,
  },
  reviewLogs: { id: 'r1', cardId: 'c1', deckId: 'd1', reviewedAt: T, rating: 3, correct: true },
  media: { id: 'a'.repeat(64), mime: 'image/png', size: 1 },
  settings: { key: 'lastBackupAt', value: T },
  importRuns: { id: 'i1', source: 'gizmo', startedAt: T, finishedAt: T, mode: 'merge' },
  deletions: { kind: 'card', id: 'c9', gizmoId: 'g-gone', deletedAt: T },
  mascots: {
    id: 'b'.repeat(64),
    name: 'Blob',
    mime: 'image/png',
    width: 64,
    height: 64,
    animated: false,
    addedAt: T,
  },
  gemLedger: { id: 'seed', at: T, kind: 'grant', gems: 494, item: 'freeze', qty: 1 },
};

type IndexInfo = { name: string; keyPath: string | string[] };

describe('Dexie version contract', () => {
  it('lists versions once, in increasing order, starting at 1', () => {
    const numbers = DB_VERSIONS.map((v) => v.version);
    expect(numbers[0]).toBe(1);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    expect(new Set(numbers).size).toBe(numbers.length);
  });

  const upgrades = DB_VERSIONS.filter((v) => v.version > 1).map((v) => v.version);
  it.each(upgrades)(
    "version %i opens on the previous version's database and keeps its data",
    async (n) => {
      const name = `contract-v${n}-${Date.now()}`;
      const before = new AppDb(
        name,
        DB_VERSIONS.filter((v) => v.version < n),
      );
      const seeded = new Map<string, Record<string, unknown>>();
      const indexes = new Map<string, IndexInfo[]>();
      await before.open();
      for (const table of before.tables) {
        const found = SEEDS[table.name];
        expect(found, `add a sample row for the "${table.name}" table to SEEDS`).toBeDefined();
        await table.put(found as Record<string, unknown>);
        const seed = found as Record<string, unknown>;
        seeded.set(table.name, seed);
        const list = table.schema.indexes.map((i) => ({
          name: i.name,
          keyPath: i.keyPath as string | string[],
        }));
        indexes.set(table.name, list);
        for (const index of list) {
          for (const path of ([] as string[]).concat(index.keyPath)) {
            expect(
              Dexie.getByKeyPath(seed, path),
              `the sample row for "${table.name}" must set "${path}" so index "${index.name}" is exercised`,
            ).toBeDefined();
          }
        }
      }
      before.close();

      const after = new AppDb(name);
      try {
        await after.open();
        expect(after.verno).toBe(DB_VERSIONS.at(-1)?.version);
        for (const [tableName, seed] of seeded) {
          const table = after.table(tableName);
          expect(await table.toArray(), `rows of "${tableName}" survive`).toEqual([seed]);
          for (const index of indexes.get(tableName) ?? []) {
            if (!table.schema.idxByName[index.name]) continue; // a later version removed it on purpose
            expect(
              await table.orderBy(index.name).count(),
              `index ${tableName}.${index.name}`,
            ).toBe(1);
          }
        }
      } finally {
        await after.delete();
      }
    },
  );
});
