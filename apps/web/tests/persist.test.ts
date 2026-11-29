import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSetting } from '../src/db/index.ts';
import {
  ensurePersistenceRequested,
  getPersistenceStatus,
  requestPersistence,
} from '../src/db/persist.ts';
import { freshDb, NOW } from './helpers.ts';

function stubStorage(persisted: boolean, grant: boolean) {
  const storage = {
    persisted: vi.fn(async () => persisted),
    persist: vi.fn(async () => grant),
  };
  vi.stubGlobal('navigator', { ...navigator, storage });
  return storage;
}

afterEach(() => vi.unstubAllGlobals());

describe('persistent storage', () => {
  it('asks once on first run and remembers that it asked', async () => {
    const storage = stubStorage(false, true);
    const db = freshDb();
    await ensurePersistenceRequested(db, NOW);
    await ensurePersistenceRequested(db, NOW + 1);
    expect(storage.persist).toHaveBeenCalledTimes(1);
    expect(await getSetting(db, 'persistAskedAt', null)).toBe(NOW);
  });

  it('reports granted, not-granted and unsupported', async () => {
    stubStorage(true, true);
    expect(await getPersistenceStatus()).toBe('granted');
    stubStorage(false, false);
    expect(await getPersistenceStatus()).toBe('not-granted');
    expect(await requestPersistence()).toBe('not-granted');
    vi.stubGlobal('navigator', {});
    expect(await getPersistenceStatus()).toBe('unsupported');
    expect(await requestPersistence()).toBe('unsupported');
  });
});
