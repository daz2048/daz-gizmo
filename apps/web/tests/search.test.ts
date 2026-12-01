import { describe, expect, it, vi } from 'vitest';
import { AppDb } from '../src/db/dexie.ts';
import { createCard, createDeck, type CardDraft } from '../src/db/index.ts';
import {
  deckKey,
  folderKey,
  getSearchIndex,
  matchingCardIds,
  searchGrouped,
  searchIndexVersion,
  subscribeSearchIndex,
} from '../src/features/search/searchIndex.ts';
import {
  foldTerm,
  highlightSegments,
  matchSnippet,
  termOf,
  tokenize,
} from '../src/features/search/searchText.ts';
import { freshDb } from './helpers.ts';

const T = Date.UTC(2026, 0, 15);
const stamp = { createdAt: T, updatedAt: T };
const gizmo = (gizmoId: string) => ({ source: 'gizmo' as const, gizmoId });
const qa = (question: string, answer?: string): CardDraft => ({
  type: 'qa',
  content: { question: { md: question }, ...(answer ? { answer: { md: answer } } : {}) },
});

/**
 * Science (a Gizmo deck with cards of its own) > Biology (only subdecks) > Cells, with Physics beside Biology,
 * an archived deck under Biology and a card whose deck no longer exists.
 */
async function seedTree(db: AppDb) {
  await db.folders.bulkAdd([
    { id: 'F1', name: 'Science', position: 0, ...stamp, origin: gizmo('1') },
    { id: 'F2', parentId: 'F1', name: 'Biology', position: 0, ...stamp, origin: gizmo('2') },
  ]);
  await db.decks.bulkAdd([
    {
      id: 'O1',
      folderId: 'F1',
      title: 'Science cards',
      description: 'All about matter and energy',
      ...stamp,
      origin: gizmo('1'),
    },
    { id: 'D1', folderId: 'F2', title: 'Cells', position: 0, ...stamp },
    { id: 'D2', folderId: 'F1', title: 'Physics', position: 1, ...stamp },
    { id: 'D4', folderId: 'F2', title: 'Old notes', archivedAt: T, ...stamp },
  ]);
  return {
    powerhouse: await createCard(
      db,
      'D1',
      qa('What is the powerhouse?', 'The ==mitochondria== makes ATP'),
    ),
    energy: await createCard(db, 'O1', qa('Define energy', 'The capacity to do work')),
    legacy: await createCard(db, 'D4', qa('Old mitochondria note')),
    orphan: await createCard(db, 'gone', qa('An orphan card')),
  };
}

