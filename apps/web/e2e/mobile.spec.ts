import { type Page } from '@playwright/test';
import { importOwnCardsThroughUi } from './support/app.ts';
import { expect, test } from './support/test.ts';

// Runs in the `mobile` project: a Pixel 7 (412 px wide, touch, coarse pointer). Every input is a tap.

const MIN_TARGET = 44;

const PAGES = [
  '/',
  '/decks',
  '/decks/deck-alpha',
  '/folders/folder-syn',
  '/profile',
  '/profile/decks',
  '/search',
  '/search?q=fact',
  '/settings',
  '/public-decks',
  '/study/deck-alpha',
  '/coming-soon/profile',
];

/** Visible controls a thumb must hit that are shorter than 44 px, described for the failure message. */
async function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const found: string[] = [];
    const controls = document.querySelectorAll<HTMLElement>(
      'a[href], button, select, summary, input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea',
    );
    for (const el of controls) {
      const box = el.getBoundingClientRect();
      // Skip links and visually hidden inputs take no touch; links inside card text keep the text's own height.
      if (box.width <= 1 || box.height <= 1 || getComputedStyle(el).visibility === 'hidden') {
        continue;
      }
      if (el.closest('.md')) continue;
      if (box.height < min - 0.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30);
        found.push(
          `${el.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`,
        );
      }
    }
    return found;
  }, MIN_TARGET);
}

test.beforeEach(async ({ page }) => {
  // Cards of your own, so the backup reminder shows (imported ones alone do not need one).
  await importOwnCardsThroughUi(page, test.info().outputPath('own-cards.json'));
});

test('every page fits the screen and its controls are big enough to tap @mobile', async ({
  page,
}) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('#main')).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    expect(await smallTargets(page), `${path} has small controls`).toEqual([]);
  }
});

test('study history fits a phone, and a day is chosen with the date picker @mobile', async ({
  page,
}) => {
  await page.goto('/study/deck-alpha');
  const progress = page.getByTestId('study-progress');
  await page.getByRole('button', { name: /^Show answer/ }).tap();
  await page.getByRole('button', { name: /^Again/ }).tap();
  await expect(progress).toContainText('1 of');

  await page.goto('/history');
  const session = page.getByTestId('history-session');
  await expect(session).toHaveCount(1);
  await expect(page.getByTestId('year-calendar').getByRole('button')).toHaveCount(0);
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await page.getByLabel('Choose a day').fill(today);
  await expect(page.getByText('Showing Today')).toBeVisible();
  await expect(session).toHaveCount(1);

  const fits = async (path: string) => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    expect(await smallTargets(page), `${path} has small controls`).toEqual([]);
  };
  await fits('/history');
  await session.getByRole('link').tap();
  await expect(page.getByTestId('session-answer')).toHaveCount(1);
  await fits('/history/session');
  await page.goto('/history/trouble');
  await expect(page.getByText(/Nothing to worry about/)).toBeVisible();
  await fits('/history/trouble');
});

test('forms do not make the phone zoom in, and the card dialog fills the screen @mobile', async ({
  page,
}) => {
  await page.goto('/search');
  const size = await page.getByRole('searchbox').evaluate((el) => getComputedStyle(el).fontSize);
  expect(parseFloat(size)).toBeGreaterThanOrEqual(16);

  await page.goto('/decks/deck-alpha');
  await page.getByRole('button', { name: 'Add card' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add card' });
  await expect(dialog.getByText(/Ctrl\/Cmd\+Enter/)).toBeHidden();
  const viewport = page.viewportSize()!;
  expect((await dialog.boundingBox())!.width).toBeCloseTo(viewport.width, 0);
  // The footer sticks to the bottom of the screen however long the form is.
  const save = (await dialog.getByRole('button', { name: 'Save card' }).boundingBox())!;
  expect(save.y + save.height).toBeLessThanOrEqual(viewport.height);
});

test('the backup reminder can be postponed by touch in another language @mobile', async ({
  page,
}) => {
  await page.getByTestId('language-menu').tap();
  await page.getByTestId('language-option-fr').tap();
  await page.getByTestId('language-keep').tap();
  const banner = page.getByTestId('backup-banner');
  await banner.getByRole('button', { name: 'Me le rappeler dans 3 jours' }).tap();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('count-cards')).toHaveText('30');
  await expect(banner).toBeHidden();
});

test('a study session leaves the screen to the card and is answered by taps @mobile', async ({
  page,
}) => {
  await page.goto('/decks/deck-alpha');
  // Not backed up yet, so the reminder shows everywhere else.
  await expect(page.getByTestId('backup-banner')).toBeVisible();

  await page.getByRole('link', { name: 'Study deck' }).tap();
  const progress = page.getByTestId('study-progress');
  await expect(progress).toBeVisible();
  // Flashcards are the default; this session switches to Mixed to answer typed and multiple-choice questions.
  const style = page.getByRole('button', { name: /Style/ });
  await style.tap();
  await page.getByLabel('Question style').selectOption('mixed');
  await style.tap();
  await expect(page.getByTestId('backup-banner')).toBeHidden();
  await expect(page.getByRole('link', { name: 'Notifications' })).toBeHidden();
  await expect(page.getByText('(Enter)')).toBeHidden();

  const viewportHeight = page.viewportSize()!.height;
  const reachable = async (name: RegExp) => {
    const box = (await page.getByRole('button', { name }).first().boundingBox())!;
    expect(box.y + box.height, `${String(name)} is on screen`).toBeLessThanOrEqual(viewportHeight);
    expect(box.height).toBeGreaterThanOrEqual(MIN_TARGET - 0.5);
  };

  for (let answered = 1; answered <= 4; answered++) {
    const question = page.locator('[data-question-kind]');
    const kind = await question.getAttribute('data-question-kind');
    if (kind === 'multiple_choice') {
      await question.getByRole('listitem').first().getByRole('button').tap();
    } else if (kind === 'typing') {
      await reachable(/^Check/);
      await page.getByRole('button', { name: 'I don’t know' }).tap();
    } else {
      throw new Error(`unexpected ${kind} question in deck-alpha`);
    }
    await reachable(/^Continue/);
    await page.getByRole('button', { name: /^Continue/ }).tap();
    await expect(progress).toContainText(`${answered} of`);
  }
});

test('the app can be installed: manifest, icons and theme colour @mobile', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /viewport-fit=cover/,
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#ffffff');

  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifestUrl = new URL(href!, page.url()).href;
  const response = await page.request.get(manifestUrl);
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as {
    name: string;
    display: string;
    start_url: string;
    icons: { src: string; sizes: string; purpose?: string }[];
  };
  expect(manifest.name).toBe('Julia Studyfox');
  expect(manifest.display).toBe('standalone');
  expect(new URL(manifest.start_url, manifestUrl).pathname).toBe('/');
  expect(manifest.icons.map((i) => i.sizes)).toEqual(
    expect.arrayContaining(['192x192', '512x512']),
  );
  expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of manifest.icons) {
    expect((await page.request.get(new URL(icon.src, manifestUrl).href)).ok(), icon.src).toBe(true);
  }
  const touchIcon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  expect((await page.request.get(new URL(touchIcon!, page.url()).href)).ok()).toBe(true);
});
