import { newId } from '../../lib/ids.ts';
import type { AppDb } from '../dexie.ts';
import type { DeckRow } from '../types.ts';
import { deleteCardsByIds } from './cards.ts';

/** Sorted by position, then title; use `buildDeckTree` for the order across folders. */
export async function listDecks(db: AppDb, opts: { archived?: boolean } = {}): Promise<DeckRow[]> {
  const all = await db.decks.toArray();
  const wantArchived = opts.archived ?? false;
  return all
    .filter((d) => (d.archivedAt !== undefined) === wantArchived)
    .sort(
      (a, b) =>
        (a.position ?? Number.POSITIVE_INFINITY) - (b.position ?? Number.POSITIVE_INFINITY) ||
        a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }),
    );
}

export const getDeck = (db: AppDb, id: string) => db.decks.get(id);

export async function createDeck(
  db: AppDb,
  input: { title: string; description?: string; folderId?: string },
  now = Date.now(),
): Promise<DeckRow> {
  const deck: DeckRow = {
    id: newId(now),
    title: input.title.trim() || 'Untitled deck',
    createdAt: now,
    updatedAt: now,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.folderId ? { folderId: input.folderId } : {}),
  };
  await db.decks.add(deck);
  return deck;
}

export async function updateDeck(
  db: AppDb,
  id: string,
  patch: { title?: string; description?: string },
  now = Date.now(),
): Promise<void> {
  const changes: Partial<DeckRow> = { updatedAt: now };
  if (patch.title !== undefined) changes.title = patch.title.trim() || 'Untitled deck';
  if (patch.description !== undefined) changes.description = patch.description.trim() || undefined;
  await db.decks.update(id, changes);
}

export async function setDeckFolder(
  db: AppDb,
  id: string,
  folderId: string | undefined,
  now = Date.now(),
): Promise<void> {
  await db.decks.update(id, { folderId, updatedAt: now });
}

export const archiveDeck = (db: AppDb, id: string, now = Date.now()) =>
  db.decks.update(id, { archivedAt: now, updatedAt: now });

export const restoreDeck = (db: AppDb, id: string, now = Date.now()) =>
  db.decks.update(id, { archivedAt: undefined, updatedAt: now });

/** Deletes the deck with its cards and schedules; review history stays and imports will not bring them back. */
export async function deleteDeck(db: AppDb, id: string, now = Date.now()): Promise<void> {
  await db.transaction('rw', [db.decks, db.cards, db.schedule, db.deletions], async () => {
    const deck = await db.decks.get(id);
    const cardIds = (await db.cards.where('deckId').equals(id).primaryKeys()) as string[];
    await deleteCardsByIds(db, cardIds, now);
    if (deck) {
      await db.deletions.put({
        kind: 'deck',
        id,
        ...(deck.origin ? { gizmoId: deck.origin.gizmoId } : {}),
        deletedAt: now,
      });
    }
    await db.decks.delete(id);
  });
}
