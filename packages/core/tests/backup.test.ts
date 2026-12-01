import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BackupError,
  parseBackupManifest,
  selectBackupsToKeep,
  sha256Hex,
  type BackupManifest,
  type BackupReason,
  type RetentionEntry,
} from '../src/index.ts';

const HASH = 'a'.repeat(64);
const manifest = (): BackupManifest => ({
  schema: 'julia-studyfox/backup-manifest',
  version: 1,
  installId: '01JABCDEF',
  createdAt: 1_796_000_000_000,
  reason: 'auto',
  appVersion: '0.29.0',
  bundle: {
    file: 'julia-studyfox-backup-20261130-0900.json',
    bytes: 1843,
    sha256: HASH,
    bundleVersion: 6,
  },
  contentHash: 'b'.repeat(64),
  counts: { folders: 1, decks: 2, cards: 3, schedule: 3, reviewLogs: 9, media: 0, deletions: 0 },
  verified: { at: 1_796_000_001_200, readBack: true, parsed: true, integrity: true },
});

describe('BackupManifestSchema', () => {
  it('accepts a complete manifest, with or without the images block', () => {
    expect(parseBackupManifest(manifest())).toEqual({ ok: true, value: manifest() });
    const withMedia = { ...manifest(), media: { referenced: 2, inFolder: 1, missing: [HASH] } };
    expect(parseBackupManifest(withMedia).ok).toBe(true);
  });

  it.each<[string, (m: Record<string, unknown>) => unknown]>([
    ['another schema id', (m) => ({ ...m, schema: 'daz-gizmo/bundle' })],
    ['a newer manifest version', (m) => ({ ...m, version: 2 })],
    ['an unknown reason', (m) => ({ ...m, reason: 'weekly' })],
    [
      'a bundle path instead of a file name',
      (m) => ({ ...m, bundle: { ...manifest().bundle, file: '../x.json' } }),
    ],
    ['a Windows path', (m) => ({ ...m, bundle: { ...manifest().bundle, file: 'a\\b.json' } })],
    ['a checksum that is not sha-256 hex', (m) => ({ ...m, contentHash: 'B'.repeat(64) })],
    ['a short checksum', (m) => ({ ...m, bundle: { ...manifest().bundle, sha256: 'abc' } })],
    ['a negative count', (m) => ({ ...m, counts: { ...manifest().counts, cards: -1 } })],
    ['a missing count', (m) => ({ ...m, counts: { folders: 1 } })],
    [
      'a set that was not read back',
      (m) => ({ ...m, verified: { ...manifest().verified, readBack: false } }),
    ],
    ['no verification at all', ({ verified: _v, ...m }) => m],
    [
      'an image id that is not a hash',
      (m) => ({ ...m, media: { referenced: 1, inFolder: 0, missing: ['x'] } }),
    ],
  ])('rejects %s', (_name, change) => {
    const result = parseBackupManifest(change(manifest()));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });
});

describe('sha256Hex', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('matches the standard test vectors and hashes strings as UTF-8', async () => {
    expect(await sha256Hex('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    const bytes = new Uint8Array([0xc3, 0xa9]);
    expect(await sha256Hex('é')).toBe(await sha256Hex(bytes));
    expect(await sha256Hex(bytes.buffer)).toBe(await sha256Hex(bytes));
  });

  it('throws a crypto BackupError when Web Crypto is unavailable', async () => {
    vi.stubGlobal('crypto', undefined);
    const error = await sha256Hex('abc').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BackupError);
    expect(error).toMatchObject({ code: 'crypto', name: 'BackupError' });
  });
});

