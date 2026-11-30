import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import {
  computeBestStreak,
  computeStreak,
  heatmapDays,
  loadHomeStats,
  retentionByDeck,
} from '../src/features/stats/stats.ts';
import { addDays, dayKey, startOfDay } from '../src/lib/time.ts';
import { DAY, freshDb, NOW, reviewLog, schedule } from './helpers.ts';

const at = (iso: string) => Date.parse(iso);

describe('day helpers', () => {
  it('computes day keys and midnights in a given time zone', () => {
    const instant = at('2026-03-10T23:30:00Z');
    expect(dayKey(instant, 'UTC')).toBe('2026-03-10');
    expect(dayKey(instant, 'Pacific/Auckland')).toBe('2026-03-11');
    expect(dayKey(instant, 'America/Los_Angeles')).toBe('2026-03-10');
    expect(new Date(startOfDay('2026-03-11', 'Pacific/Auckland')).toISOString()).toBe(
      '2026-03-10T11:00:00.000Z',
    );
    expect(startOfDay('2026-03-11', 'UTC')).toBe(at('2026-03-11T00:00:00Z'));
  });

  it('finds the right midnight on days where the clocks change', () => {
    expect(new Date(startOfDay('2026-03-29', 'Europe/London')).toISOString()).toBe(
      '2026-03-29T00:00:00.000Z',
    );
    expect(new Date(startOfDay('2026-03-30', 'Europe/London')).toISOString()).toBe(
      '2026-03-29T23:00:00.000Z',
    );
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('streak', () => {
  const tz = 'UTC';

  it('counts consecutive days ending today', () => {
    const now = at('2026-05-10T10:00:00Z');
    const logs = [
      at('2026-05-10T01:00:00Z'),
      at('2026-05-09T23:59:00Z'),
      at('2026-05-08T12:00:00Z'),
      at('2026-05-06T12:00:00Z'),
    ];
    expect(computeStreak(logs, now, tz)).toEqual({ streak: 3, reviewedToday: true });
  });

  it('finds the longest run of review days ever, not only the current one', () => {
    const logs = [
      at('2026-05-01T12:00:00Z'),
      at('2026-05-02T12:00:00Z'),
      at('2026-05-02T18:00:00Z'),
      at('2026-05-03T12:00:00Z'),
      at('2026-05-09T12:00:00Z'),
      at('2026-05-10T12:00:00Z'),
    ];
    expect(computeBestStreak(logs, tz)).toBe(3);
    expect(computeBestStreak([], tz)).toBe(0);
  });

  it('keeps a streak alive until the end of the day after the last review', () => {
    const logs = [at('2026-05-09T08:00:00Z'), at('2026-05-08T08:00:00Z')];
    expect(computeStreak(logs, at('2026-05-10T23:59:00Z'), tz)).toEqual({
      streak: 2,
      reviewedToday: false,
    });
    expect(computeStreak(logs, at('2026-05-11T00:01:00Z'), tz)).toEqual({
      streak: 0,
      reviewedToday: false,
    });
  });

  it('has no streak without reviews and counts many reviews in one day once', () => {
    expect(computeStreak([], NOW, tz)).toEqual({ streak: 0, reviewedToday: false });
    const same = Array.from({ length: 5 }, (_, i) => at('2026-05-10T00:00:00Z') + i * 1000);
    expect(computeStreak(same, at('2026-05-10T12:00:00Z'), tz).streak).toBe(1);
  });

  it('treats midnight in the user’s zone, not UTC, as the day boundary', () => {
    // Two reviews an hour apart, either side of local midnight in Auckland (UTC+13 in January)...
    const aucklandLogs = [at('2026-01-10T10:30:00Z'), at('2026-01-10T11:30:00Z')];
    const aucklandNow = at('2026-01-10T12:00:00Z');
    expect(computeStreak(aucklandLogs, aucklandNow, 'Pacific/Auckland').streak).toBe(2);
    expect(computeStreak(aucklandLogs, aucklandNow, 'UTC').streak).toBe(1);

    // ...and in Los Angeles (UTC-8), where the same wall-clock pair falls on the other side of UTC midnight.
    const laLogs = [at('2026-01-11T07:30:00Z'), at('2026-01-11T08:30:00Z')];
    const laNow = at('2026-01-11T09:00:00Z');
    expect(computeStreak(laLogs, laNow, 'America/Los_Angeles').streak).toBe(2);
    expect(computeStreak(laLogs, laNow, 'UTC').streak).toBe(1);
  });
});

describe('heatmap and retention', () => {
  it('returns 30 zero-filled days ending today, oldest first', () => {
    const now = at('2026-05-10T10:00:00Z');
    const days = heatmapDays(
      [
        at('2026-05-10T01:00:00Z'),
        at('2026-05-10T02:00:00Z'),
        at('2026-04-11T09:00:00Z'),
        at('2026-04-10T09:00:00Z'),
      ],
      now,
      30,
      'UTC',
    );
    expect(days).toHaveLength(30);
    expect(days[0]).toEqual({ day: '2026-04-11', count: 1 });
    expect(days[29]).toEqual({ day: '2026-05-10', count: 2 });
    expect(days.reduce((n, d) => n + d.count, 0)).toBe(3);
  });

  it('computes retention per deck from reviews of already-learned cards only', () => {
    const logs = [
      reviewLog('1', 'c', 'd1', { state: 0, rating: 1 }),
      reviewLog('2', 'c', 'd1', { state: 2, rating: 3 }),
      reviewLog('3', 'c', 'd1', { state: 2, rating: 1 }),
      reviewLog('4', 'c', 'd1', { state: 3, rating: 2 }),
      reviewLog('5', 'c', 'd2', { state: 0, rating: 3 }),
    ];
    const result = retentionByDeck(logs);
    expect(result.get('d1')).toEqual({ reviews: 3, retained: 2, rate: 2 / 3 });
    expect(result.has('d2')).toBe(false);
  });
});

describe('loadHomeStats', () => {
  it('summarises due, new available, streak and heatmap from the database', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const archived = await createDeck(db, { title: 'Hidden' });
    const cards = [];
    for (let i = 0; i < 5; i++)
      cards.push(
        await createCard(db, deck.id, { type: 'qa', content: { question: { md: `Q${i}` } } }),
      );
    const hidden = await createCard(db, archived.id, {
      type: 'qa',
      content: { question: { md: 'H' } },
    });
    await db.decks.update(archived.id, { archivedAt: NOW });
    await db.schedule.bulkPut([
      schedule(cards[0]!.id, { due: NOW - 1 }),
      schedule(cards[1]!.id, { due: NOW + DAY }),
      schedule(hidden.id, { due: NOW - 1 }),
    ]);
    await db.reviewLogs.bulkPut([
      reviewLog('a', cards[0]!.id, deck.id, { reviewedAt: NOW - 1000, state: 0 }),
      reviewLog('b', cards[1]!.id, deck.id, { reviewedAt: NOW - DAY, state: 2 }),
    ]);

    const stats = await loadHomeStats(db, NOW, 'UTC');
    expect(stats.dueNow).toBe(1);
    // 5 cards in the active deck, 2 introduced, but one new card was already introduced today.
    expect(stats.newAvailable).toBe(Math.min(3, 20 - 1));
    expect(stats).toMatchObject({ streak: 2, reviewedToday: true });
    expect(stats.heatmap.at(-1)?.count).toBe(1);
    expect(stats.retentionByDeck.get(deck.id)).toMatchObject({ reviews: 1, rate: 1 });
  });
});
