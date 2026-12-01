import Dexie, { liveQuery } from 'dexie';
import {
  cardFace,
  cardMarkdown,
  cardSearchText,
  extractMediaIds,
  plainText,
} from '@julia-studyfox/core';
import MiniSearch, { type SearchResult } from 'minisearch';
import type { AppDb } from '../../db/dexie.ts';
import type { CardRow, DeckRow, FolderRow } from '../../db/types.ts';
import { buildDeckTree, type FolderNode, type TreeNode } from '../decks/tree.ts';
import { flatten, matchSnippet, shorten, termOf, tokenize } from './searchText.ts';

/** A folder's key, as used in a result's `within` list and in a search address's `?in=`. */
export const folderKey = (id: string) => `folder:${id}`;
export const deckKey = (id: string) => `deck:${id}`;

/** Where a result lives, worked out once per index from the tree the deck pages show. */
export interface Place {
  /** The page it opens: a folder page, or a deck page. */
  href: string;
  /** Titles from the top level down to this place, itself last. */
  trail: string[];
  /** This place and every folder above it, so a scope matches everything beneath it. */
  within: string[];
  archived: boolean;
}

export interface SearchDoc {
  id: string;
  kind: 'deck' | 'card';
  /** Key of the place the result lives in. */
  place: string;
  deckId?: string;
  cardId?: string;
  title: string;
  /** Searched along with the title. */
  text: string;
  /** What the snippet is cut from. */
  body: string;
  image?: boolean;
}

export interface SearchIndex {
  mini: MiniSearch<SearchDoc>;
  places: ReadonlyMap<string, Place>;
}

export interface SearchHit {
  id: string;
  kind: 'deck' | 'card';
  href: string;
  deckId?: string;
  cardId?: string;
  title: string;
  snippet: string;
  /** Titles above the result, top level first: the ancestors of a deck, the deck (and folders) holding a card. */
  path: string[];
  hasImage: boolean;
  archived: boolean;
  /** Indexed words the query matched (folded); `highlightSegments` marks them. */
  terms: string[];
  score: number;
}

export interface GroupedHits {
  decks: SearchHit[];
  cards: SearchHit[];
  /** How many matched in all, whatever the limits cut. */
  deckTotal: number;
  cardTotal: number;
}

const TITLE_LENGTH = 100;
export const DECK_LIMIT = 20;
export const CARD_LIMIT = 50;

function createMini(): MiniSearch<SearchDoc> {
  return new MiniSearch<SearchDoc>({
    fields: ['title', 'text'],
    storeFields: ['kind', 'place', 'deckId', 'cardId', 'title', 'body', 'image'],
    tokenize,
    processTerm: termOf,
    searchOptions: {
      combineWith: 'AND',
      boost: { title: 2 },
      // The word being typed may be unfinished; earlier words only if they are not tiny ("a", "of").
      prefix: (term, i, terms) => i === terms.length - 1 || term.length > 2,
      fuzzy: (term) => (term.length >= 8 ? 2 : term.length >= 5 ? 1 : false),
    },
  });
}

function cardDoc(card: CardRow, place: string): SearchDoc {
  const front = flatten(plainText(cardFace(card).front));
  const text = cardSearchText(card);
  const flatText = flatten(text);
  // When the title shows the whole front, the snippet carries only the rest, so nothing is said twice.
  const frontIsTitle = front !== '' && front.length <= TITLE_LENGTH && flatText.startsWith(front);
  const image =
    card.type === 'image_question' ||
    cardMarkdown(card).some((md) => extractMediaIds(md).length > 0);
  return {
    id: `card:${card.id}`,
    kind: 'card',
    place,
    deckId: card.deckId,
    cardId: card.id,
    title: shorten(front, TITLE_LENGTH),
    text,
    body: frontIsTitle ? flatText.slice(front.length).trim() : flatText,
    ...(image ? { image: true } : {}),
  };
}

