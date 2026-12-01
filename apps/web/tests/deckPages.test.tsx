import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { archiveDeck, createCard, createDeck, createFolder } from '../src/db/index.ts';
import { DeckList } from '../src/features/decks/DeckList.tsx';
import { DeckPage } from '../src/features/decks/DeckPage.tsx';
import { FolderPage } from '../src/features/decks/FolderPage.tsx';
import { freshDb } from './helpers.ts';
import { renderWithApp } from './render.tsx';

/** jsdom joins a button's text and its screen-reader-only suffix without a space; browsers add one. */
const named = (action: string, title: string) => new RegExp(`^${action}\\s?${title}$`);

describe('<DeckList>', () => {
  it('creates a deck and shows it as a card', async () => {
    const db = freshDb();
    renderWithApp(<DeckList />, { db });
    await screen.findByText('No decks yet.');

    fireEvent.click(screen.getByRole('button', { name: 'New deck' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Spanish' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create deck' }));
    const card = await screen.findByTestId('deck-card');
    expect(within(card).getByRole('link', { name: 'Spanish' }).getAttribute('href')).toMatch(
      /^\/decks\//,
    );
    expect(screen.queryByText('No decks yet.')).toBeNull();
  });

  it('shows only top-level decks, counting what is inside them', async () => {
    const db = freshDb();
    const chemistry = await createFolder(db, { name: 'Chemistry' });
    const module2 = await createFolder(db, { name: 'Module 2', parentId: chemistry.id });
    const topic = await createDeck(db, { title: 'Atoms', folderId: module2.id });
    const intro = await createDeck(db, { title: 'Intro', folderId: chemistry.id });
    const bio = await createDeck(db, { title: 'Bio' });
    for (const [deck, n] of [
      [topic, 2],
      [intro, 1],
      [bio, 3],
    ] as const) {
      for (let i = 0; i < n; i++) {
        await createCard(db, deck.id, {
          type: 'qa',
          content: { question: { md: `${deck.title}${i}` } },
        });
      }
    }
    renderWithApp(
      <DeckList
        retention={
          new Map([
            [topic.id, { reviews: 4, retained: 3, rate: 0.75 }],
            [intro.id, { reviews: 6, retained: 6, rate: 1 }],
          ])
        }
      />,
      { db },
    );

    await waitFor(() => expect(screen.getAllByTestId('deck-card')).toHaveLength(2));
    const [folderCard, deckCard] = screen.getAllByTestId('deck-card') as [HTMLElement, HTMLElement];
    expect(within(folderCard).getByRole('link', { name: 'Chemistry' }).getAttribute('href')).toBe(
      `/folders/${chemistry.id}`,
    );
    await waitFor(() => expect(folderCard.textContent).toMatch(/3 cards.*3 new.*90% retention/));
    expect(within(deckCard).getByRole('link', { name: 'Bio' }).getAttribute('href')).toBe(
      `/decks/${bio.id}`,
    );
    expect(
      within(folderCard)
        .getByRole('link', { name: /Study deck/ })
        .getAttribute('href'),
    ).toBe(`/study/folder/${chemistry.id}`);

    // subfolders and the decks inside them are listed on their parent's page, not here
    for (const hidden of ['Module 2', 'Atoms', 'Intro'])
      expect(screen.queryByText(hidden)).toBeNull();
    expect(screen.queryByTestId('deck-row')).toBeNull();
  });

  it('shows due and new badges per deck', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Bio' });
    for (let i = 0; i < 3; i++) {
      await createCard(db, deck.id, { type: 'qa', content: { question: { md: `Q${i}` } } });
    }
    renderWithApp(<DeckList />, { db });
    const card = await screen.findByTestId('deck-card');
    await waitFor(() => expect(card.textContent).toMatch(/3 cards.*3 new/));
  });

  it('keeps archived decks in a list of their own, to restore or delete', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Spanish' });
    await archiveDeck(db, deck.id);
    renderWithApp(<DeckList />, { db });

    expect(screen.queryByTestId('deck-card')).toBeNull();
    fireEvent.click(await screen.findByLabelText(/Show archived decks \(1\)/));
    const row = await screen.findByTestId('deck-row');
    expect(within(row).getByRole('link', { name: 'Spanish' })).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: /Restore/ }));
    await waitFor(() => expect(screen.queryByLabelText(/Show archived/)).toBeNull());
    expect(
      within(await screen.findByTestId('deck-card')).getByRole('link', { name: 'Spanish' }),
    ).toBeTruthy();
  });

  it('deletes an archived deck once confirmed', async () => {
    const db = freshDb();
    const deck = await createDeck(db, { title: 'Spanish' });
    await archiveDeck(db, deck.id);
    renderWithApp(<DeckList />, { db });

    fireEvent.click(await screen.findByLabelText(/Show archived decks \(1\)/));
    fireEvent.click(
      within(await screen.findByTestId('deck-row')).getByRole('button', { name: /^Delete/ }),
    );
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete deck?' })).getByRole('button', {
        name: 'Delete deck',
      }),
    );
    await waitFor(async () => expect(await db.decks.count()).toBe(0));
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
        <Route path="/decks" element={<p>The decks list</p>} />
        <Route path="/folders/:folderId" element={<p>A folder page</p>} />
      </Routes>,
      { db, route: `/decks/${deck.id}${route}` },
    );
    await screen.findByRole('heading', { name: 'Bio' });
    return { db, deck };
  }

  it('lists these card types with edit actions', async () => {
    await setup();
    const rows = await screen.findAllByTestId('card-row');
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(within(row).getByRole('button', { name: /^Edit/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^View/ })).toBeNull();
    expect(document.querySelectorAll('mark').length).toBe(2);
  });

  it('edits, archives, restores and deletes the deck itself', async () => {
    const { db, deck } = await setup();

    fireEvent.click(screen.getByRole('button', { name: named('Edit', 'Bio') }));
    const edit = await screen.findByRole('dialog', { name: 'Edit deck' });
    fireEvent.change(within(edit).getByLabelText('Title'), { target: { value: 'Biology' } });
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }));
    await screen.findByRole('heading', { name: 'Biology' });

    fireEvent.click(screen.getByRole('button', { name: named('Archive', 'Biology') }));
    await waitFor(async () => expect((await db.decks.get(deck.id))?.archivedAt).toBeDefined());
    fireEvent.click(await screen.findByRole('button', { name: named('Restore', 'Biology') }));
    await waitFor(async () => expect((await db.decks.get(deck.id))?.archivedAt).toBeUndefined());

    fireEvent.click(await screen.findByRole('button', { name: named('Delete', 'Biology') }));
    const confirm = screen.getByRole('dialog', { name: 'Delete deck?' });
    expect(confirm.textContent).toMatch(/3 cards will be deleted/);
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete deck' }));
    await screen.findByText('The decks list');
    expect(await db.decks.count()).toBe(0);
    expect(await db.cards.count()).toBe(0);
  });

  it('goes back to the folder it was in after the deck is deleted', async () => {
    const db = freshDb();
    const folder = await createFolder(db, { name: 'Science' });
    const deck = await createDeck(db, { title: 'Bio', folderId: folder.id });
    renderWithApp(
      <Routes>
        <Route path="/decks/:deckId" element={<DeckPage />} />
        <Route path="/folders/:folderId" element={<p>A folder page</p>} />
      </Routes>,
      { db, route: `/decks/${deck.id}` },
    );
    fireEvent.click(await screen.findByRole('button', { name: named('Delete', 'Bio') }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete deck?' })).getByRole('button', {
        name: 'Delete deck',
      }),
    );
    await screen.findByText('A folder page');
  });

  it('filters by the in-deck search box', async () => {
    await setup();
    await screen.findAllByTestId('card-row');
    fireEvent.change(screen.getByLabelText('Search in this deck'), {
      target: { value: 'nucleus' },
    });
    await waitFor(() => expect(screen.getAllByTestId('card-row')).toHaveLength(1));
    expect(screen.getByTestId('card-row').textContent).toMatch(/nucleus/);
    // An unfiled deck has no wider place of its own, but every deck can be searched.
    expect(screen.getByRole('link', { name: 'Search all decks' }).getAttribute('href')).toBe(
      '/search?q=nucleus',
    );
    expect(screen.queryByRole('link', { name: /^Search all of/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('Search in this deck'), { target: { value: 'zzzz' } });
    await screen.findByText(/No cards match/);
  });

  it('offers to widen a filter to the deck this one is in', async () => {
    const db = freshDb();
    const folder = await createFolder(db, { name: 'Science' });
    const deck = await createDeck(db, { title: 'Bio', folderId: folder.id });
    await createCard(db, deck.id, { type: 'qa', content: { question: { md: 'Powerhouse?' } } });
    renderWithApp(
      <Routes>
        <Route path="/decks/:deckId" element={<DeckPage />} />
      </Routes>,
      { db, route: `/decks/${deck.id}` },
    );
    await screen.findByRole('heading', { name: 'Bio' });
    expect(screen.queryByRole('link', { name: 'Search all decks' })).toBeNull();

    fireEvent.change(screen.getByLabelText('Search in this deck'), {
      target: { value: 'powerhouse' },
    });
    const wider = await screen.findByRole('link', { name: 'Search all of “Science”' });
    expect(wider.getAttribute('href')).toBe(`/search?q=powerhouse&in=folder%3A${folder.id}`);
    expect(screen.getByRole('link', { name: 'Search all decks' }).getAttribute('href')).toBe(
      '/search?q=powerhouse',
    );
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
        <Route path="/decks" element={<p>The decks list</p>} />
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

  it('adds a deck inside the folder and renames the folder', async () => {
    const db = await setup();
    page(db, 'root');
    await screen.findByRole('heading', { name: 'Chemistry', level: 1 });

    fireEvent.click(screen.getByRole('button', { name: named('Add deck', 'Chemistry') }));
    const add = await screen.findByRole('dialog', { name: 'New deck' });
    expect(within(add).getByLabelText('Folder')).toHaveProperty('value', 'root');
    fireEvent.change(within(add).getByLabelText('Title'), { target: { value: 'Module 7' } });
    fireEvent.click(within(add).getByRole('button', { name: 'Create deck' }));
    await waitFor(() =>
      expect(screen.getAllByTestId('subdeck-row').map((row) => row.textContent)).toContain(
        'Module 7',
      ),
    );
    expect((await db.decks.toArray()).find((d) => d.title === 'Module 7')?.folderId).toBe('root');

    fireEvent.click(screen.getByRole('button', { name: named('Rename', 'Chemistry') }));
    const rename = await screen.findByRole('dialog', { name: 'Rename folder' });
    fireEvent.change(within(rename).getByLabelText('Name'), { target: { value: 'Chem' } });
    fireEvent.click(within(rename).getByRole('button', { name: 'Rename' }));
    await screen.findByRole('heading', { name: 'Chem', level: 1 });
  });

  it('deletes a folder, keeps what was inside it, and goes up a level', async () => {
    const db = await setup();
    page(db, 'm2');
    await screen.findByRole('heading', { name: 'Module 2', level: 1 });
    fireEvent.click(screen.getByRole('button', { name: named('Delete', 'Module 2') }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete folder?' })).getByRole('button', {
        name: 'Delete folder',
      }),
    );
    await screen.findByRole('heading', { name: 'Chemistry', level: 1 });
    expect(await db.folders.get('m2')).toBeUndefined();
    expect((await db.decks.get('b'))?.folderId).toBe('root');
  });

  it('goes to My decks after a top-level folder is deleted', async () => {
    page(await setup(), 'root');
    await screen.findByRole('heading', { name: 'Chemistry', level: 1 });
    fireEvent.click(screen.getByRole('button', { name: named('Delete', 'Chemistry') }));
    fireEvent.click(
      within(screen.getByRole('dialog', { name: 'Delete folder?' })).getByRole('button', {
        name: 'Delete folder',
      }),
    );
    await screen.findByText('The decks list');
  });

  it('searches the deck and everything beneath it, and brings the page back when cleared', async () => {
    page(await setup(), 'root');
    await screen.findByRole('heading', { name: 'Subdecks (3)' });
    const box = screen.getByLabelText('Search in this deck and its subdecks');

    fireEvent.change(box, { target: { value: 'topic' } });
    await screen.findByText('Decks (2)');
    expect(screen.queryByRole('heading', { name: /^Subdecks/ })).toBeNull();
    for (const result of screen.getAllByTestId('search-result')) {
      expect(result.textContent).toContain('in Chemistry › Module 2');
    }

    // The deck itself is where the search happens, not something it finds.
    fireEvent.change(box, { target: { value: 'chemistry' } });
    await screen.findByText('No results for “chemistry” in Chemistry.');

    fireEvent.change(box, { target: { value: '' } });
    await screen.findByRole('heading', { name: 'Subdecks (3)' });
  });

  it("searches a deck's own cards too", async () => {
    page(await setup(), 'm2');
    await screen.findByRole('heading', { name: 'Subdecks (2)' });
    fireEvent.change(screen.getByLabelText('Search in this deck and its subdecks'), {
      target: { value: 'own' },
    });
    const result = await screen.findByTestId('search-result');
    expect(within(result).getByRole('link', { name: /Own/ }).getAttribute('href')).toMatch(
      /^\/decks\/m2-own\?card=/,
    );
    expect(screen.queryByRole('heading', { name: /^Subdecks/ })).toBeNull();
  });
});
