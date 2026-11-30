import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { AppDb } from '../src/db/dexie.ts';
import {
  archiveDeck,
  countsPerDeck,
  createCard,
  createDeck,
  createFolder,
  deleteAllData,
  deleteCard,
  deleteDeck,
  deleteFolder,
  getSetting,
  listDeckCards,
  listDecks,
  listDueSchedules,
  moveCard,
  putMediaBlob,
  restoreDeck,
  setSetting,
  tableCounts,
  updateCardContent,
} from '../src/db/index.ts';
import { DB_VERSIONS } from '../src/db/migrations.ts';
import { DAY, freshDb, NOW, qaCard, reviewLog, schedule } from './helpers.ts';

describe('repositories', () => {
  it('creates decks and cards with ULIDs, sequential positions and a content hash', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: '  Spanish ' }, NOW);
    expect(deck.title).toBe('Spanish');
    expect(deck.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const a = await createCard(
      db,
      deck.id,
      { type: 'qa', content: { question: { md: 'Q1' } } },
      NOW,
    );
    const b = await createCard(
      db,
      deck.id,
      { type: 'fill_blanks', content: { text: { md: 'A ==b==' } } },
      NOW,
    );
    expect([a.position, b.position]).toEqual([0, 1]);
    expect(a.contentHash).not.toBe(b.contentHash);
    expect((await listDeckCards(db, deck.id)).map((c) => c.id)).toEqual([a.id, b.id]);

    await updateCardContent(
      db,
      a.id,
      { type: 'qa', content: { question: { md: 'Q1 edited' } } },
      NOW + 5,
    );
    const edited = await db.cards.get(a.id);
    expect(edited?.contentHash).not.toBe(a.contentHash);
    expect(edited?.updatedAt).toBe(NOW + 5);
  });

  it('lists active and archived decks and restores them', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Old' });
    await createDeck(db, { title: 'Current' });
    await archiveDeck(db, deck.id);
    expect((await listDecks(db)).map((d) => d.title)).toEqual(['Current']);
    expect((await listDecks(db, { archived: true })).map((d) => d.title)).toEqual(['Old']);
    await restoreDeck(db, deck.id);
    expect(await listDecks(db, { archived: true })).toEqual([]);
  });

  it('deletes cards and decks with their schedules, but keeps review history and remembers them', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const card = await createCard(db, deck.id, { type: 'qa', content: { question: { md: 'Q' } } });
    await db.cards.update(card.id, { origin: { source: 'gizmo', gizmoId: 'g-card' } });
    await db.schedule.put(schedule(card.id));
    await db.reviewLogs.put(reviewLog('r1', card.id, deck.id));

    await deleteCard(db, card.id, NOW);
    expect(await tableCounts(db)).toMatchObject({
      cards: 0,
      schedule: 0,
      reviewLogs: 1,
      decks: 1,
      deletions: 1,
    });
    expect(await db.deletions.get(['card', card.id])).toEqual({
      kind: 'card',
      id: card.id,
      gizmoId: 'g-card',
      deletedAt: NOW,
    });

    const other = await createCard(db, deck.id, {
      type: 'qa',
      content: { question: { md: 'Q2' } },
    });
    await db.schedule.put(schedule(other.id));
    await db.reviewLogs.put(reviewLog('r2', other.id, deck.id));
    await deleteDeck(db, deck.id, NOW);
    expect(await tableCounts(db)).toMatchObject({
      decks: 0,
      cards: 0,
      schedule: 0,
      reviewLogs: 2,
      deletions: 3,
    });
    expect(await db.deletions.get(['deck', deck.id])).toMatchObject({ kind: 'deck', id: deck.id });
    expect((await db.deletions.get(['deck', deck.id]))?.gizmoId).toBeUndefined();
  });

  it('moves a card with its history to another deck, appended at the end', async () => {
    const db = freshDb();
    const a = await createDeck(db, { title: 'A' });
    const b = await createDeck(db, { title: 'B' });
    await createCard(db, b.id, { type: 'qa', content: { question: { md: 'existing' } } });
    const card = await createCard(db, a.id, { type: 'qa', content: { question: { md: 'mover' } } });
    await db.reviewLogs.put(reviewLog('r1', card.id, a.id));

    await moveCard(db, card.id, b.id);
    expect(await db.cards.get(card.id)).toMatchObject({ deckId: b.id, position: 1 });
    expect((await db.reviewLogs.get('r1'))?.deckId).toBe(b.id);
  });

  it('re-parents decks and child folders when a folder is deleted', async () => {
    const db = freshDb();
    const parent = await createFolder(db, { name: 'Parent' });
    const child = await createFolder(db, { name: 'Child', parentId: parent.id });
    const deck = await createDeck(db, { title: 'D', folderId: child.id });
    await deleteFolder(db, child.id);
    expect((await db.decks.get(deck.id))?.folderId).toBe(parent.id);
    await deleteFolder(db, parent.id);
    expect((await db.decks.get(deck.id))?.folderId).toBeUndefined();
  });

  it('finds due cards through the [state+due] index and counts per deck', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'D' });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      ids.push(
        (await createCard(db, deck.id, { type: 'qa', content: { question: { md: `Q${i}` } } })).id,
      );
    }
    await db.schedule.bulkPut([
      schedule(ids[0] as string, { state: 2, due: NOW - DAY }),
      schedule(ids[1] as string, { state: 1, due: NOW - 5 }),
      schedule(ids[2] as string, { state: 2, due: NOW + DAY }),
      schedule(ids[3] as string, { state: 0, due: NOW - DAY }),
    ]);
    const due = await listDueSchedules(db, NOW);
    expect(due.map((s) => s.cardId)).toEqual([ids[0], ids[1]]);
    expect((await countsPerDeck(db, NOW)).get(deck.id)).toEqual({ total: 5, due: 2, unseen: 2 });
  });

  it('stores settings and media blobs, and wipes everything on demand', async () => {
    const db = freshDb();
    expect(await getSetting(db, 'x', 7)).toBe(7);
    await setSetting(db, 'x', 9);
    expect(await getSetting(db, 'x', 7)).toBe(9);

    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const row = await putMediaBlob(db, blob);
    expect(row.id).toHaveLength(64);
    expect((await putMediaBlob(db, blob)).id).toBe(row.id);
    expect(await db.media.count()).toBe(1);

    await deleteAllData(db);
    expect(await tableCounts(db)).toMatchObject({ media: 0 });
    expect(await db.settings.count()).toBe(0);
  });
});