describe('search index', () => {
  it('finds a deck that only holds subdecks, merges a deck with its own cards, and says where results live', async () => {
    const db = freshDb();
    const cards = await seedTree(db);
    const index = await getSearchIndex(db);
    const find = (query: string, within?: string) =>
      searchGrouped(index, query, within ? { within } : {});

    // A deck with no cards of its own is found by its name.
    expect(find('biology').decks).toMatchObject([
      { id: 'folder:F2', kind: 'deck', href: '/folders/F2', path: ['Science'], archived: false },
    ]);
    // A deck and its own cards are one result, found by either name and by the description.
    expect(find('science').decks.map((h) => h.id)).toEqual(['folder:F1']);
    expect(find('science cards').decks.map((h) => h.id)).toEqual(['folder:F1']);
    expect(find('matter energy').decks[0]).toMatchObject({
      id: 'folder:F1',
      snippet: 'All about matter and energy',
    });

    // Cards say where they are; the own cards of a deck share its place.
    expect(find('powerhouse').cards).toMatchObject([
      {
        kind: 'card',
        href: `/decks/D1?card=${cards.powerhouse.id}`,
        path: ['Science', 'Biology', 'Cells'],
        title: 'What is the powerhouse?',
        snippet: 'The mitochondria makes ATP',
      },
    ]);
    expect(find('define energy').cards).toMatchObject([
      { href: `/decks/O1?card=${cards.energy.id}`, path: ['Science'] },
    ]);

    // A scope covers everything beneath it (own cards and archived decks too), but not itself.
    expect(
      find('mitochondria', folderKey('F2'))
        .cards.map((h) => h.title)
        .sort(),
    ).toEqual(['Old mitochondria note', 'What is the powerhouse?']);
    expect(find('energy', folderKey('F1')).cards).toHaveLength(1);
    expect(find('energy', folderKey('F2')).cards).toHaveLength(0);
    expect(find('biology', folderKey('F1')).decks).toHaveLength(1);
    expect(find('science', folderKey('F1')).decks).toEqual([]);
    // A deck can be the scope too: its cards are in it, the deck itself is not a result.
    expect(find('powerhouse', deckKey('D1')).cards).toHaveLength(1);
    expect(find('cells', deckKey('D1')).decks).toEqual([]);
    expect(find('energy', deckKey('O1')).cards).toHaveLength(1);
    expect(find('energy', deckKey('D1')).cards).toHaveLength(0);

    // Archived decks are still found, and marked.
    expect(find('old notes').decks).toMatchObject([
      { id: 'deck:D4', href: '/decks/D4', path: ['Science', 'Biology'], archived: true },
    ]);
    expect(find('mitochondria').cards.find((h) => h.cardId === cards.legacy.id)?.archived).toBe(
      true,
    );
    // A card whose deck is gone cannot be opened from anywhere, so it is not a result.
    expect(find('orphan').cardTotal).toBe(0);
  });

  it('limits what it returns but counts everything, and lists the cards of one deck', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Words' });
    const other = await createDeck(db, { title: 'Other' });
    for (const word of ['one', 'two', 'three']) {
      await createCard(db, deck.id, qa(`The common ${word}`));
    }
    await createCard(db, other.id, qa('A common thing'));
    const index = await getSearchIndex(db);

    const some = searchGrouped(index, 'common', { cardLimit: 2 });
    expect(some.cards).toHaveLength(2);
    expect(some.cardTotal).toBe(4);
    expect(matchingCardIds(index, 'common', deck.id).size).toBe(3);
    expect(matchingCardIds(index, '  ', deck.id).size).toBe(0);
  });

  it('matches whatever the case, accents or emoji, and forgives typos in longer words', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: '💙A-level Psychology🧠' });
    await createCard(db, deck.id, qa('Władze były', 'Solidarność walczyła'));
    await createCard(db, deck.id, qa('Which is faster: C++ or x+y?'));
    await createCard(db, deck.id, qa('Parts of a cell', 'The mitochondria'));
    const index = await getSearchIndex(db);
    const total = (query: string) => searchGrouped(index, query);

    expect(total('a-level psychology').deckTotal).toBe(1);
    expect(total('a level psy').deckTotal).toBe(1);
    // Accents and case do not matter, in the text or in the query.
    for (const query of ['wladze', 'WŁADZE', 'byly', 'solidarnosc', 'Solidarność']) {
      expect(total(query).cardTotal, query).toBe(1);
    }
    // "C++" is a word of its own: it does not find every word that starts with "c".
    expect(total('c++').cards).toHaveLength(1);
    // The unfinished last word is a prefix, and so is an earlier word of three letters or more.
    expect(total('psycho').deckTotal).toBe(1);
    expect(total('lev psychology').deckTotal).toBe(1);
    expect(total('le psychology').deckTotal).toBe(0);
    // Typos are forgiven in longer words only.
    expect(total('mitochondira').cardTotal).toBe(1);
    expect(total('cxll').cardTotal).toBe(0);
    expect(total('+').cardTotal).toBe(0);
  });

  it('indexes images by their alt text only, and shows the context of a match the title cuts off', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Pictures' });
    const hash = 'ab12'.repeat(16);
    await createCard(db, deck.id, qa(`Diagram ![a cell](media:${hash})`, 'Label it'));
    await createCard(db, deck.id, qa(`${'filler '.repeat(20)}quokka`, 'An animal'));
    const index = await getSearchIndex(db);

    expect(searchGrouped(index, hash.slice(0, 12)).cardTotal).toBe(0);
    expect(searchGrouped(index, 'media').cardTotal).toBe(0);
    expect(searchGrouped(index, 'a cell').cards[0]).toMatchObject({
      title: 'Diagram a cell',
      hasImage: true,
    });
    const [late] = searchGrouped(index, 'quokka').cards;
    expect(late?.title).toMatch(/^filler .*…$/);
    expect(late?.snippet).toContain('quokka');
    expect(late?.hasImage).toBe(false);
  });
});

describe('search index freshness', () => {
  it('is rebuilt after a write in this tab', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Biology' });
    await createCard(db, deck.id, qa('Powerhouse?', 'The ==mitochondria=='));
    const index = await getSearchIndex(db);
    expect(await getSearchIndex(db)).toBe(index);

    await createCard(db, deck.id, qa('Ribosome function?'));
    const rebuilt = await getSearchIndex(db);
    expect(rebuilt).not.toBe(index);
    expect(searchGrouped(rebuilt, 'ribosome').cardTotal).toBe(1);
  });

  it('sees writes from another tab while a screen is subscribed, and starts afresh once none is', async () => {
    const db = freshDb();
    const tab = new AppDb(db.name);
    try {
      const deck = await createDeck(db, { title: 'Biology' });
      const listener = vi.fn();
      const stop = subscribeSearchIndex(db, listener);
      const index = await getSearchIndex(db);
      expect(searchGrouped(index, 'ribosome').cardTotal).toBe(0);

      await createCard(tab, deck.id, qa('Ribosome function?'));
      await vi.waitFor(() => expect(listener).toHaveBeenCalled());
      expect(searchIndexVersion(db)).toBeGreaterThan(0);
      const fresh = await getSearchIndex(db);
      expect(fresh).not.toBe(index);
      expect(searchGrouped(fresh, 'ribosome').cardTotal).toBe(1);

      // Nobody is watching any more, so what was built could be old by the next visit: it starts again from the data.
      stop();
      await createCard(tab, deck.id, qa('Nucleus function?'));
      expect(searchGrouped(await getSearchIndex(db), 'nucleus').cardTotal).toBe(1);
    } finally {
      tab.close();
    }
  });

  it('does not miss a write that lands while the watcher is starting', async () => {
    const db = freshDb();
    const tab = new AppDb(db.name);
    try {
      await tab.open();
      const deck = await createDeck(db, { title: 'Biology' });
      const stop = subscribeSearchIndex(db, () => undefined);
      void getSearchIndex(db);
      await createCard(tab, deck.id, qa('Ribosome function?'));
      await vi.waitFor(async () => {
        expect(searchGrouped(await getSearchIndex(db), 'ribosome').cardTotal).toBe(1);
      });
      stop();
    } finally {
      tab.close();
    }
  });

  it('lets go of its watcher when the database is deleted', async () => {
    const db = freshDb();
    await createDeck(db, { title: 'Biology' });
    const stop = subscribeSearchIndex(db, () => undefined);
    await getSearchIndex(db);
    await db.delete();
    expect(() => stop()).not.toThrow();
  });
});

