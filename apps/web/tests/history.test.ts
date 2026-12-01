import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import type { ReviewLogRow } from '../src/db/types.ts';
import { computeInsights, MIN_BAND_ANSWERS } from '../src/features/history/insights.ts';
import {
  ANSWER_CAP_MS,
  groupByDay,
  groupSessions,
  loadSessionAt,
  loadSessions,
  mistakesOf,
  narrowSession,
  SESSION_GAP_MS,
} from '../src/features/history/sessions.ts';
import { troubleCards } from '../src/features/history/trouble.ts';
import { calendarCells } from '../src/features/history/YearCalendar.tsx';
import { buildCardListQueue } from '../src/features/study/queue.ts';
import { DAY, freshDb, NOW, reviewLog, schedule } from './helpers.ts';

const MIN = 60_000;
let n = 0;
/** An answer `minutes` after NOW; `card` defaults to a new card each time. */
const answer = (minutes: number, extra: Partial<ReviewLogRow> = {}): ReviewLogRow =>
  reviewLog(`r${n++}`, extra.cardId ?? `c${n}`, extra.deckId ?? 'd1', {
    reviewedAt: NOW + minutes * MIN,
    durationMs: 10_000,
    ...extra,
  });

describe('groupSessions', () => {
  it('starts a new session only after a pause longer than the gap, newest first', () => {
    const gapMinutes = SESSION_GAP_MS / MIN;
    const logs = [
      answer(0),
      answer(gapMinutes),
      answer(2 * gapMinutes + 1),
      answer(2 * gapMinutes + 2),
    ];
    const sessions = groupSessions(logs.reverse());
    expect(sessions.map((s) => s.answers.length)).toEqual([2, 2]);
    expect(sessions[1]!.key).toBe(String(NOW));
  });

  it('caps a long answer, lists decks and kinds, and counts only the last try of a card as a mistake', () => {
    const [s] = groupSessions([
      answer(0, { cardId: 'a', correct: false, durationMs: 60 * MIN, state: 0 }),
      answer(1, {
        cardId: 'b',
        deckId: 'd2',
        questionKind: 'multiple_choice',
        correct: false,
        state: 2,
      }),
      answer(2, { cardId: 'a', correct: true, state: 1 }),
    ]);
    expect(s!.activeMs).toBe(ANSWER_CAP_MS + 20_000);
    expect(s!.start).toBe(NOW - ANSWER_CAP_MS);
    expect(s!.cardIds).toEqual(['a', 'b']);
    expect(s!.newCards).toBe(1);
    expect(s!.decks).toEqual([
      { deckId: 'd1', answers: 2, correct: 1 },
      { deckId: 'd2', answers: 1, correct: 0 },
    ]);
    expect(s!.kinds).toEqual(['typing', 'multiple_choice']);
    expect(s!.mistakes).toEqual(['b']);
    expect(s!.accuracy).toBeCloseTo(1 / 3);
  });

  it('narrows a session to some decks, keeping its key, and drops it when nothing is left', () => {
    const [s] = groupSessions([
      answer(0, { deckId: 'd1' }),
      answer(1, { deckId: 'd2', correct: false }),
    ]);
    const narrowed = narrowSession(s!, (l) => l.deckId === 'd2');
    expect(narrowed?.key).toBe(s!.key);
    expect(narrowed?.answers).toHaveLength(1);
    expect(narrowed?.accuracy).toBe(0);
    expect(narrowSession(s!, () => false)).toBeNull();
  });

  it('puts a session that crosses midnight on the day it started and gathers mistakes oldest first', () => {
    const late = Date.UTC(2026, 0, 15, 23, 50);
    const sessions = groupSessions([
      reviewLog('x1', 'old', 'd1', { reviewedAt: late, correct: false, durationMs: 1000 }),
      reviewLog('x2', 'mid', 'd1', {
        reviewedAt: late + 20 * MIN,
        correct: false,
        durationMs: 1000,
      }),
      reviewLog('x3', 'new', 'd1', {
        reviewedAt: late + 3 * 60 * MIN,
        correct: false,
        durationMs: 1000,
      }),
    ]);
    expect(groupByDay(sessions, 'UTC').map((d) => [d.day, d.sessions.length])).toEqual([
      ['2026-01-16', 1],
      ['2026-01-15', 1],
    ]);
    expect(mistakesOf(sessions)).toEqual(['old', 'mid', 'new']);
  });
});

describe('loading sessions', () => {
  it('completes sessions cut by the window edges by reading just past them', async () => {
    const db = freshDb();
    // One long session made of answers 20 minutes apart, from 2 hours before the window to 2 hours after it.
    const chain = Array.from({ length: 13 }, (_, i) => answer(-120 + i * 20));
    const separate = answer(-24 * 60);
    await db.reviewLogs.bulkAdd([...chain, separate]);
    const sessions = await loadSessions(db, NOW, NOW + 1);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.answers).toHaveLength(13);

    const found = await loadSessionAt(db, chain[5]!.reviewedAt);
    expect(found?.key).toBe(String(chain[0]!.reviewedAt));
    expect(await loadSessionAt(db, NOW + 7)).toBeNull();
  });
});

