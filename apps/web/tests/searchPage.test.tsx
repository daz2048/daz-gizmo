import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { AppDb } from '../src/db/dexie.ts';
import { createCard } from '../src/db/index.ts';
import { SearchPage } from '../src/features/search/SearchPage.tsx';
import { freshDb } from './helpers.ts';
import { renderWithApp } from './render.tsx';

const T = Date.UTC(2026, 0, 15);
const stamp = { createdAt: T, updatedAt: T };

/** Science > Cells and an archived Old cells, plus an unfiled Cell biology; a card in each of the first two. */
async function seed(db: AppDb) {
  await db.folders.bulkAdd([
    {
      id: 'F1',
      name: 'Science',
      position: 0,
      ...stamp,
      origin: { source: 'gizmo', gizmoId: '1' },
    },
  ]);
  await db.decks.bulkAdd([
    { id: 'D1', folderId: 'F1', title: 'Cells', ...stamp },
    { id: 'D2', folderId: 'F1', title: 'Old cells', archivedAt: T, ...stamp },
    { id: 'D3', title: 'Cell biology', ...stamp },
  ]);
  await createCard(db, 'D1', {
    type: 'qa',
    content: {
      question: { md: 'What is the powerhouse of the cell?' },
      answer: { md: 'The ==mitochondria==' },
    },
  });
  await createCard(db, 'D2', { type: 'qa', content: { question: { md: 'Old cell notes' } } });
}

function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

function renderSearch(db: AppDb, route: string) {
  return renderWithApp(
    <>
      <Where />
      <Link to="/search?q=biology">elsewhere</Link>
      <Routes>
        <Route path="/search" element={<SearchPage />} />
      </Routes>
    </>,
    { db, route },
  );
}

const box = () =>
  screen.getByRole('searchbox', { name: 'Search cards and decks' }) as HTMLInputElement;

describe('<SearchPage>', () => {
  it('lists decks before cards, says where each lives, and marks the matched words', async () => {
    const db = freshDb();
    await seed(db);
    renderSearch(db, '/search?q=cell');

    await screen.findByText('Decks (3)');
    expect(screen.getByText('Cards (2)')).toBeTruthy();
    expect(screen.getByText('5 results')).toBeTruthy();
    const items = screen.getAllByTestId('search-result');
    const kinds = items.map((li) => (within(li).queryByText('Deck') ? 'deck' : 'card'));
    expect(kinds).toEqual(['deck', 'deck', 'deck', 'card', 'card']);

    expect(screen.getByText('in Science › Cells')).toBeTruthy();
    // An unfiled deck has no location to show; a deck in a folder shows the folder.
    const unfiled = items.find((li) => li.textContent?.includes('Cell biology'));
    expect(unfiled?.textContent).not.toMatch(/\bin\b/);
    expect([...(unfiled?.querySelectorAll('mark') ?? [])].map((m) => m.textContent)).toEqual([
      'Cell',
    ]);
    // Archived decks are found too, and so are the cards in them, each marked.
    expect(screen.getAllByText('Archived')).toHaveLength(2);
  });

  it('can be narrowed to one deck and what is beneath it, and offers to search everywhere', async () => {
    const db = freshDb();
    await seed(db);
    renderSearch(db, '/search?q=cell&in=folder:F1');

    await screen.findByText(/Searching in Science/);
    await screen.findByText('Decks (2)');
    expect(document.body.textContent).not.toContain('Cell biology');

    fireEvent.click(screen.getByRole('link', { name: 'Search everywhere' }));
    await screen.findByText('Decks (3)');
    expect(screen.getByTestId('where').textContent).toBe('/search?q=cell');
    expect(screen.queryByText(/Searching in/)).toBeNull();
  });

  it('ignores a scope that does not exist', async () => {
    const db = freshDb();
    await seed(db);
    renderSearch(db, '/search?q=cell&in=folder:gone');
    await screen.findByText('Decks (3)');
    expect(screen.queryByText(/Searching in/)).toBeNull();
  });

  it('keeps the box and the address in step, in both directions', async () => {
    const db = freshDb();
    await seed(db);
    renderSearch(db, '/search');
    expect(screen.getByText('Type to search all cards and decks.')).toBeTruthy();

    fireEvent.change(box(), { target: { value: 'cells' } });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/search?q=cells'));

    // A link, or Back, that changes the address changes the box.
    fireEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
    await waitFor(() => expect(box().value).toBe('biology'));

    fireEvent.change(box(), { target: { value: '' } });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/search'));
    expect(screen.getByText('Type to search all cards and decks.')).toBeTruthy();
  });

  it('does not write the old words back when the address is changed from outside', async () => {
    const db = freshDb();
    await seed(db);
    const addresses: string[] = [];
    function Track() {
      const { search } = useLocation();
      useEffect(() => {
        addresses.push(search);
      }, [search]);
      return null;
    }
    renderWithApp(
      <>
        <Track />
        <Link to="/search?q=biology">elsewhere</Link>
        <Routes>
          <Route path="/search" element={<SearchPage />} />
        </Routes>
      </>,
      { db, route: '/search?q=cells' },
    );
    await waitFor(() => expect(box().value).toBe('cells'));

    fireEvent.click(screen.getByRole('link', { name: 'elsewhere' }));
    await waitFor(() => expect(box().value).toBe('biology'));
    // Past the typing pause, when the box's words reach the address: it must never have shown the old ones again.
    await new Promise((resolve) => setTimeout(resolve, 450));
    expect(addresses).toEqual(['?q=cells', '?q=biology']);
  });

  it('shows the first results, more on request, and says when nothing matches', async () => {
    const db = freshDb();
    await db.decks.bulkAdd(
      Array.from({ length: 23 }, (_, i) => ({ id: `T${i}`, title: `Topic ${i + 1}`, ...stamp })),
    );
    renderSearch(db, '/search?q=topic');

    await screen.findByText('Decks (23)');
    expect(screen.getAllByTestId('search-result')).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: 'Show more (3 remaining)' }));
    expect(screen.getAllByTestId('search-result')).toHaveLength(23);
    expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();

    fireEvent.change(box(), { target: { value: 'zzzz' } });
    await screen.findByText('No results for “zzzz”.');
  });
});