describe('search text', () => {
  it('ends words at spaces, punctuation and emoji, but keeps symbols inside a word', () => {
    expect(tokenize('💙A-level Psychology🧠')).toEqual(['A', 'level', 'Psychology']);
    expect(tokenize('🤍❤️A-level Polish 🥟')).toEqual(['A', 'level', 'Polish']);
    expect(tokenize('C++ and x+y, H+\tCa2+')).toEqual(['C++', 'and', 'x+y', 'H+', 'Ca2+']);
    expect(tokenize('👨‍👩‍👧 family')).toEqual(['family']);
    // A flag is two regional indicators; it ends a word like any other emoji.
    expect(tokenize('🇵🇱Polish 🇬🇧 UK🇬🇧 history')).toEqual(['Polish', 'UK', 'history']);
  });

  it('ignores case and Latin accents, and keeps other scripts apart', () => {
    expect(foldTerm('Władze')).toBe('wladze');
    expect(foldTerm('Straße')).toBe('strasse');
    expect(foldTerm('İstanbul')).toBe('istanbul');
    expect(foldTerm('naïve')).toBe('naive');
    // Ukrainian "й" is its own letter, not an accented "и".
    expect(foldTerm('Мій').normalize('NFC')).toBe('мій');
    expect(foldTerm('й')).not.toBe(foldTerm('и'));
    expect(termOf('exam\u00adple')).toBe('example');
    expect(termOf('C++')).toBe('c++');
    // A lone symbol is not a word.
    expect(termOf('+')).toBeNull();
    expect(termOf('→')).toBeNull();
  });

  it('marks a word whatever its accents or case', () => {
    const marked = highlightSegments('Władze były, wladze!', ['wladze'])
      .filter((s) => s.match)
      .map((s) => s.text);
    expect(marked).toEqual(['Władze', 'wladze']);
  });

  it('never cuts an emoji in half when it shortens a snippet', () => {
    const emojis = '😀'.repeat(50);
    for (const length of [60, 61]) {
      const snippet = matchSnippet(`${emojis} needle ${emojis}`, ['needle'], length);
      expect(snippet).toContain('needle');
      expect(snippet).not.toMatch(/\p{Cs}/u);
    }
  });
});

describe('search highlighting', () => {
  it('marks whole indexed words case-insensitively and leaves other words alone', () => {
    expect(highlightSegments('The Nile, the nile-delta and Niles', ['nile'])).toEqual([
      { text: 'The ', match: false },
      { text: 'Nile', match: true },
      { text: ', the ', match: false },
      { text: 'nile', match: true },
      { text: '-delta and Niles', match: false },
    ]);
    expect(highlightSegments('a (x+y) term', ['x+y', 'term']).filter((s) => s.match)).toEqual([
      { text: 'x+y', match: true },
      { text: 'term', match: true },
    ]);
    expect(highlightSegments('plain text', [])).toEqual([{ text: 'plain text', match: false }]);
  });

  it('centres a long text snippet on a late match and keeps short text whole', () => {
    const long = `${'filler word '.repeat(30)}the hidden quokka lives here ${'tail word '.repeat(20)}`;
    const snippet = matchSnippet(long, ['quokka']);
    expect(snippet.length).toBeLessThanOrEqual(140);
    expect(snippet).toMatch(/^….*quokka.*…$/);
    expect(matchSnippet(long, ['filler'])).toMatch(/^filler.*…$/);
    expect(matchSnippet('short  text', ['quokka'])).toBe('short text');
  });

  it('returns the matched terms with each hit, including prefix and fuzzy matches', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Words' });
    await createCard(
      db,
      deck.id,
      qa('Which animal?', `${'Long answer text. '.repeat(12)}It is the ==quokka==.`),
    );
    const index = await getSearchIndex(db);
    for (const query of ['quokka', 'quok', 'quoka']) {
      const [hit] = searchGrouped(index, query).cards;
      expect(hit?.terms).toContain('quokka');
      expect(hit?.snippet).toContain('quokka');
    }
  });
});
