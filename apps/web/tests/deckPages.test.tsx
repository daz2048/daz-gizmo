import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import { DeckList } from '../src/features/decks/DeckList.tsx';
import { DeckPage } from '../src/features/decks/DeckPage.tsx';
import { FolderPage } from '../src/features/decks/FolderPage.tsx';
import { freshDb } from './helpers.ts';
import { renderWithApp } from './render.tsx';

describe('<DeckList>', () => {
  it('creates, archives, restores and deletes (with confirmation) a deck', async () => {
    const db = freshDb();
    renderWithApp(<DeckList />, { db });
    await screen.findByText('No decks yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New deck' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Spanish' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create deck' }));
    const row = await screen.findByTestId('deck-row');
    expect(within(row).getByRole('link', { name: 'Spanish' })).toBeTruthy();

    fireEvent.click(within(row).getByRole('button', { name: /Archive/ }));
    await waitFor(() => expect(screen.queryByTestId('deck-row')).toBeNull());
    fireEvent.click(await screen.findByLabelText(/Show archived decks \(1\)/));
    fireEvent.click(await screen.findByRole('button', { name: /Restore/ }));
    await waitFor(() => expect(screen.queryByLabelText(/Show archived/)).toBeNull());
    expect(screen.getByRole('link', { name: 'Spanish' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Delete/ }));
    const dialog = screen.getByRole('dialog', { name: 'Delete deck?' });
    expect(dialog.textContent).toMatch(/will be deleted.*review history stays/);
    expect(await db.decks.count()).toBe(1);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete deck' }));
    await waitFor(async () => expect(await db.decks.count()).toBe(0));
  });

  it('shows due and new badges per deck', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Bio' });
    for (let i = 0; i < 3; i++) {
      await createCard(db, deck.id, { type: 'qa', content: { question: { md: `Q${i}` } } });
    }
    renderWithApp(<DeckList />, { db });
    const row = await screen.findByTestId('deck-row');
    await waitFor(() => expect(row.textContent).toMatch(/3 cards.*3 new/));
  });
});

describe('<DeckPage>', () => {
  async function setup(route = '') {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Bio' });
    await createCard(db, deck.id, {
      type: 'qa',
      content: { question: { md: 'Powerhouse?' }, answer: { md: 'The ==mitochondria==' } },
    });
    await createCard(db, deck.id, {
      type: 'fill_blanks',
      content: { text: { md: 'The ==nucleus== holds DNA' } },
    });
    await createCard(db, deck.id, {
      type: 'true_false',
      content: { statement: { md: 'Cells are tiny' }, answer: true },
    });
    renderWithApp(
      <Routes>
        <Route path="/decks/:deckId" element={<DeckPage />} />
      </Routes>,
      { db, route: `/decks/${deck.id}${route}` },
    );
    await screen.findByRole('heading', { name: 'Bio' });
    return { db, deck };
  }

  it('lists these card types with edit actions', async () => {
    await setup();
    expect(await screen.findAllByTestId('card-row')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /^Edit/ })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /^View/ })).toBeNull();
    expect(document.querySelectorAll('mark').length).toBe(2);
  });

  it('filters by the in-deck search box', async () => {
    await setup();
    await screen.findAllByTestId('card-row');
    fireEvent.change(screen.getByLabelText('Search in this deck'), {
      target: { value: 'nucleus' },
    });
    await waitFor(() => expect(screen.getAllByTestId('card-row')).toHaveLength(1));
    expect(screen.getByTestId('card-row').textContent).toMatch(/nucleus/);
    fireEvent.change(screen.getByLabelText('Search in this deck'), { target: { value: 'zzzz' } });
    await screen.findByText(/No cards match/);
  });

  it('stars, moves and deletes cards', async () => {
    const { db, deck } = await setup();
    const other = await createDeck(db, { title: 'Chem' });
    const rows = await screen.findAllByTestId('card-row');

    fireEvent.click(within(rows[0] as HTMLElement).getByRole('button', { name: /Star card/ }));
    await waitFor(async () =>
      expect(
        (await db.cards.where('deckId').equals(deck.id).toArray()).some((c) => c.starred),
      ).toBe(true),
    );
    fireEvent.click(within(rows[1] as HTMLElement).getByRole('button', { name: /^Move/ }));
    const moveDialog = await screen.findByRole('dialog', { name: 'Move card' });
    fireEvent.click(within(moveDialog).getByRole('button', { name: 'Move' }));
    await waitFor(async () =>
      expect(await db.cards.where('deckId').equals(other.id).count()).toBe(1),
    );

    fireEvent.click(
      within(screen.getAllByTestId('card-row')[0] as HTMLElement).getByRole('button', {
        name: /^Delete/,
      }),
    );
    fireEvent.click(
      within(await screen.findByRole('dialog', { name: 'Delete card?' })).getByRole('button', {
        name: 'Delete card',
      }),
    );
    await waitFor(async () => expect(await db.cards.count()).toBe(2));
  });

  it('opens the editor for a card and saves a change', async () => {
    const { db, deck } = await setup();
    const row = (await screen.findAllByTestId('card-row'))[0] as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: /^Edit/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Question'), {
      target: { value: 'Which organelle makes ATP?' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(async () => {
      const cards = await db.cards.where('deckId').equals(deck.id).toArray();
      expect(
        cards.some(
          (c) => c.type === 'qa' && c.content.question.md === 'Which organelle makes ATP?',
        ),
      ).toBe(true);
    });
  });
});

