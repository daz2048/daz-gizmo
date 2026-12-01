import { highlightPool } from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import {
  countIntroducedSince,
  getSchedules,
  listDueSchedules,
  listIntroducedSchedules,
} from '../../db/repositories/schedule.ts';
import type { CardRow, ScheduleRow } from '../../db/types.ts';
import { dayKey, startOfDay } from '../../lib/time.ts';
import { buildDeckTree } from '../decks/tree.ts';

export interface QueueItem {
  card: CardRow;
  /** Absent for a card that has never been studied. */
  schedule: ScheduleRow | undefined;
}

export interface QueueSelection {
  items: QueueItem[];
  dueCount: number;
  newCount: number;
}

export interface QueueInputs {
  /** Introduced cards whose due time has passed, most overdue first. */
  due: QueueItem[];
  /** Never-studied cards in study order. */
  unseen: QueueItem[];
  introducedToday: number;
}

/** Due cards first, then as many new cards as today's allowance still permits. */
export function selectQueue(inputs: QueueInputs, newPerDay: number): QueueSelection {
  const allowance = Math.max(0, newPerDay - inputs.introducedToday);
  const fresh = inputs.unseen.slice(0, allowance);
  return {
    items: [...inputs.due, ...fresh],
    dueCount: inputs.due.length,
    newCount: fresh.length,
  };
}

export interface StudyQueue extends QueueSelection {
  /** Highlights from every card in a deck, used as multiple-choice distractors. */
  poolFor(deckId: string): string[];
}

export interface BuildQueueOptions {
  /** One deck, or every active deck when omitted. */
  deckId?: string;
  /** Several decks in study order (a folder and its subdecks); wins over `deckId`. */
  deckIds?: readonly string[];
  newPerDay: number;
  now: number;
  timeZone?: string;
}

/** The daily new-card allowance is global: cards introduced today in any deck count against it. */
export async function loadQueueInputs(
  db: AppDb,
  opts: Pick<BuildQueueOptions, 'deckId' | 'deckIds' | 'now' | 'timeZone'>,
): Promise<{ inputs: QueueInputs; cardsByDeck: Map<string, CardRow[]> }> {
  const deckIds = opts.deckIds
    ? [...opts.deckIds]
    : opts.deckId
      ? (await db.decks.get(opts.deckId))
        ? [opts.deckId]
        : []
      : buildDeckTree(await listFolders(db), await listDecks(db)).orderedDecks.map((d) => d.id);
  const deckOrder = new Map(deckIds.map((id, i) => [id, i]));

  const cards = await db.cards.where('deckId').anyOf(deckIds).toArray();
  cards.sort(
    (a, b) =>
      (deckOrder.get(a.deckId) ?? 0) - (deckOrder.get(b.deckId) ?? 0) || a.position - b.position,
  );
  const cardsByDeck = new Map<string, CardRow[]>(deckIds.map((id) => [id, []]));
  for (const card of cards) cardsByDeck.get(card.deckId)?.push(card);

  const byId = new Map(cards.map((c) => [c.id, c]));
  const [dueRows, introducedRows, introducedToday] = await Promise.all([
    listDueSchedules(db, opts.now),
    listIntroducedSchedules(db),
    countIntroducedSince(db, startOfDay(dayKey(opts.now, opts.timeZone), opts.timeZone)),
  ]);

  const due: QueueItem[] = [];
  for (const schedule of dueRows) {
    const card = byId.get(schedule.cardId);
    if (card) due.push({ card, schedule });
  }
  const introduced = new Set(introducedRows.map((s) => s.cardId));
  const unseen: QueueItem[] = cards
    .filter((c) => !introduced.has(c.id))
    .map((card) => ({ card, schedule: undefined }));

  return { inputs: { due, unseen, introducedToday }, cardsByDeck };
}

function withPools(selection: QueueSelection, cardsByDeck: Map<string, CardRow[]>): StudyQueue {
  const pools = new Map<string, string[]>();
  return {
    ...selection,
    poolFor(deckId) {
      let pool = pools.get(deckId);
      if (!pool) {
        pool = highlightPool(cardsByDeck.get(deckId) ?? []);
        pools.set(deckId, pool);
      }
      return pool;
    },
  };
}

export async function buildStudyQueue(db: AppDb, opts: BuildQueueOptions): Promise<StudyQueue> {
  const { inputs, cardsByDeck } = await loadQueueInputs(db, opts);
  return withPools(selectQueue(inputs, opts.newPerDay), cardsByDeck);
}

/**
 * Exactly these cards, in this order, whether due or not (restudying mistakes from history). Answers are normal
 * reviews: they are logged and rescheduled. Cards deleted since are skipped; the new-card allowance does not apply.
 */
export async function buildCardListQueue(
  db: AppDb,
  cardIds: readonly string[],
): Promise<StudyQueue> {
  const ids = [...new Set(cardIds)];
  const cards = (await db.cards.bulkGet(ids)).filter((c) => c !== undefined);
  const schedules = await getSchedules(
    db,
    cards.map((c) => c.id),
  );
  const items: QueueItem[] = cards.map((card) => ({ card, schedule: schedules.get(card.id) }));
  const deckIds = [...new Set(cards.map((c) => c.deckId))];
  const cardsByDeck = new Map<string, CardRow[]>(deckIds.map((id) => [id, []]));
  for (const card of await db.cards.where('deckId').anyOf(deckIds).toArray())
    cardsByDeck.get(card.deckId)?.push(card);
  const unseen = items.filter((i) => !i.schedule || i.schedule.state === 0).length;
  return withPools({ items, dueCount: items.length - unseen, newCount: unseen }, cardsByDeck);
}
