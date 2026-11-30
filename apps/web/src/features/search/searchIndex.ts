import { cardFace, cardSearchText, stripHighlights } from '@julia-studyfox/core';
import MiniSearch from 'minisearch';
import type { AppDb } from '../../db/dexie.ts';

export interface SearchDoc {
  id: string;
  kind: 'card' | 'deck';
  deckId: string;
  cardId?: string;
  title: string;
  text: string;
}

export type SearchIndex = MiniSearch<SearchDoc>;

export interface SearchHit {
  id: string;
  kind: 'card' | 'deck';
  deckId: string;
  cardId?: string;
  title: string;
  snippet: string;
  score: number;
}

const SNIPPET_LENGTH = 140;

const shorten = (s: string, n: number) => {
  const flat = s.replace(/\s+/g, ' ').trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

export function createIndex(): SearchIndex {
  return new MiniSearch<SearchDoc>({
    fields: ['title', 'text'],
    storeFields: ['kind', 'deckId', 'cardId', 'title', 'text'],
    searchOptions: { prefix: true, fuzzy: 0.2, combineWith: 'AND', boost: { title: 2 } },
  });
}

export async function buildSearchIndex(db: AppDb): Promise<SearchIndex> {
  const [decks, cards] = await Promise.all([db.decks.toArray(), db.cards.toArray()]);
  const index = createIndex();
  const docs: SearchDoc[] = [
    ...decks.map((d) => ({
      id: `deck:${d.id}`,
      kind: 'deck' as const,
      deckId: d.id,
      title: d.title,
      text: d.description ?? '',
    })),
    ...cards.map((c) => ({
      id: `card:${c.id}`,
      kind: 'card' as const,
      deckId: c.deckId,
      cardId: c.id,
      title: shorten(stripHighlights(cardFace(c).front), 100),
      text: cardSearchText(c),
    })),
  ];
  await index.addAllAsync(docs, { chunkSize: 500 });
  return index;
}

interface Cached {
  index?: Promise<SearchIndex>;
}
const caches = new WeakMap<AppDb, Cached>();

function cacheFor(db: AppDb): Cached {
  let cache = caches.get(db);
  if (!cache) {
    cache = {};
    caches.set(db, cache);
    const dirty = () => {
      delete cache?.index;
    };
    for (const table of [db.cards, db.decks]) {
      table.hook('creating', dirty);
      table.hook('updating', dirty);
      table.hook('deleting', dirty);
    }
  }
  return cache;
}

/** Built on first use and reused until a card or deck changes. */
export function getSearchIndex(db: AppDb): Promise<SearchIndex> {
  const cache = cacheFor(db);
  cache.index ??= buildSearchIndex(db);
  return cache.index;
}

export function searchIndex(
  index: SearchIndex,
  query: string,
  opts: { deckId?: string; limit?: number } = {},
): SearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const results = index.search(q, opts.deckId ? { filter: (r) => r.deckId === opts.deckId } : {});
  return results.slice(0, opts.limit ?? 50).map((r) => ({
    id: r.id,
    kind: r.kind as 'card' | 'deck',
    deckId: r.deckId as string,
    ...(r.cardId ? { cardId: r.cardId as string } : {}),
    title: r.title as string,
    snippet: shorten((r.text as string) ?? '', SNIPPET_LENGTH),
    score: r.score,
  }));
}
