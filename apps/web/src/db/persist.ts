import type { AppDb } from './dexie.ts';
import { getSetting, setSetting, SETTING_KEYS } from './repositories/settings.ts';

export type PersistenceStatus = 'granted' | 'not-granted' | 'unsupported';

export async function getPersistenceStatus(): Promise<PersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return 'unsupported';
  return (await navigator.storage.persisted()) ? 'granted' : 'not-granted';
}

export async function requestPersistence(): Promise<PersistenceStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return 'unsupported';
  if (await navigator.storage.persisted()) return 'granted';
  return (await navigator.storage.persist()) ? 'granted' : 'not-granted';
}

/** Asks for durable storage once, on first run; Settings can ask again later. */
export async function ensurePersistenceRequested(db: AppDb, now = Date.now()): Promise<void> {
  if ((await getSetting<number | null>(db, SETTING_KEYS.persistAskedAt, null)) !== null) return;
  await requestPersistence();
  await setSetting(db, SETTING_KEYS.persistAskedAt, now);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  const { usage, quota } = await navigator.storage.estimate();
  return usage === undefined || quota === undefined ? null : { usage, quota };
}