describe('selectBackupsToKeep', () => {
  // Monday 2026-11-30, 12:00 UTC.
  const NOW = Date.UTC(2026, 10, 30, 12);
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const ME = 'me';
  type Entry = RetentionEntry & { id: string };
  const entry = (id: string, createdAt: number, reason: BackupReason = 'auto', installId = ME) => ({
    id,
    createdAt,
    reason,
    installId,
  });
  const ids = (list: Entry[]) => list.map((e) => e.id).sort();
  const daysAgo = (days: number[]) => days.map((d) => entry(`d${d}`, NOW - d * DAY));

  it('keeps the newest five of many backups on one day', () => {
    const entries = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => entry(`h${h}`, NOW - h * HOUR));
    const { keep, remove } = selectBackupsToKeep(entries, NOW, ME);
    expect(ids(keep)).toEqual(['h0', 'h1', 'h2', 'h3', 'h4']);
    expect(ids(remove)).toEqual(['h5', 'h6', 'h7', 'h8', 'h9']);
  });

  it.each<[string, number[], number[]]>([
    // 60 daily backups: the last 7 days, the newest of 4 Monday-based weeks and of 12 months.
    [
      'daily for 60 days',
      Array.from({ length: 60 }, (_, d) => d),
      [0, 1, 2, 3, 4, 5, 6, 8, 15, 30],
    ],
    // A month-long gap: the newest five survive, and October's newest is one of them.
    ['two clusters', [0, 1, 40, 41, 42, 43, 44, 45], [0, 1, 40, 41, 42]],
  ])('applies 5 + 7 daily + 4 weekly + 12 monthly to %s', (_name, ages, kept) => {
    const { keep, remove } = selectBackupsToKeep(daysAgo(ages), NOW, ME);
    expect(ids(keep)).toEqual(kept.map((d) => `d${d}`).sort());
    expect(keep.length + remove.length).toBe(ages.length);
  });

  it('keeps one per calendar month for 12 months', () => {
    const entries = Array.from({ length: 15 }, (_, k) =>
      entry(`m${k}`, Date.UTC(2026, 10 - k, 15, 12)),
    );
    const { keep, remove } = selectBackupsToKeep(entries, NOW, ME);
    expect(keep.map((e) => e.id)).toEqual(Array.from({ length: 12 }, (_, k) => `m${k}`));
    expect(remove.map((e) => e.id)).toEqual(['m12', 'm13', 'm14']);
  });

  it('orders by createdAt, never by name or position', () => {
    const entries = [
      entry('a-newest', NOW - 2 * DAY),
      entry('z-oldest', NOW - 400 * DAY),
      entry('m-older', NOW - 399 * DAY),
    ].reverse();
    expect(
      ids(
        selectBackupsToKeep(entries, NOW, ME, { last: 1, daily: 0, weekly: 0, monthly: 0 }).remove,
      ),
    ).toEqual(['m-older', 'z-oldest']);
  });

  it('never removes manual, safety, other-profile or future sets, nor the newest one', () => {
    const old = NOW - 800 * DAY;
    const entries = [
      entry('manual', old, 'manual'),
      entry('pre-restore', old, 'pre-restore'),
      entry('pre-delete', old, 'pre-delete'),
      entry('other', old, 'auto', 'someone-else'),
      entry('future', NOW + DAY),
      entry('newest', old),
      entry('older', old - DAY),
    ];
    const none = { last: 0, daily: 0, weekly: 0, monthly: 0 };
    const { keep, remove } = selectBackupsToKeep(entries, NOW, ME, none);
    expect(ids(remove)).toEqual(['older']);
    expect(ids(keep)).toEqual(['future', 'manual', 'newest', 'other', 'pre-delete', 'pre-restore']);
  });

  it('moves with the injected clock', () => {
    const entries = daysAgo([0, 1, 2, 3, 4, 5, 6]);
    const policy = { last: 0, daily: 7, weekly: 0, monthly: 0 };
    expect(selectBackupsToKeep(entries, NOW, ME, policy).remove).toEqual([]);
    expect(ids(selectBackupsToKeep(entries, NOW + 2 * DAY, ME, policy).remove)).toEqual([
      'd5',
      'd6',
    ]);
  });
});
