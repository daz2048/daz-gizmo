import { createScheduler, type CardScheduler } from '@julia-studyfox/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createCard, createDeck, archiveDeck } from '../src/db/index.ts';
import type { AppDb } from '../src/db/dexie.ts';
import {
  applyAnswer,
  commitAnswer,
  previewIntervals,
  REQUEUE_WINDOW_MS,
  undoAnswer,
} from '../src/features/study/answer.ts';
import { buildStudyQueue, selectQueue, type QueueItem } from '../src/features/study/queue.ts';
import {
  currentItem,
  isFinished,
  recordAnswer,
  remaining,
  startSession,
  summarise,
  undoLast,
} from '../src/features/study/session.ts';
import { DAY, freshDb, NOW, reviewLog, schedule } from './helpers.ts';

let scheduler: CardScheduler;
beforeAll(async () => {
  scheduler = await createScheduler();
});

async function deckWithCards(db: AppDb, title: string, n: number, withHighlights = true) {
  const deck = await createDeck(db, { title });
  const cards = [];
  for (let i = 0; i < n; i++) {
    cards.push(
      await createCard(db, deck.id, {
        type: 'qa',
        content: {
          question: { md: `${title} Q${i}` },
          answer: { md: withHighlights ? `A ==${title}${i}==` : 'plain' },
        },
      }),
    );
  }
  return { deck, cards };
}

const opts = { now: NOW, timeZone: 'UTC', newPerDay: 20 };

describe('queue building', () => {
  it('puts due cards first (most overdue first), then new cards', async () => {
    const db = freshDb();
    const { cards } = await deckWithCards(db, 'D', 5);
    await db.schedule.bulkPut([
      schedule(cards[3]!.id, { due: NOW - 10 }),
      schedule(cards[1]!.id, { due: NOW - DAY }),
      schedule(cards[4]!.id, { due: NOW + DAY }),
    ]);
    const queue = await buildStudyQueue(db, opts);
    expect(queue.items.map((i) => i.card.id)).toEqual([
      cards[1]!.id,
      cards[3]!.id,
      cards[0]!.id,
      cards[2]!.id,
    ]);
    expect(queue).toMatchObject({ dueCount: 2, newCount: 2 });
    expect(queue.items[0]?.schedule?.cardId).toBe(cards[1]!.id);
    expect(queue.items[2]?.schedule).toBeUndefined();
  });

  it('ignores state-0 schedule rows for the due list and treats them as new', async () => {
    const db = freshDb();
    const { cards } = await deckWithCards(db, 'D', 2);
    await db.schedule.put(schedule(cards[0]!.id, { state: 0, due: NOW - DAY, reps: 0 }));
    const queue = await buildStudyQueue(db, opts);
    expect(queue).toMatchObject({ dueCount: 0, newCount: 2 });
  });

  it('caps new cards by the daily allowance minus those introduced today, across decks', async () => {
    const db = freshDb();
    const a = await deckWithCards(db, 'A', 4);
    const b = await deckWithCards(db, 'B', 4);
    expect((await buildStudyQueue(db, { ...opts, newPerDay: 3 })).newCount).toBe(3);

    const midnightUtc = Date.UTC(2026, 0, 15);
    await db.reviewLogs.bulkPut([
      reviewLog('today-new', a.cards[0]!.id, a.deck.id, {
        state: 0,
        reviewedAt: midnightUtc + 3600_000,
      }),
      reviewLog('today-review', a.cards[1]!.id, a.deck.id, {
        state: 2,
        reviewedAt: midnightUtc + 7200_000,
      }),
      reviewLog('yesterday-new', a.cards[2]!.id, a.deck.id, {
        state: 0,
        reviewedAt: midnightUtc - 1,
      }),
    ]);
    // The logged card has no schedule row here, so it still counts as unseen, but only 2 of 3 may be taken.
    const queue = await buildStudyQueue(db, { ...opts, newPerDay: 3 });
    expect(queue.newCount).toBe(2);
    expect((await buildStudyQueue(db, { ...opts, newPerDay: 1 })).newCount).toBe(0);
    expect((await buildStudyQueue(db, { ...opts, newPerDay: 0 })).items).toEqual([]);
    expect(b.cards).toHaveLength(4);
  });

  it('studies one deck or all active decks', async () => {
    const db = freshDb();
    const a = await deckWithCards(db, 'A', 2);
    const b = await deckWithCards(db, 'B', 3);
    const c = await deckWithCards(db, 'C', 4);
    await archiveDeck(db, c.deck.id);

    const all = await buildStudyQueue(db, opts);
    expect(all.items).toHaveLength(5);
    expect(all.items.map((i) => i.card.deckId)).toEqual([
      a.deck.id,
      a.deck.id,
      b.deck.id,
      b.deck.id,
      b.deck.id,
    ]);

    const one = await buildStudyQueue(db, { ...opts, deckId: b.deck.id });
    expect(one.items).toHaveLength(3);
    expect((await buildStudyQueue(db, { ...opts, deckId: 'missing' })).items).toEqual([]);
  });

  it('keeps due cards of a deck out of other decks and offers that deck’s highlights as distractors', async () => {
    const db = freshDb();
    const a = await deckWithCards(db, 'A', 2);
    const b = await deckWithCards(db, 'B', 2);
    await db.schedule.put(schedule(b.cards[0]!.id, { due: NOW - 1 }));
    const queue = await buildStudyQueue(db, { ...opts, deckId: a.deck.id });
    expect(queue.items.every((i) => i.card.deckId === a.deck.id)).toBe(true);
    expect(queue.poolFor(a.deck.id).sort()).toEqual(['A0', 'A1']);
    expect(queue.poolFor('nope')).toEqual([]);
  });

  it('selectQueue never goes negative when the allowance is already used', () => {
    const item = (id: string) => ({ card: { id } as QueueItem['card'], schedule: undefined });
    const result = selectQueue({ due: [], unseen: [item('a')], introducedToday: 50 }, 20);
    expect(result.items).toEqual([]);
  });
});

