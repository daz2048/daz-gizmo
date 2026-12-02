import { describe, expect, it, vi } from 'vitest';
import { parseBundle, type ExportBundle } from '@julia-studyfox/core';
import { createDeck, deleteAllData, getSetting, tableCounts } from '../src/db/index.ts';
import { createCard, deleteCard, deleteDeck, moveCard } from '../src/db/index.ts';
import { checkBundleIntegrity } from '@julia-studyfox/core';
import {
  buildBackupBundle,
  backupStatus,
  createBackup,
  serializeBundle,
} from '../src/features/importExport/backup.ts';
import {
  importBundle,
  previewImport,
  readBundleFile,
  validateBundle,
} from '../src/features/importExport/importBundle.ts';
import { importMediaFiles } from '../src/features/importExport/mediaFolder.ts';
import { loadStudySettings, saveStudySettings } from '../src/features/settings/studySettings.ts';
import { setSetting, SETTING_KEYS } from '../src/db/repositories/settings.ts';
import { sha256Hex } from '../src/lib/binary.ts';
import { dumpDb, freshDb, makeBundle, NOW, qaCard, pngMedia, PNG_B64 } from './helpers.ts';
import { base64ToBytes, isArrayBuffer, readBlob, toBlob } from '../src/lib/binary.ts';

vi.mock('../src/lib/fileAccess.ts', () => ({ saveTextFile: vi.fn() }));

const roundTrip = (bundle: ExportBundle): ExportBundle => {
  const parsed = parseBundle(JSON.parse(serializeBundle(bundle)));
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.value;
};

describe('validateBundle', () => {
  it('accepts a good bundle and passes warnings through', async () => {
    const bundle = await makeBundle();
    bundle.decks.push({ id: 'empty', title: 'Empty', createdAt: NOW, updatedAt: NOW });
    const result = validateBundle(bundle);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warnings.some((w) => w.includes('no cards'))).toBe(true);
  });

  it('refuses schema and integrity errors', async () => {
    expect(validateBundle({ nope: true }).ok).toBe(false);
    const bundle = await makeBundle();
    bundle.cards.push(qaCard('orphan', 'missing-deck', 'Q'));
    const result = validateBundle(bundle);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain('missing deck');
  });

  it('reports files that are not JSON', async () => {
    const result = await readBundleFile(new Blob(['{not json']));
    expect(result).toEqual({ ok: false, errors: ['The file is not valid JSON.'] });
  });
});

