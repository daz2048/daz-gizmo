import { writeFileSync } from 'node:fs';
import { type Page } from '@playwright/test';
import { BUNDLE_VERSION } from '@julia-studyfox/core';
import { importBundleThroughUi } from './support/app.ts';
import { expect, test } from './support/test.ts';

/**
 * A synthetic Gizmo-shaped tree whose order is neither alphabetical nor by id, with an empty subdeck and
 * a folder that also has its own cards, like Gizmo's "Module 2" with "Cards (1)".
 */
function treeBundle() {
  const stamp = { createdAt: 1767225600000, updatedAt: 1767225600000 };
  const origin = (gizmoId: string) => ({ source: 'gizmo', gizmoId, scrapedAt: 1767225600000 });
  const card = (id: string, deckId: string, position: number) => ({
    id,
    deckId,
    position,
    starred: false,
    type: 'qa',
    content: { question: { md: `Question ${id}` }, answer: { md: `Answer ${id}` } },
    ...stamp,
  });
  return {
    schema: 'daz-gizmo/bundle',
    version: BUNDLE_VERSION,
    exportedAt: 1767225600000,
    source: 'gizmo',
    folders: [
      { id: 'f-root', name: 'Root deck', position: 0, ...stamp, origin: origin('1') },
      {
        id: 'f-mike',
        parentId: 'f-root',
        name: 'Mike module',
        position: 1,
        ...stamp,
        origin: origin('3'),
      },
    ],
    decks: [
      {
        id: 'd-zulu',
        folderId: 'f-root',
        title: 'Zulu module',
        position: 0,
        ...stamp,
        origin: origin('2'),
      },
      { id: 'd-mike', folderId: 'f-mike', title: 'Mike module', ...stamp, origin: origin('3') },
      {
        id: 'd-yankee',
        folderId: 'f-mike',
        title: 'Yankee topic',
        position: 0,
        ...stamp,
        origin: origin('5'),
      },
      {
        id: 'd-bravo',
        folderId: 'f-mike',
        title: 'Bravo topic',
        position: 1,
        ...stamp,
        origin: origin('6'),
      },
      {
        id: 'd-alpha',
        folderId: 'f-root',
        title: 'Alpha module',
        position: 2,
        ...stamp,
        origin: origin('4'),
      },
    ],
    cards: [
      card('c1', 'd-mike', 0),
      card('c2', 'd-yankee', 0),
      card('c3', 'd-bravo', 0),
      card('c4', 'd-alpha', 0),
      card('c5', 'd-alpha', 1),
    ],
  };
}

const subdecks = (page: Page) => page.getByTestId('subdeck-row');

test.beforeEach(async ({ page }) => {
  const file = test.info().outputPath('tree.json');
  writeFileSync(file, JSON.stringify(treeBundle()));
  await importBundleThroughUi(page, file);
});

test('subdecks keep Gizmo order, and Study deck is at every level and off when empty', async ({
  page,
}) => {
  await page.goto('/decks');
  await page.getByRole('link', { name: 'Root deck', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Root deck');
  await expect(subdecks(page)).toHaveText([
    /^Zulu module$/,
    /^Mike module3 cards$/,
    /^Alpha module2 cards$/,
  ]);
  await expect(page.getByRole('link', { name: 'Study deck' })).toBeVisible();

  // An empty subdeck still shows, and its Study deck button is there but disabled.
  await subdecks(page).filter({ hasText: 'Zulu module' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zulu module');
  await expect(page.getByRole('button', { name: 'Study deck' })).toBeDisabled();
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Root deck' })
    .click();

  // A deck with subdecks and its own cards: subdecks first, then its own cards.
  await subdecks(page).filter({ hasText: 'Mike module' }).click();
  await expect(subdecks(page)).toHaveText([/^Yankee topic1 card$/, /^Bravo topic1 card$/]);
  await expect(page.getByRole('heading', { name: 'Cards (1)' })).toBeVisible();

  // Studying it covers its own cards and every subdeck, as flashcards by default.
  await page.getByRole('link', { name: 'Study deck' }).click();
  await expect(page).toHaveURL(/\/study\/folder\/f-mike$/);
  await expect(page.getByRole('heading', { name: 'Mike module' })).toBeVisible();
  await expect(page.getByTestId('study-progress')).toContainText('0 of 3');
  await expect(page.locator('[data-question-kind]')).toHaveAttribute(
    'data-question-kind',
    'flashcard',
  );
});

test('My decks lists only top-level decks; the rest is on their own pages, where it is managed', async ({
  page,
}) => {
  await page.goto('/decks');
  const cards = page.getByTestId('deck-card');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Root deck');
  await expect(cards).toContainText('5 cards');
  const main = page.getByRole('main');
  for (const nested of [
    'Zulu module',
    'Mike module',
    'Yankee topic',
    'Bravo topic',
    'Alpha module',
  ]) {
    await expect(main.getByText(nested)).toHaveCount(0);
  }

  // the whole card opens the deck, not only its title
  await cards.click({ position: { x: 24, y: 12 } });
  await expect(page).toHaveURL(/\/folders\/f-root$/);

  // a subdeck leaves the tree when archived, and comes back from the archived list on My decks
  await subdecks(page).filter({ hasText: 'Alpha module' }).click();
  await page.getByRole('button', { name: /^Archive Alpha module$/ }).click();
  await expect(page.getByRole('button', { name: /^Restore Alpha module$/ })).toBeVisible();
  await page.goto('/decks');
  await page.getByLabel(/Show archived decks \(1\)/).check();
  await expect(cards).toContainText('3 cards');
  await page
    .getByTestId('deck-row')
    .getByRole('button', { name: /^Restore Alpha module$/ })
    .click();
  await expect(page.getByTestId('deck-row')).toHaveCount(0);
  await expect(cards).toContainText('5 cards');
});

test('the profile shows your stats and your top-level decks', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Profile' })
    .click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByTestId('profile-cards')).toHaveText('5');
  await expect(page.getByTestId('profile-studied')).toHaveText('0');

  await page
    .getByRole('navigation', { name: 'Profile' })
    .getByRole('link', { name: 'Decks' })
    .click();
  await expect(page).toHaveURL(/\/profile\/decks$/);
  const deck = page.getByTestId('profile-deck');
  await expect(deck).toHaveCount(1);
  await expect(deck).toContainText('Root deck');
  await expect(deck).toContainText('5 cards · 0% studied');
  await deck.getByRole('link', { name: 'Root deck', exact: true }).click();
  await expect(page).toHaveURL(/\/folders\/f-root$/);
});
