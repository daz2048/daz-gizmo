import type { AppDb } from '../../db/dexie.ts';
import { countsPerDeck, type DeckCounts } from '../../db/repositories/counts.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import type { DeckRow } from '../../db/types.ts';

export interface RecentDeck {
  deck: DeckRow;
  counts: DeckCounts;
}

/**
 * Decks to jump back into: the ones studied most recently first, then the most recently edited,
 * so a brand-new install with no reviews still has something to offer.
 */
export async function recentDecks(db: AppDb, now: number, limit = 3): Promise<RecentDeck[]> {
  const [decks, logs, counts] = await Promise.all([
    listDecks(db),
    db.reviewLogs.orderBy('reviewedAt').reverse().limit(400).toArray(),
    countsPerDeck(db, now),
  ]);
  const byId = new Map(decks.map((d) => [d.id, d]));
  const order: string[] = [];
  for (const log of logs)
    if (byId.has(log.deckId) && !order.includes(log.deckId)) order.push(log.deckId);
  const rest = decks
    .filter((d) => !order.includes(d.id))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((d) => d.id);
  return [...order, ...rest].slice(0, limit).flatMap((id) => {
    const deck = byId.get(id);
    const c = counts.get(id);
    return deck && c ? [{ deck, counts: c }] : [];
  });
}