describe('importBundle (merge)', () => {
  it('is idempotent: importing the same bundle twice adds nothing the second time', async () => {
    const db = freshDb();
    const bundle = await makeBundle();

    const first = await importBundle(db, bundle, { now: NOW });
    expect(first.counts.cards).toEqual({ added: 8, updated: 0, skipped: 0 });
    expect(first.counts.decks.added).toBe(2);
    const afterFirst = await dumpDb(db);
    const counts = await tableCounts(db);

    const second = await importBundle(db, bundle, { now: NOW + 1000 });
    expect(second.counts.cards).toEqual({ added: 0, updated: 0, skipped: 8 });
    expect(second.counts.decks).toEqual({ added: 0, updated: 0, skipped: 2 });
    expect(second.counts.reviewLogs).toEqual({ added: 0, updated: 0, skipped: 2 });
    expect(second.counts.schedule.added).toBe(0);
    expect(await tableCounts(db)).toEqual(counts);
    expect(await dumpDb(db)).toEqual(afterFirst);
    expect(await db.importRuns.count()).toBe(2);
  });

  it('dedupes review logs by card and time even when the log ids change', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    await importBundle(db, bundle);
    const renamed = {
      ...bundle,
      reviewLogs: bundle.reviewLogs.map((l) => ({ ...l, id: `new-${l.id}` })),
    };
    const result = await importBundle(db, renamed);
    expect(result.counts.reviewLogs.added).toBe(0);
    expect(await db.reviewLogs.count()).toBe(2);
  });

  it('leaves local edits alone by default and restores bundle content with overwrite', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    await importBundle(db, bundle);
    await db.cards.update('c1', { starred: true, content: { question: { md: 'edited locally' } } });
    await db.decks.update('d1', { title: 'My title' });
    await db.schedule.update('c1', { reps: 99 });

    await importBundle(db, bundle);
    expect((await db.decks.get('d1'))?.title).toBe('My title');
    expect(((await db.cards.get('c1'))?.content as { question: { md: string } }).question.md).toBe(
      'edited locally',
    );
    expect((await db.schedule.get('c1'))?.reps).toBe(99);

    const over = await importBundle(db, bundle, { overwrite: true });
    expect(over.counts.cards).toEqual({ added: 0, updated: 8, skipped: 0 });
    expect((await db.decks.get('d1'))?.title).toBe('Cells');
    expect(((await db.cards.get('c1'))?.content as { question: { md: string } }).question.md).toBe(
      'Powerhouse of the cell?',
    );
    expect((await db.schedule.get('c1'))?.reps).toBe(2);
    expect(await db.cards.count()).toBe(8);
  });

  it('maps bundle ids onto existing local items matched by origin.gizmoId', async () => {
    const db = freshDb();
    const local = await createDeck(db, { title: 'Local copy' });
    await db.decks.update(local.id, { origin: { source: 'gizmo', gizmoId: 'g-d1' } });

    const bundle = await makeBundle();
    const result = await importBundle(db, bundle);
    expect(result.counts.decks).toEqual({ added: 1, updated: 0, skipped: 1 });
    expect(await db.decks.count()).toBe(2);
    expect(await db.decks.get('d1')).toBeUndefined();
    expect((await db.cards.get('c1'))?.deckId).toBe(local.id);
    expect((await db.reviewLogs.get('r1'))?.deckId).toBe(local.id);
    expect((await db.decks.where('origin.gizmoId').equals('g-d1').toArray()).length).toBe(1);
  });

  it("keeps Gizmo's order current on items a merge skips, without touching their content", async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await db.decks.update('d1', { title: 'Renamed here' });

    const bundle = await makeBundle();
    bundle.decks = bundle.decks.map((d) => ({ ...d, position: d.id === 'd1' ? 3 : 1 }));
    const result = await importBundle(db, bundle);
    expect(result.counts.decks).toEqual({ added: 0, updated: 0, skipped: 2 });
    expect(await db.decks.get('d1')).toMatchObject({ position: 3, title: 'Renamed here' });
    expect((await db.decks.get('d2'))?.position).toBe(1);
  });

  it('gives a new id when a bundle id is already used by a different gizmo item', async () => {
    const db = freshDb();
    await db.decks.add({
      id: 'd1',
      title: 'Other',
      createdAt: NOW,
      updatedAt: NOW,
      origin: { source: 'gizmo', gizmoId: 'other' },
    });
    const bundle = await makeBundle();
    await importBundle(db, bundle);
    expect(await db.decks.count()).toBe(3);
    const cells = await db.decks.where('origin.gizmoId').equals('g-d1').first();
    expect(cells?.id).not.toBe('d1');
    expect((await db.cards.get('c1'))?.deckId).toBe(cells?.id);
  });

  it('collapses bundle items that repeat the same origin', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    bundle.cards.push({ ...(bundle.cards[0] as (typeof bundle.cards)[number]), id: 'c1-dup' });
    const result = await importBundle(db, bundle);
    expect(result.counts.cards).toMatchObject({ added: 8, skipped: 1 });
    expect(await db.cards.count()).toBe(8);
  });

  it('imports embedded images as portable bytes and keeps listed-only images as metadata', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    const missing = { id: 'e'.repeat(64), mime: 'image/jpeg', size: 10 };
    bundle.media.push(missing);
    const result = await importBundle(db, bundle);
    expect(result.warnings).toEqual([]);

    const png = await pngMedia();
    const stored = await db.media.get(png.id);
    expect(isArrayBuffer(stored?.blob)).toBe(true);
    expect(stored?.blob && (await readBlob(stored.blob)).byteLength).toBe(
      base64ToBytes(PNG_B64).length,
    );
    expect(stored?.blob && toBlob(stored.blob, stored.mime).type).toBe('image/png');
    expect(stored?.size).toBe(base64ToBytes(PNG_B64).length);
    expect((await db.media.get(missing.id))?.blob).toBeUndefined();
  });

  it('drops embedded bytes that do not match their sha-256', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    bundle.media = bundle.media.map((m) => ({ ...m, id: 'f'.repeat(64) }));
    bundle.cards = [];
    bundle.schedule = [];
    bundle.reviewLogs = [];
    const result = await importBundle(db, bundle);
    expect(result.warnings[0]).toContain('does not match');
    expect((await db.media.get('f'.repeat(64)))?.blob).toBeUndefined();
  });

  it('fills in missing image bytes on a later import without touching existing blobs', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    const textOnly = { ...bundle, media: bundle.media.map(({ dataBase64: _d, ...m }) => m) };
    await importBundle(db, textOnly);
    const png = await pngMedia();
    expect((await db.media.get(png.id))?.blob).toBeUndefined();

    const result = await importBundle(db, bundle);
    expect(result.counts.media.updated).toBe(1);
    expect((await db.media.get(png.id))?.blob).toBeDefined();
  });

  it('previews counts without writing anything', async () => {
    const db = freshDb();
    const bundle = await makeBundle();
    const { counts, notRestored } = await previewImport(db, bundle);
    expect(counts.cards.added).toBe(8);
    expect(notRestored).toEqual({ decks: 0, cards: 0 });
    expect(await tableCounts(db)).toMatchObject({ cards: 0, decks: 0 });
  });

  it('rolls everything back when a write fails', async () => {
    const db = freshDb();
    vi.spyOn(db.importRuns, 'add').mockRejectedValueOnce(new Error('disk full'));
    await expect(importBundle(db, await makeBundle())).rejects.toThrow('disk full');
    expect(await tableCounts(db)).toMatchObject({ cards: 0, decks: 0, folders: 0, media: 0 });
  });

  it('records an importRuns row with counts and provenance', async () => {
    const db = freshDb();
    const result = await importBundle(db, await makeBundle(), { now: NOW, bundleHash: 'abc' });
    const run = await db.importRuns.get(result.runId);
    expect(run).toMatchObject({
      source: 'gizmo',
      mode: 'merge',
      bundleHash: 'abc',
      startedAt: NOW,
    });
    expect(run?.counts.cards.added).toBe(8);
  });
});

