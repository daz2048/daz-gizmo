import Dexie from 'dexie';
import type { AppDb } from '../dexie.ts';
import type { ReviewLogRow, ScheduleRow } from '../types.ts';

export const getSchedule = (db: AppDb, cardId: string) => db.schedule.get(cardId);

export async function getSchedules(
  db: AppDb,
  cardIds: string[],
): Promise<Map<string, ScheduleRow>> {
  const rows = await db.schedule.bulkGet(cardIds);
  const out = new Map<string, ScheduleRow>();
  for (const row of rows) if (row) out.set(row.cardId, row);
  return out;
}

/** Cards that have been introduced and are due: one indexed range per non-new state. */
export async function listDueSchedules(db: AppDb, now: number): Promise<ScheduleRow[]> {
  const perState = await Promise.all(
    [1, 2, 3].map((state) =>
      db.schedule
        .where('[state+due]')
        .between([state, Dexie.minKey], [state, now], true, true)
        .toArray(),
    ),
  );
  return perState.flat().sort((a, b) => a.due - b.due);
}

export async function listIntroducedSchedules(db: AppDb): Promise<ScheduleRow[]> {
  return db.schedule.where('state').above(0).toArray();
}

export const listReviewLogsSince = (db: AppDb, since: number): Promise<ReviewLogRow[]> =>
  db.reviewLogs.where('reviewedAt').aboveOrEqual(since).toArray();

/** Number of cards that were seen for the first time at or after `since`. */
export async function countIntroducedSince(db: AppDb, since: number): Promise<number> {
  return db.reviewLogs
    .where('reviewedAt')
    .aboveOrEqual(since)
    .filter((log) => log.state === 0)
    .count();
}
