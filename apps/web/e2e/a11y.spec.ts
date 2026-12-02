import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './support/test.ts';
import { importBundleThroughUi } from './support/app.ts';

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const blocking = results.violations.filter(
    ({ impact }) => impact === 'serious' || impact === 'critical',
  );
  expect(
    blocking.map(({ id, impact, nodes }) => ({
      id,
      impact,
      targets: nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

test('primary routes have no serious or critical accessibility findings', async ({ page }) => {
  for (const path of [
    '/',
    '/about',
    '/decks',
    '/public-decks',
    '/profile',
    '/history',
    '/settings',
  ]) {
    await page.goto(path);
    await expectAccessible(page);
  }
});

test('populated content and dialogs remain accessible and the dialog traps focus', async ({
  page,
}) => {
  await importBundleThroughUi(page);
  for (const path of ['/', '/decks', '/decks/deck-alpha', '/search?q=Alpha', '/settings']) {
    await page.goto(path);
    await expectAccessible(page);
  }

  await page.goto('/decks?add=deck');
  const dialog = page.getByRole('dialog', { name: 'New deck' });
  await expect(dialog).toBeVisible();
  await expectAccessible(page);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