describe('trouble cards', () => {
  it('ranks by misses plus lapses and skips single answers, perfect cards and deleted cards', () => {
    const logs = [
      answer(0, { cardId: 'lapsed', state: 2, rating: 1, correct: false }),
      answer(1, { cardId: 'lapsed', correct: true }),
      answer(2, { cardId: 'wrongTwice', state: 0, rating: 1, correct: false }),
      answer(3, { cardId: 'wrongTwice', state: 1, rating: 2, correct: false }),
      answer(4, { cardId: 'wrongTwice', correct: true }),
      answer(5, { cardId: 'once', correct: false }),
      answer(6, { cardId: 'fine' }),
      answer(7, { cardId: 'fine' }),
      answer(8, { cardId: 'gone', correct: false }),
      answer(9, { cardId: 'gone', correct: false }),
    ];
    const list = troubleCards(logs, (id) => id !== 'gone');
    expect(list.map((c) => c.cardId)).toEqual(['wrongTwice', 'lapsed']);
    expect(list[1]).toMatchObject({ answers: 2, wrong: 1, lapses: 1, recent: [false, true] });
  });
});

describe('insights', () => {
  it('stays quiet without enough answers', () => {
    expect(computeInsights([answer(0), answer(1)], NOW, 'UTC')).toEqual({});
  });

  it('compares weeks, finds the best part of the day, the slowest and hardest kinds and an improved deck', () => {
    const logs: ReviewLogRow[] = [];
    const at = (daysAgo: number, hour: number) => Date.UTC(2026, 0, 15 - daysAgo, hour);
    for (let i = 0; i < MIN_BAND_ANSWERS; i++) {
      logs.push(
        reviewLog(`m${i}`, `c${i}`, 'd1', {
          reviewedAt: at(i % 5, 8),
          questionKind: 'typing',
          durationMs: 9000,
        }),
        reviewLog(`e${i}`, `c${i}`, 'd1', {
          reviewedAt: at(i % 5, 20),
          questionKind: 'multiple_choice',
          durationMs: 3000,
          correct: i % 2 === 0,
        }),
      );
    }
    for (let i = 0; i < 10; i++) {
      logs.push(
        reviewLog(`old${i}`, `o${i}`, 'd2', { reviewedAt: at(40, 12), correct: i < 4 }),
        reviewLog(`new${i}`, `o${i}`, 'd2', { reviewedAt: at(20, 12), correct: i < 9 }),
      );
    }
    const insights = computeInsights(logs, NOW, 'UTC');
    expect(insights.week?.current.answers).toBe(2 * MIN_BAND_ANSWERS);
    expect(insights.week?.previous.answers).toBe(0);
    expect(insights.bestBand).toMatchObject({ band: 'morning', accuracy: 1 });
    expect(insights.slowestKind?.kind).toBe('typing');
    expect(insights.hardestKind?.kind).toBe('multiple_choice');
    expect(insights.improvedDeck).toEqual({ deckId: 'd2', before: 0.4, after: 0.9 });
  });
});

describe('year calendar cells', () => {
  it('fills whole weeks and marks seeded and future days', () => {
    const cells = calendarCells(
      '2026-01-01',
      '2026-01-10',
      new Map([['2026-01-02', 4]]),
      new Set(['2026-01-03', '2026-01-02']),
      '2026-01-05',
    );
    expect(cells).toHaveLength(14);
    expect(cells[0]!.day).toBe('2025-12-28');
    expect(cells.find((c) => c.day === '2026-01-02')).toMatchObject({ count: 4, seeded: false });
    expect(cells.find((c) => c.day === '2026-01-03')?.seeded).toBe(true);
    expect(cells.find((c) => c.day === '2026-01-06')?.future).toBe(true);
  });
});

describe('restudy queue', () => {
  it('asks exactly the given cards in order, due or not, and skips deleted ones', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const make = (q: string) =>
      createCard(db, deck.id, {
        type: 'qa',
        content: { question: { md: q }, answer: { md: '==x==' } },
      });
    const a = await make('a');
    const b = await make('b');
    await db.schedule.put(schedule(b.id, { due: NOW + 30 * DAY }));
    const queue = await buildCardListQueue(db, [b.id, 'deleted', a.id, b.id]);
    expect(queue.items.map((i) => i.card.id)).toEqual([b.id, a.id]);
    expect(queue.items[0]!.schedule?.due).toBe(NOW + 30 * DAY);
    expect([queue.dueCount, queue.newCount]).toEqual([1, 1]);
    expect(queue.poolFor(deck.id)).toContain('x');
  });
});
