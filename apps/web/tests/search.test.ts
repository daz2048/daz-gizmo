import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import {
  getSearchIndex,
  highlightSegments,
  matchSnippet,
  searchIndex,
} from '../src/features/search/searchIndex.ts';
import { freshDb } from './helpers.ts';

describe('search index', () => {
  it('finds cards and decks, filters by deck, and rebuilds after changes', async () => {
    const db = freshDb();
    const bio = await createDeck(db, { title: 'Biology' });
    const geo = await createDeck(db, { title: 'Geography' });
    await createCard(db, bio.id, {
      type: 'qa',
      content: {
        question: { md: 'What is the powerhouse?' },
        answer: { md: 'The ==mitochondria==' },
      },
    });
    await createCard(db, geo.id, {
      type: 'fill_blanks',
      content: { text: { md: 'The ==Nile== is a river' } },
    });

    const index = await getSearchIndex(db);
    expect(await getSearchIndex(db)).toBe(index);

    const mito = searchIndex(index, 'mitochond');
    expect(mito).toHaveLength(1);
    expect(mito[0]).toMatchObject({ kind: 'card', deckId: bio.id });
    expect(mito[0]?.title).toBe('What is the powerhouse?');

    expect(searchIndex(index, 'geograph')[0]).toMatchObject({ kind: 'deck', deckId: geo.id });
    expect(searchIndex(index, 'the', { deckId: geo.id }).every((h) => h.deckId === geo.id)).toBe(
      true,
    );
    expect(searchIndex(index, '   ')).toEqual([]);
    expect(searchIndex(index, 'nile')[0]?.snippet).toContain('Nile');

    await createCard(db, bio.id, {
      type: 'qa',
      content: { question: { md: 'Ribosome function?' } },
    });
    const rebuilt = await getSearchIndex(db);
    expect(rebuilt).not.toBe(index);
    expect(searchIndex(rebuilt, 'ribosome')).toHaveLength(1);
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
    await createCard(db, deck.id, {
      type: 'qa',
      content: {
        question: { md: 'Which animal?' },
        answer: { md: `${'Long answer text. '.repeat(12)}It is the ==quokka==.` },
      },
    });
    const index = await getSearchIndex(db);
    for (const query of ['quokka', 'quok', 'quoka']) {
      const [hit] = searchIndex(index, query);
      expect(hit?.terms).toContain('quokka');
      expect(hit?.snippet).toContain('quokka');
    }
  });
});
