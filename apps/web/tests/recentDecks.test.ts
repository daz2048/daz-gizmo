import { describe, expect, it } from 'vitest';
import { recentDecks } from '../src/features/home/recentDecks.ts';
import { createDeck } from '../src/db/repositories/decks.ts';
import { DAY, NOW, freshDb } from './helpers.ts';

describe('recentDecks', () => {
  it('lists studied decks by latest review, then the rest by latest edit', async () => {
    const db = freshDb();
    const a = await createDeck(db, { title: 'A' }, NOW - 5 * DAY);
    const b = await createDeck(db, { title: 'B' }, NOW - 4 * DAY);
    const c = await createDeck(db, { title: 'C' }, NOW - 1 * DAY);
    const d = await createDeck(db, { title: 'D' }, NOW - 3 * DAY);
    const log = (id: string, deckId: string, reviewedAt: number) =>
      db.reviewLogs.put({
        id,
        cardId: `card-${id}`,
        deckId,
        rating: 3,
        state: 2,
        reviewedAt,
        due: reviewedAt + DAY,
        scheduledDays: 1,
        stability: 1,
        difficulty: 5,
        questionKind: 'flashcard',
        correct: true,
        durationMs: 1000,
      });
    await log('r1', a.id, NOW - 2 * DAY);
    await log('r2', b.id, NOW - 1 * DAY);
    await log('r3', a.id, NOW - 6 * 3_600_000);

    const order = (await recentDecks(db, NOW, 4)).map((r) => r.deck.title);
    expect(order).toEqual(['A', 'B', 'C', 'D']);
    expect((await recentDecks(db, NOW, 3)).map((r) => r.deck.id)).toEqual([a.id, b.id, c.id]);
    expect(d.title).toBe('D');
  });

  it('is empty without decks', async () => {
    expect(await recentDecks(freshDb(), NOW)).toEqual([]);
  });
});
