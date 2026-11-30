import { writeFileSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { type Page } from '@playwright/test';
import { BUNDLE_VERSION } from '@julia-studyfox/core';
import { FIXTURE_PATH, fixtureBundle, openImportDialog, readCounts } from './support/app.ts';
import { expect, test } from './support/test.ts';

/** Writes a file under the test's output folder and returns its path. */
function writeBundleFile(name: string, content: string): string {
  const path = test.info().outputPath(name);
  writeFileSync(path, content);
  return path;
}

const fixtureText = readFileSync(FIXTURE_PATH, 'utf8');

/** Chooses a file in the Settings import input and returns the dialog that reports the problem. */
async function chooseRejectedFile(page: Page, path: string) {
  await page.goto('/settings');
  await page.getByTestId('import-input').setInputFiles(path);
  const dialog = page.getByRole('dialog', { name: 'Import bundle' });
  await expect(dialog.getByRole('alert')).toContainText(
    'This file cannot be imported. Nothing was changed.',
  );
  return dialog;
}

async function expectNothingStored(page: Page) {
  const counts = await readCounts(page);
  expect(Object.values(counts)).toEqual([0, 0, 0, 0, 0, 0]);
}

test.describe('a file that is not a usable bundle', () => {
  const cases: { name: string; text: () => string; message: RegExp }[] = [
    {
      name: 'truncated JSON',
      text: () => fixtureText.slice(0, Math.floor(fixtureText.length / 2)),
      message: /not valid JSON/,
    },
    { name: 'plain text', text: () => 'these are not cards', message: /not valid JSON/ },
    {
      name: 'JSON of another shape',
      text: () => JSON.stringify({ hello: 'world' }),
      message: /schema/,
    },
    {
      name: 'a bundle from a newer app version',
      text: () => JSON.stringify({ ...fixtureBundle, version: 99 }),
      message: /version/,
    },
    {
      name: 'a card whose deck is missing',
      text: () =>
        JSON.stringify({
          ...fixtureBundle,
          version: BUNDLE_VERSION,
          decks: fixtureBundle.decks.slice(1),
        }),
      message: /missing deck/,
    },
  ];

  for (const { name, text, message } of cases) {
    test(`${name} is rejected with a readable message and writes nothing`, async ({ page }) => {
      const dialog = await chooseRejectedFile(page, writeBundleFile('bad.json', text()));
      await expect(dialog.getByRole('alert')).toContainText(message);
      await expect(dialog.getByTestId('import-counts')).toHaveCount(0);
      await expect(dialog.getByRole('button', { name: 'Import', exact: true })).toBeDisabled();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
      await expectNothingStored(page);
    });
  }

  test('a rejected file can be followed by a good one', async ({ page }) => {
    const dialog = await chooseRejectedFile(page, writeBundleFile('bad.json', '{'));
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();

    const good = await openImportDialog(page);
    await good.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(good).toBeHidden();
    expect((await readCounts(page)).cards).toBe(fixtureBundle.cards.length);
  });
});

test('a version 1 bundle is migrated and imported in full', async ({ page }) => {
  expect(fixtureBundle.version).toBe(BUNDLE_VERSION); // the parsed fixture has been upgraded
  expect(JSON.parse(fixtureText).version).toBe(1); // the file on disk is the old version
  const dialog = await openImportDialog(page);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();
  const counts = await readCounts(page);
  expect(counts.cards).toBe(fixtureBundle.cards.length);
  expect(counts.decks).toBe(fixtureBundle.decks.length);
  expect(counts.folders).toBe(fixtureBundle.folders.length);
  expect(counts.media).toBe(fixtureBundle.media.length);
});

test('merge import never duplicates, even when files overlap', async ({ page }) => {
  const total = fixtureBundle.cards.length;
  const firstDeck = fixtureBundle.decks[0];
  expect(firstDeck).toBeDefined();
  const subset = {
    ...fixtureBundle,
    decks: fixtureBundle.decks.filter((d) => d.id === firstDeck?.id).map((d) => ({ ...d })),
    cards: fixtureBundle.cards.filter((c) => c.deckId === firstDeck?.id),
    media: [],
    schedule: [],
    reviewLogs: [],
  };
  const subsetCards = subset.cards.length;
  expect(subsetCards).toBeGreaterThan(0);
  expect(subsetCards).toBeLessThan(total);
  const subsetPath = writeBundleFile('subset.json', JSON.stringify(subset));
  const cardsRow = (dialog: Awaited<ReturnType<typeof openImportDialog>>) =>
    dialog.getByRole('row', { name: /^Cards/ }).getByRole('cell');

  // the small file first
  let dialog = await openImportDialog(page, subsetPath);
  await expect(cardsRow(dialog)).toHaveText([String(subsetCards), '0', '0']);
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();
  expect((await readCounts(page)).cards).toBe(subsetCards);

  // the full file only adds what is missing
  dialog = await openImportDialog(page);
  await expect(cardsRow(dialog)).toHaveText([
    String(total - subsetCards),
    '0',
    String(subsetCards),
  ]);
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();
  let counts = await readCounts(page);
  expect(counts.cards).toBe(total);
  expect(counts.decks).toBe(fixtureBundle.decks.length);

  // and again: nothing is new
  dialog = await openImportDialog(page);
  await expect(cardsRow(dialog)).toHaveText(['0', '0', String(total)]);
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();
  counts = await readCounts(page);
  expect(counts.cards).toBe(total);
  expect(counts.decks).toBe(fixtureBundle.decks.length);
});
