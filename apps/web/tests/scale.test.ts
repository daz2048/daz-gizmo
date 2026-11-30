import { emptyBundle, type ExportBundle } from '@julia-studyfox/core';
import { describe, expect, it } from 'vitest';
import { countsPerDeck } from '../src/db/index.ts';
import { getSearchIndex, searchGrouped } from '../src/features/search/searchIndex.ts';
import { loadHomeStats } from '../src/features/stats/stats.ts';
import { importBundle } from '../src/features/importExport/importBundle.ts';
import { buildBackupBundle } from '../src/features/importExport/backup.ts';
import { buildStudyQueue } from '../src/features/study/queue.ts';
import { DAY, freshDb, NOW, qaCard, reviewLog, schedule } from './helpers.ts';

function bigBundle(decks: number, perDeck: number): ExportBundle {
  const b = emptyBundle('gizmo', NOW);
  for (let d = 0; d < decks; d++) {
    b.decks.push({
      id: `d${d}`,
      title: `Deck ${d}`,
      createdAt: NOW,
      updatedAt: NOW,
      origin: { source: 'gizmo', gizmoId: `g-d${d}` },
    });
    for (let c = 0; c < perDeck; c++) {
      const id = `c${d}-${c}`;
      b.cards.push(
        qaCard(id, `d${d}`, `Question ${d}/${c}`, `Answer ==term${d}x${c}== here`, {
          position: c,
          origin: { source: 'gizmo', gizmoId: `g-${id}` },
        }),
      );
    }
  }
  b.cards.forEach((card, i) => {
    if (i % 4 === 0) b.schedule.push(schedule(card.id, { due: NOW - (i % 7) * DAY }));
    if (i % 4 === 0)
      b.reviewLogs.push(
        reviewLog(`r${i}`, card.id, card.deckId, { state: 2, reviewedAt: NOW - (i % 30) * DAY }),
      );
  });
  return b;
}

// Generous wall-clock budgets on fake-indexeddb: they only catch accidental quadratic behaviour.
describe('2000+ cards', () => {
  it('imports, queries, searches and backs up without slowing to a crawl', async () => {
    const db = freshDb();
    const bundle = bigBundle(40, 55);
    expect(bundle.cards).toHaveLength(2200);

    const timed = async <T>(label: string, fn: () => Promise<T>, budgetMs: number): Promise<T> => {
      const start = performance.now();
      const result = await fn();
      const took = performance.now() - start;
      expect(took, `${label} took ${Math.round(took)}ms`).toBeLessThan(budgetMs);
      return result;
    };

    const first = await timed('import', () => importBundle(db, bundle), 15_000);
    expect(first.counts.cards.added).toBe(2200);
    const again = await timed('re-import', () => importBundle(db, bundle), 15_000);
    expect(again.counts.cards).toEqual({ added: 0, updated: 0, skipped: 2200 });
    expect(await db.cards.count()).toBe(2200);

    const counts = await timed('deck counts', () => countsPerDeck(db, NOW), 3_000);
    expect(counts.size).toBe(40);
    expect([...counts.values()].reduce((n, c) => n + c.total, 0)).toBe(2200);

    const queue = await timed(
      'queue',
      () => buildStudyQueue(db, { now: NOW, newPerDay: 20, timeZone: 'UTC' }),
      3_000,
    );
    expect(queue.newCount).toBe(20);
    expect(queue.dueCount).toBeGreaterThan(0);

    const stats = await timed('home stats', () => loadHomeStats(db, NOW, 'UTC'), 3_000);
    expect(stats.dueNow).toBe(queue.dueCount);

    const index = await timed('search index', () => getSearchIndex(db), 5_000);
    expect(searchGrouped(index, 'term7x12').cards[0]?.cardId).toBe('c7-12');

    const backup = await timed('backup', () => buildBackupBundle(db, { now: NOW }), 5_000);
    expect(backup.cards).toHaveLength(2200);
  }, 60_000);
});
