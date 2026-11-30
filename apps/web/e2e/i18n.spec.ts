import { type Page } from '@playwright/test';
import { importBundleThroughUi } from './support/app.ts';
import { expect, test } from './support/test.ts';

const html = (page: Page) => page.locator('html');
const globe = (page: Page) => page.getByTestId('language-menu');

async function choose(page: Page, code: string) {
  await globe(page).click();
  await page.getByTestId(`language-option-${code}`).click();
}

async function switchAndKeep(page: Page, code: string) {
  await choose(page, code);
  await page.getByTestId('language-keep').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(html(page)).toHaveAttribute('lang', code);
}

test('a language is tried first, kept on request and still there after a reload @core', async ({
  page,
}) => {
  await page.goto('/');
  await expect(html(page)).toHaveAttribute('lang', 'en');

  await choose(page, 'pl');
  const dialog = page.getByRole('dialog', { name: 'Keep this language?' });
  await expect(dialog).toBeVisible();
  // The new language is already showing, and the way back is written in English as well.
  await expect(html(page)).toHaveAttribute('lang', 'pl');
  await expect(dialog).toContainText('Go back to English');
  await page.getByTestId('language-keep').click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(html(page)).toHaveAttribute('lang', 'pl');
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
});

test('the globe button and the settings help stay in English in any language @core', async ({
  page,
}) => {
  await page.goto('/');
  await switchAndKeep(page, 'uk');
  await expect(globe(page)).toHaveAccessibleName('Language');
  await expect(globe(page)).toHaveAttribute('lang', 'en');

  await page.goto('/settings');
  await expect(page.getByTestId('language-picker')).toContainText('?lang=en');
  await page.getByTestId('language-picker').getByText('English', { exact: true }).click();
  await expect(html(page)).toHaveAttribute('lang', 'en');
});

test('going back, or doing nothing for 20 seconds, restores the earlier language @core', async ({
  page,
}) => {
  await page.clock.install();
  await page.goto('/');

  await choose(page, 'de');
  await expect(html(page)).toHaveAttribute('lang', 'de');
  await page.getByTestId('language-revert').click();
  await expect(html(page)).toHaveAttribute('lang', 'en');

  await choose(page, 'fr');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.runFor(19_000);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(html(page)).toHaveAttribute('lang', 'en');

  // Nothing was saved, so a reload is still English.
  await page.reload();
  await expect(html(page)).toHaveAttribute('lang', 'en');
});

test('?lang=en recovers from a saved language and cleans the address @core', async ({ page }) => {
  await page.goto('/');
  await switchAndKeep(page, 'es');

  await page.goto('/settings?lang=en&tab=x');
  await expect(html(page)).toHaveAttribute('lang', 'en');
  await expect.poll(() => new URL(page.url()).search).toBe('?tab=x');
  await page.reload();
  await expect(html(page)).toHaveAttribute('lang', 'en');
});

test('plural forms follow the language', async ({ page }) => {
  await importBundleThroughUi(page);
  await page.goto('/');
  await switchAndKeep(page, 'pl');
  await page.goto('/decks');
  // Polish counts: 1 fiszka, 2–4 fiszki, 5+ fiszek.
  await expect(page.getByRole('main')).toContainText(/\d+ fiszk[aią]|\d+ fiszek/);
  await expect(page.getByRole('main')).not.toContainText(/\d+ cards?\b/);
});