describe('answers', () => {
  const card = async (db: AppDb) => (await deckWithCards(db, 'D', 1)).cards[0]!;

  it('applies a rating, logging the state before and the schedule after', async () => {
    const db = freshDb();
    const c = await card(db);
    const applied = applyAnswer(scheduler, {
      card: c,
      schedule: undefined,
      rating: 3,
      questionKind: 'typing',
      correct: true,
      durationMs: 1234.6,
      now: NOW,
    });
    expect(applied.previous).toBeUndefined();
    expect(applied.schedule).toMatchObject({ cardId: c.id, reps: 1, lastReview: NOW });
    expect(applied.log).toMatchObject({
      cardId: c.id,
      deckId: c.deckId,
      rating: 3,
      state: 0,
      reviewedAt: NOW,
      questionKind: 'typing',
      correct: true,
      durationMs: 1235,
      due: applied.schedule.due,
    });
  });

  it('re-queues cards that come due within ten minutes and not those scheduled for hours or days', async () => {
    const db = freshDb();
    const c = await card(db);
    const base = {
      card: c,
      schedule: undefined,
      questionKind: 'flashcard' as const,
      correct: true,
      durationMs: 0,
      now: NOW,
    };
    const again = applyAnswer(scheduler, { ...base, rating: 1, correct: false });
    const good = applyAnswer(scheduler, { ...base, rating: 3 });
    expect(again.schedule.due - NOW).toBeLessThanOrEqual(REQUEUE_WINDOW_MS);
    expect(again.requeue).toBe(true);
    expect(good.schedule.due - NOW).toBeGreaterThan(DAY);
    expect(good.requeue).toBe(false);

    // Still in learning after a lapse: Hard comes back in minutes, Easy tomorrow.
    const hard = applyAnswer(scheduler, {
      ...base,
      schedule: again.schedule,
      rating: 2,
      now: NOW + 60_000,
    });
    const easy = applyAnswer(scheduler, {
      ...base,
      schedule: again.schedule,
      rating: 4,
      now: NOW + 60_000,
    });
    expect(hard.requeue).toBe(true);
    expect(easy.requeue).toBe(false);
  });

  it('copes with imported schedules that carry no fast stability', async () => {
    const db = freshDb();
    const c = await card(db);
    const legacy = schedule(c.id, { stabilityFast: 0 });
    const applied = applyAnswer(scheduler, {
      card: c,
      schedule: legacy,
      rating: 3,
      questionKind: 'flashcard',
      correct: true,
      durationMs: 0,
      now: NOW,
    });
    expect(applied.schedule.reps).toBe(legacy.reps + 1);
    expect(applied.previous).toBe(legacy);
    expect(previewIntervals(scheduler, legacy, NOW)[3].scheduledDays).toBeGreaterThan(0);
  });

  it('persists schedule and log together, and undo restores the previous schedule', async () => {
    const db = freshDb();
    const c = await card(db);
    const previous = schedule(c.id, { due: NOW - 1000, reps: 3, stability: 10 });
    await db.schedule.put(previous);

    const applied = applyAnswer(scheduler, {
      card: c,
      schedule: previous,
      rating: 3,
      questionKind: 'multiple_choice',
      correct: true,
      durationMs: 10,
      now: NOW,
    });
    await commitAnswer(db, applied);
    expect((await db.schedule.get(c.id))?.reps).toBe(4);
    expect(await db.reviewLogs.count()).toBe(1);

    await undoAnswer(db, applied);
    expect(await db.schedule.get(c.id)).toEqual(previous);
    expect(await db.reviewLogs.count()).toBe(0);
  });

  it('undoing the first answer of a new card removes its schedule row', async () => {
    const db = freshDb();
    const c = await card(db);
    const applied = applyAnswer(scheduler, {
      card: c,
      schedule: undefined,
      rating: 3,
      questionKind: 'typing',
      correct: true,
      durationMs: 0,
      now: NOW,
    });
    await commitAnswer(db, applied);
    expect(await db.schedule.count()).toBe(1);
    await undoAnswer(db, applied);
    expect(await db.schedule.count()).toBe(0);
  });

  it('writes nothing when the log cannot be saved', async () => {
    const db = freshDb();
    const c = await card(db);
    const applied = applyAnswer(scheduler, {
      card: c,
      schedule: undefined,
      rating: 3,
      questionKind: 'typing',
      correct: true,
      durationMs: 0,
      now: NOW,
    });
    vi.spyOn(db.reviewLogs, 'add').mockRejectedValueOnce(new Error('quota'));
    await expect(commitAnswer(db, applied)).rejects.toThrow('quota');
    expect(await db.schedule.count()).toBe(0);
  });
});

