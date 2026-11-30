import type { AppDb } from '../../db/dexie.ts';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';
import { addDays, dayKey } from '../../lib/time.ts';

/** Days the streak starts with, so it picks up where the Gizmo streak left off. */
export const STREAK_SEED_DAYS = 64;

/** `days` consecutive days ending the day before `anchor`; `days: 0` after a reset. */
export interface StreakSeed {
  days: number;
  anchor: string;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function parseSeed(raw: unknown): StreakSeed | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { days, anchor } = raw as Partial<Record<keyof StreakSeed, unknown>>;
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 0 || days > 10_000) {
    return undefined;
  }
  if (typeof anchor !== 'string' || !DAY_KEY.test(anchor)) return undefined;
  return { days, anchor };
}

export async function loadStreakSeed(db: AppDb): Promise<StreakSeed | undefined> {
  return parseSeed(await getSetting<unknown>(db, SETTING_KEYS.streakSeed, undefined));
}

/** The calendar days the seed stands for. */
export function seedDays(seed: StreakSeed | undefined): Set<string> {
  const out = new Set<string>();
  if (!seed) return out;
  for (let i = 1; i <= seed.days; i++) out.add(addDays(seed.anchor, -i));
  return out;
}

/**
 * Writes the starting streak once. It ends the day before the first review in this app (or before
 * today when there is none), so the streak continues from the first real review. Never rewrites an
 * existing seed, including a reset one.
 */
export async function ensureStreakSeed(
  db: AppDb,
  now: number,
  timeZone?: string,
): Promise<boolean> {
  return db.transaction('rw', db.settings, db.reviewLogs, async () => {
    if ((await loadStreakSeed(db)) !== undefined) return false;
    const first = await db.reviewLogs.orderBy('reviewedAt').first();
    const anchor = dayKey(Math.min(now, first?.reviewedAt ?? now), timeZone);
    await setSetting(db, SETTING_KEYS.streakSeed, { days: STREAK_SEED_DAYS, anchor });
    return true;
  });
}

/** Drops the starting days; real reviews keep counting. */
export async function resetStreakSeed(db: AppDb, now: number, timeZone?: string): Promise<void> {
  await setSetting(db, SETTING_KEYS.streakSeed, { days: 0, anchor: dayKey(now, timeZone) });
}
