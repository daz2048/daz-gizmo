import type { QuestionKind } from '@julia-studyfox/core';
import type { ReviewLogRow } from '../../db/types.ts';
import { addDays, dayKey, hourOf, startOfDay } from '../../lib/time.ts';
import { cappedMs } from './sessions.ts';

/** Below these sample sizes an insight is hidden rather than shown on too little evidence. */
export const MIN_WEEK_ANSWERS = 20;
export const MIN_BAND_ANSWERS = 30;
export const MIN_KIND_ANSWERS = 10;
export const MIN_DECK_ANSWERS = 10;
/** Smallest accuracy gain (in points) worth calling an improvement. */
export const MIN_IMPROVEMENT = 0.05;

export const INSIGHT_WINDOW_DAYS = 90;

export interface Period {
  answers: number;
  accuracy: number | null;
  activeMs: number;
}

export type HourBand = 'night' | 'morning' | 'afternoon' | 'evening';

export interface KindStat {
  kind: QuestionKind;
  answers: number;
  accuracy: number;
  medianMs: number;
}

export interface Insights {
  /** The last 7 days against the 7 before; absent with too few answers. */
  week?: { current: Period; previous: Period };
  /** The part of the day with the best accuracy over the window; needs at least two parts with enough answers. */
  bestBand?: { band: HourBand; accuracy: number; answers: number };
  /** The question kind that takes longest, and the one you get wrong most; needs at least two kinds. */
  slowestKind?: KindStat;
  hardestKind?: KindStat;
  /** Deck whose accuracy rose most over the last 30 days compared with the 30 before. */
  improvedDeck?: { deckId: string; before: number; after: number };
}

function period(logs: ReviewLogRow[]): Period {
  const correct = logs.filter((l) => l.correct).length;
  return {
    answers: logs.length,
    accuracy: logs.length ? correct / logs.length : null,
    activeMs: logs.reduce((sum, l) => sum + cappedMs(l), 0),
  };
}

const accuracyOf = (logs: ReviewLogRow[]) => logs.filter((l) => l.correct).length / logs.length;

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

export function bandOf(hour: number): HourBand {
  if (hour < 6) return 'night';
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function groupBy<K>(logs: ReviewLogRow[], key: (l: ReviewLogRow) => K): Map<K, ReviewLogRow[]> {
  const out = new Map<K, ReviewLogRow[]>();
  for (const log of logs) {
    const k = key(log);
    const list = out.get(k) ?? [];
    list.push(log);
    out.set(k, list);
  }
  return out;
}

/** `logs` should cover at least the last `INSIGHT_WINDOW_DAYS` days; older answers are ignored. */
export function computeInsights(
  logs: readonly ReviewLogRow[],
  now: number,
  timeZone?: string,
): Insights {
  const today = dayKey(now, timeZone);
  const daysAgo = (n: number) => startOfDay(addDays(today, -n), timeZone);
  const recent = logs.filter((l) => l.reviewedAt >= daysAgo(INSIGHT_WINDOW_DAYS - 1));
  const out: Insights = {};

  const weekStart = daysAgo(6);
  const previousStart = daysAgo(13);
  const current = period(recent.filter((l) => l.reviewedAt >= weekStart));
  const previous = period(
    recent.filter((l) => l.reviewedAt >= previousStart && l.reviewedAt < weekStart),
  );
  if (current.answers + previous.answers >= MIN_WEEK_ANSWERS) out.week = { current, previous };

  const bands = [...groupBy(recent, (l) => bandOf(hourOf(l.reviewedAt, timeZone)))]
    .filter(([, list]) => list.length >= MIN_BAND_ANSWERS)
    .map(([band, list]) => ({ band, accuracy: accuracyOf(list), answers: list.length }))
    .sort((a, b) => b.accuracy - a.accuracy || b.answers - a.answers);
  if (bands.length >= 2) out.bestBand = bands[0];

  const kinds: KindStat[] = [...groupBy(recent, (l) => l.questionKind)]
    .filter(([, list]) => list.length >= MIN_KIND_ANSWERS)
    .map(([kind, list]) => ({
      kind,
      answers: list.length,
      accuracy: accuracyOf(list),
      medianMs: median(list.map(cappedMs)),
    }));
  if (kinds.length >= 2) {
    out.slowestKind = [...kinds].sort((a, b) => b.medianMs - a.medianMs)[0];
    out.hardestKind = [...kinds].sort((a, b) => a.accuracy - b.accuracy)[0];
  }

  const mid = daysAgo(29);
  const early = daysAgo(59);
  const after = groupBy(
    recent.filter((l) => l.reviewedAt >= mid),
    (l) => l.deckId,
  );
  const before = groupBy(
    recent.filter((l) => l.reviewedAt >= early && l.reviewedAt < mid),
    (l) => l.deckId,
  );
  let best: Insights['improvedDeck'];
  for (const [deckId, list] of after) {
    const old = before.get(deckId);
    if (!old || old.length < MIN_DECK_ANSWERS || list.length < MIN_DECK_ANSWERS) continue;
    const candidate = { deckId, before: accuracyOf(old), after: accuracyOf(list) };
    const gain = candidate.after - candidate.before;
    if (gain >= MIN_IMPROVEMENT && (!best || gain > best.after - best.before)) best = candidate;
  }
  if (best) out.improvedDeck = best;
  return out;
}