describe('session state', () => {
  async function setup() {
    const db = freshDb();
    const { cards } = await deckWithCards(db, 'D', 3);
    const items: QueueItem[] = cards.map((card) => ({ card, schedule: undefined }));
    const answer = (item: QueueItem, rating: 1 | 3 | 4, now = NOW) =>
      applyAnswer(scheduler, {
        card: item.card,
        schedule: item.schedule,
        rating,
        questionKind: 'typing',
        correct: rating > 1,
        durationMs: 0,
        now,
      });
    return { items, answer };
  }

  it('walks the queue and appends cards that are due again soon', async () => {
    const { items, answer } = await setup();
    let s = startSession(items);
    expect(currentItem(s)?.card.id).toBe(items[0]!.card.id);

    s = recordAnswer(s, answer(items[0]!, 1));
    expect(s.queue).toHaveLength(4);
    expect(s.queue[3]?.card.id).toBe(items[0]!.card.id);
    expect(s.queue[3]?.schedule?.reps).toBe(1);
    expect(remaining(s)).toBe(3);

    s = recordAnswer(s, answer(items[1]!, 4));
    s = recordAnswer(s, answer(items[2]!, 3));
    expect(isFinished(s)).toBe(false);
    s = recordAnswer(s, answer(s.queue[3]!, 4));
    expect(isFinished(s)).toBe(true);
  });

  it('undoes answers last-in first-out and removes the re-queued copy', async () => {
    const { items, answer } = await setup();
    let s = startSession(items);
    s = recordAnswer(s, answer(items[0]!, 1));
    s = recordAnswer(s, answer(items[1]!, 1));
    expect(s.queue).toHaveLength(5);

    const first = undoLast(s)!;
    expect(first.undone.card.id).toBe(items[1]!.card.id);
    expect(first.state.index).toBe(1);
    expect(first.state.queue).toHaveLength(4);

    const second = undoLast(first.state)!;
    expect(second.state).toMatchObject({ index: 0, answers: [] });
    expect(second.state.queue).toHaveLength(3);
    expect(undoLast(second.state)).toBeNull();
  });

  it('summarises accuracy, distinct cards and the next review', async () => {
    const { items, answer } = await setup();
    let s = startSession(items);
    expect(summarise(s)).toMatchObject({ answered: 0, accuracy: null, nextDue: null });
    s = recordAnswer(s, answer(items[0]!, 1));
    s = recordAnswer(s, answer(items[1]!, 4));
    s = recordAnswer(s, answer(s.queue[3]!, 4, NOW + 60_000));
    const summary = summarise(s);
    expect(summary).toMatchObject({ answered: 3, correct: 2, uniqueCards: 2 });
    expect(summary.accuracy).toBeCloseTo(2 / 3);
    expect(summary.nextDue).toBeGreaterThan(NOW + DAY);
  });
});
