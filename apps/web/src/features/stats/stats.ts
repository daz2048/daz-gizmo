import type { AppDb } from '../../db/dexie.ts';
import { countsPerDeck } from '../../db/repositories/counts.ts';
import { countIntroducedSince, listReviewLogsSince } from '../../db/repositories/schedule.ts';
import type { ReviewLogRow } from '../../db/types.ts';
import { addDays, dayKey, startOfDay } from '../../lib/time.ts';
import { loadStudySettings } from '../settings/studySettings.ts';

export interface HeatmapDay {
  day: string;
  count: number;
}

export interface Retention {
  reviews: number;
  retained: number;
  /** 0..1, or `null` when there were no reviews of already-learned cards. */
  rate: number | null;
}

export interface HomeStats {
  dueNow: number;
  newAvailable: number;
  streak: number;
  reviewedToday: boolean;
  heatmap: HeatmapDay[];
  retentionByDeck: Map<string, Retention>;
}

/**
 * Consecutive days with at least one review, ending today. A streak that has not been extended yet
 * today is still alive if yesterday had a review.
 */
export function computeStreak(
  reviewedAt: Iterable<number>,
  now: number,
  timeZone?: string,
): { streak: number; reviewedToday: boolean } {
  const days = new Set<string>();
  for (const t of reviewedAt) days.add(dayKey(t, timeZone));
  const today = dayKey(now, timeZone);
  const reviewedToday = days.has(today);
  let cursor = reviewedToday ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return { streak, reviewedToday };
}

/** Review counts for the last `days` calendar days, oldest first, zero-filled. */
export function heatmapDays(
  reviewedAt: Iterable<number>,
  now: number,
  days = 30,
  timeZone?: string,
): HeatmapDay[] {
  const counts = new Map<string, number>();
  for (const t of reviewedAt) {
    const key = dayKey(t, timeZone);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const today = dayKey(now, timeZone);
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(today, i - (days - 1));
    return { day, count: counts.get(day) ?? 0 };
  });
}

/** Share of reviews of already-learned cards that were not "Again". First sightings don't count. */
export function retentionByDeck(logs: Iterable<ReviewLogRow>): Map<string, Retention> {
  const out = new Map<string, Retention>();
  for (const log of logs) {
    if (log.state === 0) continue;
    const r = out.get(log.deckId) ?? { reviews: 0, retained: 0, rate: null };
    r.reviews++;
    if (log.rating > 1) r.retained++;
    r.rate = r.retained / r.reviews;
    out.set(log.deckId, r);
  }
  return out;
}

const RETENTION_WINDOW_DAYS = 90;

/** The longest run of consecutive days with at least one review, ever. */
export function computeBestStreak(reviewedAt: Iterable<number>, timeZone?: string): number {
  const days = [...new Set([...reviewedAt].map((t) => dayKey(t, timeZone)))].sort();
  let best = 0;
  let run = 0;
  let previous: string | undefined;
  for (const day of days) {
    run = previous !== undefined && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}

export interface ProfileStats {
  streak: number;
  bestStreak: number;
  /** Cards in decks that are not archived. */
  cards: number;
  /** Of those, cards studied at least once. */
  studied: number;
  reviews: number;
  /** Share of reviews of learned cards not marked Again in the last 90 days, or `null` without any. */
  retention: number | null;
}

export async function loadProfileStats(
  db: AppDb,
  now: number,
  timeZone?: string,
): Promise<ProfileStats> {
  const since = startOfDay(addDays(dayKey(now, timeZone), -(RETENTION_WINDOW_DAYS - 1)), timeZone);
  const [counts, decks, allReviewTimes, recentLogs] = await Promise.all([
    countsPerDeck(db, now),
    db.decks.toArray(),
    db.reviewLogs.orderBy('reviewedAt').keys() as Promise<number[]>,
    listReviewLogsSince(db, since),
  ]);
  let cards = 0;
  let unseen = 0;
  for (const deck of decks) {
    if (deck.archivedAt !== undefined) continue;
    cards += counts.get(deck.id)?.total ?? 0;
    unseen += counts.get(deck.id)?.unseen ?? 0;
  }
  let reviewed = 0;
  let retained = 0;
  for (const r of retentionByDeck(recentLogs).values()) {
    reviewed += r.reviews;
    retained += r.retained;
  }
  return {
    streak: computeStreak(allReviewTimes, now, timeZone).streak,
    bestStreak: computeBestStreak(allReviewTimes, timeZone),
    cards,
    studied: cards - unseen,
    reviews: allReviewTimes.length,
    retention: reviewed > 0 ? retained / reviewed : null,
  };
}

export async function loadHomeStats(db: AppDb, now: number, timeZone?: string): Promise<HomeStats> {
  const today = dayKey(now, timeZone);
  const since = startOfDay(addDays(today, -(RETENTION_WINDOW_DAYS - 1)), timeZone);
  const [settings, counts, decks, allReviewTimes, recentLogs, introducedToday] = await Promise.all([
    loadStudySettings(db),
    countsPerDeck(db, now),
    db.decks.toArray(),
    db.reviewLogs.orderBy('reviewedAt').keys() as Promise<number[]>,
    listReviewLogsSince(db, since),
    countIntroducedSince(db, startOfDay(today, timeZone)),
  ]);

  let dueNow = 0;
  let unseen = 0;
  for (const deck of decks) {
    if (deck.archivedAt !== undefined) continue;
    const c = counts.get(deck.id);
    dueNow += c?.due ?? 0;
    unseen += c?.unseen ?? 0;
  }
  const { streak, reviewedToday } = computeStreak(allReviewTimes, now, timeZone);
  return {
    dueNow,
    newAvailable: Math.min(unseen, Math.max(0, settings.newPerDay - introducedToday)),
    streak,
    reviewedToday,
    heatmap: heatmapDays(
      recentLogs.map((l) => l.reviewedAt),
      now,
      30,
      timeZone,
    ),
    retentionByDeck: retentionByDeck(recentLogs),
  };
}