/** The index of what the deck pages show, built from rows already read (so it never holds a transaction open). */
async function indexRows(
  folders: readonly FolderRow[],
  decks: readonly DeckRow[],
  cards: readonly CardRow[],
): Promise<SearchIndex> {
  const tree = buildDeckTree(
    folders,
    decks.filter((d) => d.archivedAt === undefined),
  );
  const places = new Map<string, Place>();
  const docs: SearchDoc[] = [];

  const addDeck = (deck: DeckRow, parent: Place | undefined, archived: boolean) => {
    const key = deckKey(deck.id);
    places.set(key, {
      href: `/decks/${deck.id}`,
      trail: [...(parent?.trail ?? []), deck.title],
      within: [...(parent?.within ?? []), key],
      archived,
    });
    const description = deck.description ?? '';
    docs.push({
      id: key,
      kind: 'deck',
      place: key,
      title: deck.title,
      text: description,
      body: description,
    });
  };

  const addFolder = (node: FolderNode, parent: Place | undefined) => {
    const key = folderKey(node.id);
    const place: Place = {
      href: `/folders/${node.id}`,
      trail: [...(parent?.trail ?? []), node.title],
      within: [...(parent?.within ?? []), key],
      archived: false,
    };
    places.set(key, place);
    const own = node.ownDeck;
    if (own) {
      // The folder's own cards belong to it: they share its trail, and its title (which can be edited
      // separately) is searchable too.
      places.set(deckKey(own.id), {
        href: `/decks/${own.id}`,
        trail: place.trail,
        within: [...place.within, deckKey(own.id)],
        archived: false,
      });
    }
    const description = own?.description ?? '';
    docs.push({
      id: key,
      kind: 'deck',
      place: key,
      title: node.title,
      text: [own && own.title !== node.title ? own.title : '', description]
        .filter(Boolean)
        .join('\n'),
      body: description,
    });
    for (const child of node.children) visit(child, place);
  };

  const visit = (node: TreeNode, parent: Place | undefined) =>
    node.kind === 'folder' ? addFolder(node, parent) : addDeck(node.deck, parent, false);

  for (const root of tree.roots) visit(root, undefined);
  // Archived decks stay searchable, marked as such; the tree leaves them out like every page does.
  for (const deck of decks) {
    if (deck.archivedAt === undefined) continue;
    addDeck(deck, deck.folderId ? places.get(folderKey(deck.folderId)) : undefined, true);
  }

  for (const card of cards) {
    const place = deckKey(card.deckId);
    // A card whose deck is gone cannot be opened from anywhere.
    if (places.has(place)) docs.push(cardDoc(card, place));
  }

  const mini = createMini();
  await mini.addAllAsync(docs, { chunkSize: 500 });
  return { mini, places };
}

export async function buildSearchIndex(db: AppDb): Promise<SearchIndex> {
  const [folders, decks, cards] = await db.transaction('r', db.folders, db.decks, db.cards, () =>
    Promise.all([db.folders.toArray(), db.decks.toArray(), db.cards.toArray()]),
  );
  return indexRows(folders, decks, cards);
}

interface Store {
  /** The index, or the build in flight. Dropped as soon as a folder, deck or card changes. */
  index?: Promise<SearchIndex>;
  /** Raised when the database reports a change, so screens showing results refresh. */
  version: number;
  listeners: Set<() => void>;
  /** Watches the three tables while a screen is subscribed; `ready` is its first reading. */
  watcher?: { ready: Promise<void>; stop: () => void };
}

const stores = new WeakMap<AppDb, Store>();

function storeFor(db: AppDb): Store {
  const known = stores.get(db);
  if (known) return known;
  const store: Store = { version: 0, listeners: new Set() };
  stores.set(db, store);
  // Same-tab writes drop the index at once, so a search right after a write never sees old data. The
  // callbacks return nothing on purpose: Dexie would read a value as a new key or as extra changes.
  const drop = () => {
    store.index = undefined;
  };
  for (const table of [db.folders, db.decks, db.cards]) {
    table.hook('creating', drop);
    table.hook('updating', drop);
    table.hook('deleting', drop);
  }
  db.on('close', () => {
    store.watcher?.stop();
    drop();
  });
  return store;
}

/**
 * Hooks only see this tab's writes. While a screen is subscribed, a live query on the three tables also reports
 * writes from other tabs, once they are committed. Its first reading marks the moment from which no change can
 * be missed, so a build waits for it.
 */
