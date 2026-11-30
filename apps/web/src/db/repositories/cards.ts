import Dexie from 'dexie';
import { contentHash, type Card, type CardOf, type CardType } from '@julia-studyfox/core';
import { newId } from '../../lib/ids.ts';
import type { AppDb } from '../dexie.ts';
import type { CardRow } from '../types.ts';

/** The editable part of a card; everything else is filled in by the repository. */
export type CardDraft = { [T in CardType]: { type: T; content: CardOf<T>['content'] } }[CardType];

export function withContentHash(card: Card): CardRow {
  return { ...card, contentHash: contentHash(card.content) };
}

/** Cards of a deck in display order, via the compound index. */
export function listDeckCards(db: AppDb, deckId: string): Promise<CardRow[]> {
  return db.cards
    .where('[deckId+position]')
    .between([deckId, Dexie.minKey], [deckId, Dexie.maxKey])
    .toArray();
}

export const getCard = (db: AppDb, id: string) => db.cards.get(id);

async function nextPosition(db: AppDb, deckId: string): Promise<number> {
  const last = await db.cards
    .where('[deckId+position]')
    .between([deckId, Dexie.minKey], [deckId, Dexie.maxKey])
    .last();
  return last ? last.position + 1 : 0;
}

export async function createCard(
  db: AppDb,
  deckId: string,
  draft: CardDraft,
  now = Date.now(),
): Promise<CardRow> {
  return db.transaction('rw', db.cards, async () => {
    const card = withContentHash({
      ...draft,
      id: newId(now),
      deckId,
      position: await nextPosition(db, deckId),
      starred: false,
      createdAt: now,
      updatedAt: now,
    } as Card);
    await db.cards.add(card);
    return card;
  });
}

export async function updateCardContent(
  db: AppDb,
  id: string,
  draft: CardDraft,
  now = Date.now(),
): Promise<void> {
  const existing = await db.cards.get(id);
  if (!existing) throw new Error(`Card ${id} no longer exists`);
  await db.cards.put(withContentHash({ ...existing, ...draft, updatedAt: now } as Card));
}

export async function setStarred(db: AppDb, id: string, starred: boolean): Promise<void> {
  await db.cards.update(id, { starred });
}

/** Moves a card to the end of another deck; its history follows so per-deck stats stay right. */
export async function moveCard(
  db: AppDb,
  id: string,
  deckId: string,
  now = Date.now(),
): Promise<void> {
  await db.transaction('rw', db.cards, db.reviewLogs, async () => {
    const position = await nextPosition(db, deckId);
    await db.cards.update(id, { deckId, position, updatedAt: now });
    await db.reviewLogs.where('cardId').equals(id).modify({ deckId });
  });
}

/**
 * Deletes cards and their schedules. Review logs stay so the streak and stats keep those days, and a
 * deletion record keeps later imports from bringing the cards back.
 */
export async function deleteCardsByIds(db: AppDb, ids: string[], now = Date.now()): Promise<void> {
  if (ids.length === 0) return;
  await db.transaction('rw', [db.cards, db.schedule, db.deletions], async () => {
    const cards = (await db.cards.bulkGet(ids)).filter((c) => c !== undefined);
    await db.deletions.bulkPut(
      cards.map((c) => ({
        kind: 'card' as const,
        id: c.id,
        ...(c.origin ? { gizmoId: c.origin.gizmoId } : {}),
        deletedAt: now,
      })),
    );
    await db.cards.bulkDelete(ids);
    await db.schedule.bulkDelete(ids);
  });
}

export const deleteCard = (db: AppDb, id: string, now?: number) => deleteCardsByIds(db, [id], now);
