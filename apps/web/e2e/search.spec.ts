import { writeFileSync } from 'node:fs';
import { type Page } from '@playwright/test';
import { BUNDLE_VERSION } from '@julia-studyfox/core';
import { fixtureBundle, importBundleThroughUi } from './support/app.ts';
import { expect, test } from './support/test.ts';

const deckTitle = (id: string) => fixtureBundle.decks.find((d) => d.id === id)?.title ?? id;
const FOLDER = fixtureBundle.folders[0]?.name ?? '';
const ALPHA = 'deck-alpha';
const BETA = 'deck-beta';
const ZETA = 'deck-zeta';
// "Item 10 is called ==pellucid==": the word appears on no other card.
const PELLUCID = fixtureBundle.cards.find(
  (c) => c.type === 'qa' && c.content.answer?.md.includes('pellucid'),
);

const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Search cards and decks' });
const results = (page: Page) => page.getByTestId('search-result');
/** How a card in a fixture deck says where it is. */
const inDeck = (id: string) => `in ${FOLDER} › ${deckTitle(id)}`;

async function search(page: Page, query: string) {
  await searchBox(page).fill(query);
  await expect(page).toHaveURL(
    new RegExp(`[?&]q=${encodeURIComponent(query).replace(/%20/g, '\\+')}`),
  );
}