describe('importBundle (replace) and backup round trip', () => {
  it('replace wipes existing content and keeps bundle ids', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await createDeck(db, { title: 'Will be wiped' });

    const small = await makeBundle();
    small.cards = small.cards.slice(0, 2);
    small.schedule = [];
    small.reviewLogs = [];
    small.decks = small.decks.slice(0, 1);
    await importBundle(db, small, { mode: 'replace' });
    expect(await tableCounts(db)).toMatchObject({ decks: 1, cards: 2, schedule: 0, reviewLogs: 0 });
    expect(await db.decks.get('d1')).toBeDefined();
    expect(await db.importRuns.count()).toBe(2);
  });

  it('backup -> wipe -> restore gives identical tables (with embedded images)', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await createDeck(db, { title: 'Mine' });
    const before = await dumpDb(db);

    const file = serializeBundle(await buildBackupBundle(db, { includeMedia: true, now: NOW }));
    const restored = validateBundle(JSON.parse(file));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    const other = freshDb();
    await importBundle(other, await makeBundle(), { mode: 'merge' });
    await importBundle(other, restored.bundle, { mode: 'replace' });
    expect(await dumpDb(other)).toEqual(before);
  });

  it('backup -> delete all data -> restore brings every table back', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await createDeck(db, { title: 'Mine' });
    const before = await dumpDb(db);
    const file = serializeBundle(await buildBackupBundle(db, { includeMedia: true, now: NOW }));

    await deleteAllData(db);
    expect(await tableCounts(db)).toMatchObject({
      cards: 0,
      decks: 0,
      schedule: 0,
      reviewLogs: 0,
      media: 0,
    });

    const restored = validateBundle(JSON.parse(file));
    if (!restored.ok) throw new Error(restored.errors.join());
    await importBundle(db, restored.bundle, { mode: 'replace' });
    expect(await dumpDb(db)).toEqual(before);
  });

  it('a text-only backup restored over the same database keeps the image bytes', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    const before = await dumpDb(db);
    const bundle = roundTrip(await buildBackupBundle(db, { now: NOW }));
    expect(bundle.media.every((m) => m.dataBase64 === undefined)).toBe(true);
    expect(bundle.source).toBe('app-backup');

    await importBundle(db, bundle, { mode: 'replace' });
    expect(await dumpDb(db)).toEqual(before);
  });

  it('restoring a text-only backup into an empty database keeps image metadata without bytes', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    const bundle = roundTrip(await buildBackupBundle(db, { now: NOW }));
    const empty = freshDb();
    await importBundle(empty, bundle, { mode: 'replace' });
    const png = await pngMedia();
    expect(await empty.media.get(png.id)).toMatchObject({ mime: 'image/png', size: png.size });
    expect((await empty.media.get(png.id))?.blob).toBeUndefined();
    expect(await tableCounts(empty)).toMatchObject({ cards: 8, mediaMissingBlob: 1 });
  });

  it('backups never contain the local contentHash and stay valid', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    const text = serializeBundle(await buildBackupBundle(db, { now: NOW }));
    expect(text).not.toContain('contentHash');
    expect(parseBundle(JSON.parse(text)).ok).toBe(true);
  });

  it('records lastBackupAt only when the file was actually written', async () => {
    const { saveTextFile } = await import('../src/lib/fileAccess.ts');
    const save = vi.mocked(saveTextFile);
    const db = freshDb();
    await importBundle(db, await makeBundle());

    save.mockResolvedValueOnce('cancelled');
    await createBackup(db, { now: NOW });
    expect(await getSetting(db, 'lastBackupAt', null)).toBeNull();

    save.mockResolvedValueOnce('saved');
    const result = await createBackup(db, { now: NOW });
    expect(result.fileName).toMatch(/^julia-studyfox-backup-\d{8}-\d{4}\.json$/);
    expect(result.counts.cards).toBe(8);
    expect(await getSetting(db, 'lastBackupAt', null)).toBe(NOW);
  });
});

