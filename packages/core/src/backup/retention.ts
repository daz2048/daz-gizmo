import type { BackupReason } from '../schema/backupManifest.ts';

/** What retention needs to know about a set; normally read from its manifest. */
export interface RetentionEntry {
  createdAt: number;
  reason: BackupReason;
  installId: string;
}

/** How many sets to keep: the newest `last`, plus the newest one per day, week and month for that many periods. */
export interface RetentionPolicy {
  last: number;
  daily: number;
  weekly: number;
  monthly: number;
}

export const DEFAULT_RETENTION: RetentionPolicy = { last: 5, daily: 7, weekly: 4, monthly: 12 };

const DAY_MS = 86_400_000;
const dayOf = (ms: number) => Math.floor(ms / DAY_MS);
// 1970-01-01 was a Thursday; shifting by 3 days starts each week on Monday.
const weekOf = (ms: number) => Math.floor((dayOf(ms) + 3) / 7);
const monthOf = (ms: number) => {
  const d = new Date(ms);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
};

/**
 * Splits backup sets into those to keep and those that may be removed. Pure: the clock is `now`.
 *
 * Only `auto` sets of `installId` dated no later than `now` are candidates; manual and safety sets,
 * other profiles' sets and sets from the future are always kept. Candidates are ordered by
 * `createdAt` (never by file name) and kept when they are among the newest `policy.last`, or the
 * newest of their UTC day, Monday-based week or calendar month within the last `daily` days,
 * `weekly` weeks or `monthly` months counted back from `now`. The newest candidate is always kept.
 */
export function selectBackupsToKeep<T extends RetentionEntry>(
  entries: readonly T[],
  now: number,
  installId: string,
  policy: RetentionPolicy = DEFAULT_RETENTION,
): { keep: T[]; remove: T[] } {
  const isCandidate = (e: T) =>
    e.reason === 'auto' && e.installId === installId && e.createdAt <= now;
  const candidates = entries.filter(isCandidate).sort((a, b) => b.createdAt - a.createdAt);

  const kept = new Set<T>(candidates.slice(0, Math.max(1, policy.last)));
  const byPeriod = (period: (ms: number) => number, count: number) => {
    const current = period(now);
    const seen = new Set<number>();
    for (const entry of candidates) {
      const bucket = period(entry.createdAt);
      if (current - bucket >= count) break;
      if (seen.has(bucket)) continue;
      seen.add(bucket);
      kept.add(entry);
    }
  };
  byPeriod(dayOf, policy.daily);
  byPeriod(weekOf, policy.weekly);
  byPeriod(monthOf, policy.monthly);

  const keep: T[] = [];
  const remove: T[] = [];
  for (const entry of entries) (!isCandidate(entry) || kept.has(entry) ? keep : remove).push(entry);
  return { keep, remove };
}
