import { type Page } from '@playwright/test';
import { fixtureBundle, importBundleThroughUi } from './support/app.ts';
import { expect, test } from './support/test.ts';

const deckTitle = (id: string) => fixtureBundle.decks.find((d) => d.id === id)?.title ?? id;
const ALPHA = 'deck-alpha';
const BETA = 'deck-beta';
const ZETA = 'deck-zeta';
// "Item 10 is called ==pellucid==": the word appears on no other card.
const PELLUCID = fixtureBundle.cards.find(
  (c) => c.type === 'qa' && c.content.answer?.md.includes('pellucid'),
);

const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Search cards and decks' });
const results = (page: Page) => page.locator('[aria-live="polite"] li');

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

  // A word on cards in two decks: every Alpha and Beta card says "... fact N", each labelled with its deck.
  await search(page, 'fact');
  const factCards = fixtureBundle.cards.filter((c) => c.deckId === ALPHA || c.deckId === BETA);
  await expect(results(page).filter({ hasText: `in ${deckTitle(ALPHA)}` })).toHaveCount(
    factCards.filter((c) => c.deckId === ALPHA).length,
  );
  await expect(results(page).filter({ hasText: `in ${deckTitle(BETA)}` })).toHaveCount(
    factCards.filter((c) => c.deckId === BETA).length,
  );
  const total = await results(page).count();
  await expect(page.getByText(`${total} results`)).toBeVisible();
  await expect(results(page).first().locator('mark').first()).toHaveText(/^facts?$/i);

  // A partial word finds the one card and marks the whole stored word in its snippet.
  await search(page, 'pellu');
  await expect(results(page)).toHaveCount(1);
  const hit = results(page).first();
  await expect(hit).toContainText('Card');
  await expect(hit).toContainText(`in ${deckTitle(ALPHA)}`);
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
  await expect(deckHit.locator('mark')).toHaveText(['Zeta', 'mixed']);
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
