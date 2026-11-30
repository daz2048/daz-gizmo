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
  /** Indexed words the query matched (lower case); `highlightSegments` marks them. */
  terms: string[];
  score: number;
}

export interface Segment {
  text: string;
  match: boolean;
}

const SNIPPET_LENGTH = 140;
/** How much text a snippet keeps before the first match when it has to start mid-text. */
const SNIPPET_LEAD = 40;

const flatten = (s: string) => s.replace(/\s+/g, ' ').trim();

const shorten = (s: string, n: number) => {
  const flat = flatten(s);
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-word matcher for indexed terms; word edges follow MiniSearch's tokenizer (spaces and punctuation). */
function termPattern(terms: readonly string[]): RegExp | null {
  const words = [...new Set(terms.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (words.length === 0) return null;
  const edge = '\\s\\p{Z}\\p{P}';
  return new RegExp(
    `(?<=^|[${edge}])(?:${words.map(escapeRegExp).join('|')})(?=$|[${edge}])`,
    'giu',
  );
}

/** Splits text into plain and matched parts so the UI can mark matches without injecting HTML. */
export function highlightSegments(text: string, terms: readonly string[]): Segment[] {
  const pattern = termPattern(terms);
  if (!pattern || !text) return text ? [{ text, match: false }] : [];
  const segments: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) segments.push({ text: text.slice(last, m.index), match: false });
    segments.push({ text: m[0], match: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), match: false });
  return segments;
}

/** A snippet of at most `length` characters that shows the first matched term, cut at word edges. */
export function matchSnippet(
  text: string,
  terms: readonly string[],
  length: number = SNIPPET_LENGTH,
): string {
  const flat = flatten(text);
  if (flat.length <= length) return flat;
  const pattern = termPattern(terms);
  const first = pattern ? pattern.exec(flat) : null;
  if (!first || first.index + first[0].length <= length - 1) return shorten(flat, length);
  let start = Math.max(0, first.index - SNIPPET_LEAD);
  const space = flat.lastIndexOf(' ', start);
  if (space > 0 && first.index - space <= SNIPPET_LEAD * 2) start = space + 1;
  if (start === 0) return shorten(flat, length);
  const room = length - 1;
  if (start + room >= flat.length) return `…${flat.slice(start)}`;
  return `…${flat.slice(start, start + room - 1)}…`;
}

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
    snippet: matchSnippet((r.text as string) ?? '', r.terms),
    terms: r.terms,
    score: r.score,
  }));
}