describe('study settings in backups', () => {
  const SAVED = { newPerDay: 7, questionMode: 'typing', desiredRetention: 0.95 } as const;

  it('backs up only what was saved, and never install-local settings', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await setSetting(db, SETTING_KEYS.lastBackupAt, NOW);
    await setSetting(db, SETTING_KEYS.backupReminderDismissedAt, NOW);
    expect((await buildBackupBundle(db, { now: NOW })).settings).toBeUndefined();

    await setSetting(db, SETTING_KEYS.newPerDay, 5);
    expect(roundTrip(await buildBackupBundle(db, { now: NOW })).settings).toEqual({
      study: { newPerDay: 5 },
    });

    await saveStudySettings(db, SAVED);
    const text = serializeBundle(await buildBackupBundle(db, { now: NOW }));
    expect(JSON.parse(text).settings).toEqual({ study: SAVED });
    expect(text).not.toContain('lastBackupAt');
    expect(text).not.toContain('backupReminderDismissedAt');
  });

  it('backup -> delete all data -> restore brings the study settings back', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await saveStudySettings(db, SAVED);
    const file = serializeBundle(await buildBackupBundle(db, { now: NOW }));

    await deleteAllData(db);
    expect(await loadStudySettings(db)).toMatchObject({
      newPerDay: 20,
      questionMode: 'flashcard',
    });
    const restored = validateBundle(JSON.parse(file));
    if (!restored.ok) throw new Error(restored.errors.join());
    const result = await importBundle(db, restored.bundle, { mode: 'replace' });
    expect(result.settingsRestored).toBe(true);
    expect(await loadStudySettings(db)).toEqual(SAVED);
  });

  it('a merge leaves local settings alone, and a bundle without settings changes none', async () => {
    const source = freshDb();
    await saveStudySettings(source, SAVED);
    const withSettings = roundTrip(await buildBackupBundle(source, { now: NOW }));

    const db = freshDb();
    const local = { newPerDay: 40, questionMode: 'flashcard', desiredRetention: 0.8 } as const;
    await saveStudySettings(db, local);
    expect((await importBundle(db, withSettings, { mode: 'merge' })).settingsRestored).toBe(false);
    expect(await loadStudySettings(db)).toEqual(local);

    const gizmo = await makeBundle();
    expect((await importBundle(db, gizmo, { mode: 'replace' })).settingsRestored).toBe(false);
    expect(await loadStudySettings(db)).toEqual(local);
  });

  it('applies only the keys present, coerced to valid values', async () => {
    const db = freshDb();
    await saveStudySettings(db, {
      newPerDay: 40,
      questionMode: 'typing',
      desiredRetention: 0.8,
    });
    const bundle = await makeBundle();
    bundle.settings = { study: { newPerDay: 99_999, questionMode: 'bogus' } };
    await importBundle(db, bundle, { mode: 'replace' });
    expect(await loadStudySettings(db)).toEqual({
      newPerDay: 1000,
      questionMode: 'flashcard',
      desiredRetention: 0.8,
    });
  });
});