function watch(db: AppDb, store: Store): NonNullable<Store['watcher']> {
  if (store.watcher) return store.watcher;
  let ready!: () => void;
  const first = new Promise<void>((resolve) => {
    ready = resolve;
  });
  let reading = true;
  const subscription = liveQuery(() =>
    Promise.all([db.folders.count(), db.decks.count(), db.cards.count()]),
  ).subscribe({
    next: () => {
      if (reading) {
        reading = false;
        ready();
        return;
      }
      store.index = undefined;
      store.version += 1;
      for (const listener of store.listeners) listener();
    },
    // A watcher that cannot read must not hold builds back; this tab's writes still arrive through the hooks.
    error: () => ready(),
  });
  const watcher = {
    ready: first,
    stop: () => {
      subscription.unsubscribe();
      // Changes are no longer being watched, so what was built may be out of date by the next visit.
      store.index = undefined;
      store.watcher = undefined;
    },
  };
  store.watcher = watcher;
  return watcher;
}

/** Built on first use and reused until a card, deck or folder changes. */
export function getSearchIndex(db: AppDb): Promise<SearchIndex> {
  // Rows read inside a write transaction can still be rolled back, so such an index is never kept.
  if (Dexie.currentTransaction?.mode === 'readwrite') return buildSearchIndex(db);
  const store = storeFor(db);
  if (!store.index) {
    const build = (store.watcher?.ready ?? Promise.resolve()).then(() => buildSearchIndex(db));
    store.index = build;
    build.catch(() => {
      if (store.index === build) store.index = undefined;
    });
  }
  return store.index;
}

/** For `useSyncExternalStore`: `listener` runs whenever the stored data changed under a held index. */
export function subscribeSearchIndex(db: AppDb, listener: () => void): () => void {
  const store = storeFor(db);
  store.listeners.add(listener);
  watch(db, store);
  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size === 0) store.watcher?.stop();
  };
}

export const searchIndexVersion = (db: AppDb): number => storeFor(db).version;

function run(index: SearchIndex, query: string, within?: string): SearchResult[] {
  const q = query.trim();
  if (!q) return [];
  const { places } = index;
  return index.mini.search(
    q,
    within
      ? // The scope itself is not a result of searching inside it. A deck's cards share its key, so they stay.
        {
          filter: (r) =>
            (r.kind === 'card' || r.place !== within) &&
            !!places.get(r.place)?.within.includes(within),
        }
      : {},
  );
}

function toHit(index: SearchIndex, r: SearchResult): SearchHit {
  const place = index.places.get(r.place);
  const trail = place?.trail ?? [];
  const isCard = r.kind === 'card';
  return {
    id: r.id,
    kind: isCard ? 'card' : 'deck',
    href: isCard ? `${place?.href ?? ''}?card=${r.cardId}` : (place?.href ?? ''),
    ...(r.deckId ? { deckId: r.deckId as string } : {}),
    ...(r.cardId ? { cardId: r.cardId as string } : {}),
    title: r.title,
    snippet: matchSnippet(r.body ?? '', r.terms),
    path: isCard ? trail : trail.slice(0, -1),
    hasImage: r.image === true,
    archived: place?.archived ?? false,
    terms: r.terms,
    score: r.score,
  };
}

/**
 * Decks and cards that match, best first within each kind. `within` is a place key (`folderKey(id)`): only what lies
 * beneath it is searched.
 */
export function searchGrouped(
  index: SearchIndex,
  query: string,
  opts: { within?: string; deckLimit?: number; cardLimit?: number } = {},
): GroupedHits {
  const results = run(index, query, opts.within);
  const decks = results.filter((r) => r.kind === 'deck');
  const cards = results.filter((r) => r.kind === 'card');
  return {
    decks: decks.slice(0, opts.deckLimit ?? DECK_LIMIT).map((r) => toHit(index, r)),
    cards: cards.slice(0, opts.cardLimit ?? CARD_LIMIT).map((r) => toHit(index, r)),
    deckTotal: decks.length,
    cardTotal: cards.length,
  };
}

/** Ids of the cards in one deck that match: all that a deck page needs to filter its own list. */
export function matchingCardIds(index: SearchIndex, query: string, deckId: string): Set<string> {
  const q = query.trim();
  if (!q) return new Set();
  const results = index.mini.search(q, {
    filter: (r) => r.kind === 'card' && r.deckId === deckId,
  });
  return new Set(results.map((r) => r.cardId as string));
}
