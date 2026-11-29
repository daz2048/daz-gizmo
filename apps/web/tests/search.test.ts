import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import { getSearchIndex, searchIndex } from '../src/features/search/searchIndex.ts';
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
