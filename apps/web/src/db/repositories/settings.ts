import type { AppDb } from '../dexie.ts';

export async function getSetting<T>(db: AppDb, key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row === undefined ? fallback : (row.value as T);
}

export async function setSetting(db: AppDb, key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}

export async function getAllSettings(db: AppDb): Promise<Record<string, unknown>> {
  const rows = await db.settings.toArray();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export const SETTING_KEYS = {
  lastBackupAt: 'lastBackupAt',
  backupReminderDismissedAt: 'backupReminderDismissedAt',
  persistAskedAt: 'persistAskedAt',
  newPerDay: 'study.newPerDay',
  questionMode: 'study.questionMode',
  desiredRetention: 'study.desiredRetention',
  mascot: 'appearance.mascot',
  streakSeed: 'streak.seed',
  gemsEnabled: 'gems.enabled',
} as const;