describe('<FolderPage>', () => {
  const NOW_TS = Date.UTC(2026, 0, 1);
  const stamp = { createdAt: NOW_TS, updatedAt: NOW_TS };
  const gizmo = (gizmoId: string) => ({ source: 'gizmo' as const, gizmoId });

  async function setup() {
    const db = freshDb();
    await db.folders.bulkAdd([
      { id: 'root', name: 'Chemistry', position: 0, ...stamp, origin: gizmo('1') },
      { id: 'm2', parentId: 'root', name: 'Module 2', position: 1, ...stamp, origin: gizmo('2') },
      { id: 'empty', parentId: 'root', name: 'Module 9', position: 2, ...stamp },
    ]);
    await db.decks.bulkAdd([
      { id: 'm1', folderId: 'root', title: 'Module 1', position: 0, ...stamp, origin: gizmo('3') },
      { id: 'm2-own', folderId: 'm2', title: 'Module 2', ...stamp, origin: gizmo('2') },
      { id: 'b', folderId: 'm2', title: 'B topic', position: 0, ...stamp },
      { id: 'a', folderId: 'm2', title: 'A topic', position: 1, ...stamp },
    ]);
    await createCard(db, 'm2-own', { type: 'qa', content: { question: { md: 'Own' } } });
    await createCard(db, 'b', { type: 'qa', content: { question: { md: 'B1' } } });
    await createCard(db, 'a', { type: 'qa', content: { question: { md: 'A1' } } });
    return db;
  }

  const page = (db: ReturnType<typeof freshDb>, id: string) =>
    renderWithApp(
      <Routes>
        <Route path="/folders/:folderId" element={<FolderPage />} />
      </Routes>,
      { db, route: `/folders/${id}` },
    );

  it("lists subdecks in Gizmo's order with their total cards, and studies the whole subtree", async () => {
    page(await setup(), 'root');
    await screen.findByRole('heading', { name: 'Chemistry', level: 1 });
    await waitFor(() =>
      expect(screen.getAllByTestId('subdeck-row').map((row) => row.textContent)).toEqual([
        'Module 1',
        'Module 23 cards',
        'Module 9',
      ]),
    );
    expect(screen.getByRole('link', { name: 'Study deck' }).getAttribute('href')).toBe(
      '/study/folder/root',
    );
  });

  it("shows a deck's own cards after its subdecks", async () => {
    page(await setup(), 'm2');
    await screen.findByRole('heading', { name: 'Subdecks (2)' });
    await waitFor(() =>
      expect(screen.getAllByTestId('subdeck-row').map((row) => row.textContent)).toEqual([
        'B topic1 card',
        'A topic1 card',
      ]),
    );
    expect(screen.getByRole('heading', { name: 'Cards (1)' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' }).textContent).toContain(
      'Chemistry',
    );
  });

  it('keeps Study deck in place but disabled when there is nothing to study', async () => {
    page(await setup(), 'empty');
    await screen.findByText('This deck is empty.');
    expect(screen.getByRole('button', { name: 'Study deck' })).toHaveProperty('disabled', true);
  });
});