describe('schema versions', () => {
  it('opens a database created at v1 with the current code and keeps its data', async () => {
    const name = `fixture-v1-${Date.now()}`;
    // The fixture is written with a frozen copy of the v1 schema, independent of the app code.
    const old = new Dexie(name);
    old.version(1).stores({
      folders: 'id, parentId',
      decks: 'id, folderId, origin.gizmoId',
      cards: 'id, deckId, [deckId+position], origin.gizmoId',
      schedule: 'cardId, due, state, [state+due]',
      reviewLogs: 'id, cardId, reviewedAt, deckId',
      media: 'id',
      settings: 'key',
      importRuns: 'id, startedAt',
    });
    await old.table('decks').add({
      id: 'd1',
      title: 'Old deck',
      createdAt: NOW,
      updatedAt: NOW,
      origin: { source: 'gizmo', gizmoId: 'g1' },
    });
    await old.table('cards').add(qaCard('c1', 'd1', 'Q', 'A ==b=='));
    await old.table('schedule').add(schedule('c1'));
    await old.table('settings').add({ key: 'lastBackupAt', value: NOW });
    old.close();

    const db = new AppDb(name);
    try {
      expect(await db.decks.where('origin.gizmoId').equals('g1').count()).toBe(1);
      expect((await listDeckCards(db, 'd1')).map((c) => c.id)).toEqual(['c1']);
      expect((await db.schedule.get('c1'))?.state).toBe(2);
      expect(await getSetting(db, 'lastBackupAt', 0)).toBe(NOW);
      expect(db.verno).toBe(DB_VERSIONS.at(-1)?.version);
      // v2 added the deletions table: it starts empty and is usable on an upgraded database.
      expect(await db.deletions.count()).toBe(0);
      await db.deletions.put({ kind: 'card', id: 'c0', gizmoId: 'g0', deletedAt: NOW });
      expect(await db.deletions.get(['card', 'c0'])).toMatchObject({ gizmoId: 'g0' });
    } finally {
      await db.delete();
    }
  });

  it('upgrades through a later version and runs its upgrade function', async () => {
    const name = `fixture-upgrade-${Date.now()}`;
    const current = new AppDb(name);
    await current.cards.add({ ...qaCard('c1', 'd1', 'Q'), contentHash: 'h' });
    current.close();

    const next = (DB_VERSIONS.at(-1)?.version ?? 1) + 1;
    const later = new AppDb(name, [
      ...DB_VERSIONS,
      {
        version: next,
        stores: { cards: 'id, deckId, [deckId+position], origin.gizmoId, contentHash' },
        upgrade: (tx) => tx.table('cards').toCollection().modify({ contentHash: 'rehashed' }),
      },
    ]);
    try {
      expect(await later.cards.where('contentHash').equals('rehashed').count()).toBe(1);
      expect(await later.cards.count()).toBe(1);
    } finally {
      await later.delete();
    }
  });
});