test('search finds cards across decks, marks the matched words and opens the card', async ({
  page,
}) => {
  if (!PELLUCID) throw new Error('fixture lost its pellucid card');

  await page.goto('/search');
  await expect(searchBox(page)).toBeFocused();
  await expect(page.getByText('Type to search all cards and decks.')).toBeVisible();

  await importBundleThroughUi(page);
  await page.goto('/search');

  // A word on cards in two decks: every Alpha and Beta card says "... fact N", each located by folder and deck.
  await search(page, 'fact');
  const factCards = fixtureBundle.cards.filter((c) => c.deckId === ALPHA || c.deckId === BETA);
  await expect(results(page).filter({ hasText: inDeck(ALPHA) })).toHaveCount(
    factCards.filter((c) => c.deckId === ALPHA).length,
  );
  await expect(results(page).filter({ hasText: inDeck(BETA) })).toHaveCount(
    factCards.filter((c) => c.deckId === BETA).length,
  );
  const total = await results(page).count();
  await expect(page.getByText(`${total} results`)).toBeVisible();
  // Decks come before cards: the Alpha deck itself leads, with its folder as its location.
  const first = results(page).first();
  await expect(first.getByRole('link')).toHaveAttribute('href', `/decks/${ALPHA}`);
  await expect(first).toContainText(`in ${FOLDER}`);
  await expect(first.locator('mark').first()).toHaveText(/^facts?$/i);

  // A partial word finds the one card and marks the whole stored word in its snippet.
  await search(page, 'pellu');
  await expect(results(page)).toHaveCount(1);
  const hit = results(page).first();
  await expect(hit).toContainText('Card');
  await expect(hit).toContainText(inDeck(ALPHA));
  await expect(hit.locator('mark')).toHaveText(['pellucid']);

  // The query lives in the address, so a reload shows the same results.
  await page.reload();
  await expect(searchBox(page)).toHaveValue('pellu');
  await expect(results(page)).toHaveCount(1);

  await hit.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/decks/${ALPHA}\\?card=${PELLUCID.id}$`));
  const row = page.locator(`[id="card-${PELLUCID.id}"]`);
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(row).toBeInViewport();
  await expect(page.locator('[data-testid="card-row"][aria-current]')).toHaveCount(1);
});

test('search finds decks by title, opens them, and says when nothing matches', async ({ page }) => {
  await importBundleThroughUi(page);
  await page.goto('/search');

  await search(page, 'zeta mixed');
  const deckHit = results(page)
    .filter({ hasText: 'Deck' })
    .filter({ hasText: deckTitle(ZETA) });
  await expect(deckHit).toHaveCount(1);
  // The title is marked, and so is the matched word in the description shown beneath it.
  await expect(deckHit.locator('mark')).toHaveText(['Zeta', 'mixed', 'zeta']);
  await deckHit.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`/decks/${ZETA}$`));
  await expect(page.getByRole('heading', { name: deckTitle(ZETA) })).toBeVisible();

  await page.goto('/search');
  await search(page, 'xyzzyqq');
  await expect(page.getByText('No results for “xyzzyqq”.')).toBeVisible();
  await expect(results(page)).toHaveCount(0);

  await searchBox(page).fill('');
  await expect(page).toHaveURL(/\/search$/);
  await expect(page.getByText('Type to search all cards and decks.')).toBeVisible();
});

/**
 * A Gizmo-shaped tree: a deck with emoji in its name that only holds subdecks, one of which holds an archived
 * deck, and an unfiled deck whose card is Polish.
 */
function treeBundle() {
  const stamp = { createdAt: 1767225600000, updatedAt: 1767225600000 };
  const origin = (gizmoId: string) => ({ source: 'gizmo', gizmoId, scrapedAt: 1767225600000 });
  const card = (id: string, deckId: string, question: string, answer?: string) => ({
    id,
    deckId,
    position: 0,
    starred: false,
    type: 'qa',
    content: { question: { md: question }, ...(answer ? { answer: { md: answer } } : {}) },
    ...stamp,
  });
  return {
    schema: 'daz-gizmo/bundle',
    version: BUNDLE_VERSION,
    exportedAt: 1767225600000,
    source: 'gizmo',
    folders: [
      { id: 'f-chem', name: '🧡A-level Chemistry🧪', position: 0, ...stamp, origin: origin('1') },
      {
        id: 'f-mod',
        parentId: 'f-chem',
        name: 'Module 2',
        position: 0,
        ...stamp,
        origin: origin('2'),
      },
    ],
    decks: [
      {
        id: 'd-rates',
        folderId: 'f-mod',
        title: 'Reaction rates',
        position: 0,
        ...stamp,
        origin: origin('3'),
      },
      {
        id: 'd-old',
        folderId: 'f-mod',
        title: 'Old notes',
        position: 1,
        archivedAt: 1767225600000,
        ...stamp,
        origin: origin('4'),
      },
      { id: 'd-polish', title: 'Polish history', ...stamp },
    ],
    cards: [
      card('c-rates', 'd-rates', 'What speeds up a reaction?', 'A ==catalyst=='),
      card('c-old', 'd-old', 'Legacy catalyst note'),
      card('c-polish', 'd-polish', 'Kto sprawował władzę?', 'Władze były komunistyczne'),
      card('c-polish-2', 'd-polish', 'Katalizator to catalyst'),
    ],
  };
}

test('search finds decks by their place in the tree, whatever the emoji, accents or case', async ({
  page,
}) => {
  const file = test.info().outputPath('tree.json');
  writeFileSync(file, JSON.stringify(treeBundle()));
  await importBundleThroughUi(page, file);
  await page.goto('/search');

  // A deck that only holds subdecks is found by its name, though emoji are glued to the words.
  await search(page, 'a level chemistry');
  await expect(results(page)).toHaveCount(1);
  await expect(results(page).locator('mark')).toHaveText(['A', 'level', 'Chemistry']);

  // A subdeck says which deck it is in, and opens its own page.
  await search(page, 'module 2');
  await expect(results(page)).toHaveCount(1);
  await expect(results(page).first()).toContainText('in 🧡A-level Chemistry🧪');
  await results(page).first().getByRole('link').click();
  await expect(page).toHaveURL(/\/folders\/f-mod$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Module 2');

  // Accents and case are ignored: "WLADZE" finds both "władzę" and "Władze".
  await page.goto('/search');
  await search(page, 'WLADZE');
  await expect(results(page)).toHaveCount(1);
  await expect(results(page).locator('mark')).toHaveText(['władzę', 'Władze']);

  // An archived deck is found and marked, and opens directly.
  await search(page, 'old notes');
  await expect(results(page)).toHaveCount(1);
  await expect(results(page).first()).toContainText('Archived');
  await results(page).first().getByRole('link').click();
  await expect(page).toHaveURL(/\/decks\/d-old$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Old notes' })).toBeVisible();
});

test('a deck searches itself and its subdecks, and a deck page can widen the search', async ({
  page,
}) => {
  const file = test.info().outputPath('tree.json');
  writeFileSync(file, JSON.stringify(treeBundle()));
  await importBundleThroughUi(page, file);

  // "catalyst" is on a card in a subdeck, on one in an archived subdeck, and on one outside the deck.
  await page.goto('/folders/f-chem');
  await page
    .getByRole('searchbox', { name: 'Search in this deck and its subdecks' })
    .fill('catalyst');
  await expect(page).toHaveURL(/\/folders\/f-chem\?q=catalyst$/);
  await expect(page.getByRole('heading', { name: 'Cards (2)' })).toBeVisible();
  await expect(results(page)).toHaveCount(2);
  await expect(page.getByRole('heading', { name: /^Subdecks/ })).toHaveCount(0);

  // Opening a result and coming Back shows the same search, because the address holds it.
  await results(page).filter({ hasText: 'Reaction rates' }).getByRole('link').click();
  await expect(page).toHaveURL(/\/decks\/d-rates\?card=c-rates$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/folders\/f-chem\?q=catalyst$/);
  await expect(results(page)).toHaveCount(2);

  // A deck page filters its own cards and offers the wider searches.
  await page.goto('/decks/d-rates');
  await page.getByRole('searchbox', { name: 'Search in this deck', exact: true }).fill('catalyst');
  await expect(page.getByTestId('card-row')).toHaveCount(1);
  await page.getByRole('link', { name: 'Search all of “Module 2”' }).click();
  await expect(page).toHaveURL(/\/search\?q=catalyst&in=folder%3Af-mod$/);
  await expect(page.getByText('Searching in Module 2')).toBeVisible();
  await expect(results(page)).toHaveCount(2);

  await page.getByRole('link', { name: 'Search everywhere' }).click();
  await expect(page).toHaveURL(/\/search\?q=catalyst$/);
  await expect(results(page)).toHaveCount(3);
});

test('the top bar searches from any page, and "/" and Ctrl+K only move focus to a search box', async ({
  page,
}) => {
  await importBundleThroughUi(page);

  // Home has a box of its own, which "/" reaches.
  await page.goto('/');
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search your decks and cards')).toBeFocused();

  // Elsewhere the top bar's box is reached, and Enter opens the results.
  await page.goto('/decks');
  await page.keyboard.press('/');
  await expect(page.locator('#quick-search')).toBeFocused();
  await page.keyboard.type('pellu');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=pellu$/);
  await expect(results(page)).toHaveCount(1);
  // The search page has its own box, so the top bar's steps aside.
  await expect(page.locator('#quick-search')).toHaveCount(0);

  // Ctrl+K does the same and never leaves the page.
  await page.goto(`/decks/${ALPHA}`);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#quick-search')).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/decks/${ALPHA}$`));

  // While typing in a card, the keys are just keys.
  await page.getByRole('button', { name: 'Add card' }).click();
  const question = page
    .getByRole('dialog', { name: 'Add card' })
    .getByLabel('Question', { exact: true });
  await question.click();
  await page.keyboard.type('a/b');
  await page.keyboard.press('Control+k');
  await expect(question).toHaveValue('a/b');
  await expect(question).toBeFocused();
});

test('results catch up when another tab changes the cards', async ({ page, context }) => {
  await importBundleThroughUi(page);
  await page.goto('/search');
  await search(page, 'zzquokka');
  await expect(page.getByText('No results for “zzquokka”.')).toBeVisible();

  // A second tab of the same browser adds a card through the app.
  const other = await context.newPage();
  await other.goto(`/decks/${ALPHA}`);
  await other.getByRole('button', { name: 'Add card' }).click();
  const dialog = other.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Question', { exact: true }).fill('Which marsupial is the zzquokka?');
  await dialog.getByRole('button', { name: 'Save card' }).click();
  await expect(dialog).toBeHidden();

  // The first tab was never touched, yet its results catch up.
  await expect(results(page)).toHaveCount(1);
  await expect(results(page).locator('mark')).toHaveText(['zzquokka']);
});