describe('deleted decks and cards', () => {
  const T = NOW + 1000;

  it('a merge leaves out what was deleted here and keeps its review history', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await deleteCard(db, 'c1', T); // has review log r1
    await deleteDeck(db, 'd2', T); // c4 to c8
    expect(await tableCounts(db)).toMatchObject({ decks: 1, cards: 2, reviewLogs: 2 });

    const bundle = await makeBundle();
    expect((await previewImport(db, bundle)).notRestored).toEqual({ decks: 1, cards: 6 });
    const result = await importBundle(db, bundle);
    expect(result.notRestored).toEqual({ decks: 1, cards: 6 });
    expect(result.counts.cards).toEqual({ added: 0, updated: 0, skipped: 2 });
    expect(result.counts.reviewLogs).toMatchObject({ added: 0 });
    expect(await tableCounts(db)).toMatchObject({
      decks: 1,
      cards: 2,
      schedule: 1,
      reviewLogs: 2,
      deletions: 7,
    });
    expect((await db.reviewLogs.get('r1'))?.cardId).toBe('c1');
  });

  it('brings deleted items back on request, with their ids and history', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    const before = await dumpDb(db);
    await deleteCard(db, 'c1', T);
    await deleteDeck(db, 'd2', T);

    const result = await importBundle(db, await makeBundle(), { restoreDeleted: true });
    expect(result.notRestored).toEqual({ decks: 0, cards: 0 });
    expect(result.counts.cards.added).toBe(6);
    // same ids, so the kept review history lines up again and nothing is left over
    expect(await dumpDb(db)).toEqual(before);
  });

  it('a local card without a Gizmo id stays deleted when an older backup is merged', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Mine' });
    const card = await createCard(db, deck.id, { type: 'qa', content: { question: { md: 'Q' } } });
    const older = roundTrip(await buildBackupBundle(db, { now: NOW }));
    await deleteCard(db, card.id, T);

    const result = await importBundle(db, older);
    expect(result.notRestored).toEqual({ decks: 0, cards: 1 });
    expect(await db.cards.count()).toBe(0);
  });

  it('an overwrite never moves a card that lives on into a deck deleted here', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await moveCard(db, 'c4', 'd1');
    await deleteDeck(db, 'd2', T);

    await importBundle(db, await makeBundle(), { overwrite: true });
    expect((await db.cards.get('c4'))?.deckId).toBe('d1');
    expect(await db.decks.get('d2')).toBeUndefined();
    expect(await db.cards.where('deckId').equals('d2').count()).toBe(0);
  });

  it('backup -> wipe -> restore keeps deletions and the history of deleted cards', async () => {
    const db = freshDb();
    await importBundle(db, await makeBundle());
    await deleteCard(db, 'c1', T);
    const before = await dumpDb(db);

    const backup = roundTrip(await buildBackupBundle(db, { includeMedia: true, now: NOW }));
    expect(backup.deletions).toEqual([{ kind: 'card', id: 'c1', gizmoId: 'g-c1', deletedAt: T }]);
    expect(backup.reviewLogs.map((l) => l.id)).toContain('r1');
    expect(checkBundleIntegrity(backup).errors).toEqual([]);

    await deleteAllData(db);
    await importBundle(db, backup, { mode: 'replace' });
    expect(await dumpDb(db)).toEqual(before);

    // ...and the restored deletion still keeps a later Gizmo import from bringing the card back
    expect((await importBundle(db, await makeBundle())).notRestored.cards).toBe(1);
    expect(await db.cards.get('c1')).toBeUndefined();
  });

  it('a merged backup records its deletions, except for items that are live here', async () => {
    const source = freshDb();
    await importBundle(source, await makeBundle());
    await deleteCard(source, 'c1', T);
    const backup = roundTrip(await buildBackupBundle(source, { now: NOW }));

    const empty = freshDb();
    await importBundle(empty, backup);
    expect(await empty.deletions.count()).toBe(1);
    expect((await empty.reviewLogs.get('r1'))?.cardId).toBe('c1');
    // the merged history stays valid: a backup of this install passes its own integrity check
    const again = roundTrip(await buildBackupBundle(empty, { now: NOW }));
    expect(checkBundleIntegrity(again).errors).toEqual([]);

    const live = freshDb();
    await importBundle(live, await makeBundle());
    await importBundle(live, backup);
    expect(await live.deletions.count()).toBe(0);
    expect(await live.cards.get('c1')).toBeDefined();
  });
});

