import { cardMarkdown, extractMediaIds, type Card, type ExportBundle } from '@julia-studyfox/core';

export function referencedMediaIds(cards: Card[]): Set<string> {
  const ids = new Set<string>();
  for (const card of cards) {
    cardMarkdown(card)
      .flatMap(extractMediaIds)
      .forEach((id) => ids.add(id));
    if (card.type === 'image_question') ids.add(card.content.mediaId);
  }
  return ids;
}

export function typeHistogram(cards: Card[]): Record<string, number> {
  const histogram: Record<string, number> = {};
  for (const card of cards) histogram[card.type] = (histogram[card.type] ?? 0) + 1;
  return histogram;
}

export interface DeckCount {
  id: string;
  title: string;
  cards: number;
}

export function deckCounts(bundle: Pick<ExportBundle, 'decks' | 'cards'>): DeckCount[] {
  const counts = new Map<string, number>();
  for (const card of bundle.cards) counts.set(card.deckId, (counts.get(card.deckId) ?? 0) + 1);
  return bundle.decks.map((deck) => ({
    id: deck.id,
    title: deck.title,
    cards: counts.get(deck.id) ?? 0,
  }));
}