describe('backupStatus', () => {
  it('flags never, stale (> 7 days) and fresh backups', () => {
    const day = 86_400_000;
    expect(backupStatus(null, NOW)).toBe('never');
    expect(backupStatus(NOW - 7 * day, NOW)).toBe('fresh');
    expect(backupStatus(NOW - 7 * day - 1, NOW)).toBe('stale');
  });
});

describe('importMediaFiles', () => {
  it('loads files named by sha-256, verifies them and skips unknown names', async () => {
    const db = freshDb();
    const bytes = base64ToBytes(PNG_B64);
    const id = await sha256Hex(bytes);
    await db.media.put({ id, mime: 'image/png', size: bytes.length });

    const good = new File([bytes], `${id}.png`, { type: 'image/png' });
    const wrong = new File([new Uint8Array([9, 9])], `${'a'.repeat(64)}.png`);
    const stray = new File([bytes], 'notes.txt');

    const result = await importMediaFiles(db, [good, wrong, stray]);
    expect(result).toMatchObject({
      loaded: 1,
      mismatched: [`${'a'.repeat(64)}.png`],
      ignored: ['notes.txt'],
    });
    const stored = (await db.media.get(id))?.blob;
    expect(stored && (await readBlob(stored)).byteLength).toBe(bytes.length);

    const again = await importMediaFiles(db, [good]);
    expect(again).toMatchObject({ loaded: 0, alreadyHad: 1 });
  });
});
