import { readFileSync, writeFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import initSqlJs from 'sql.js';
import type { Locator, Page } from '@playwright/test';
import { buildLegacyApkg, MODEL } from '../tests/ankiFixture.ts';
import { COUNT_KEYS, readCounts } from './support/app.ts';
import { expect, test } from './support/test.ts';

/** 1x1 PNG, so the package carries a real image. */
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
    'base64',
  ),
);

function writeTemp(name: string, content: string | Uint8Array): string {
  const path = test.info().outputPath(name);
  writeFileSync(path, content);
  return path;
}

async function openImport(page: Page, file: string, title: string) {
  await page.goto('/settings');
  await page.getByTestId('import-input').setInputFiles(file);
  const dialog = page.getByRole('dialog', { name: title });
  await expect(dialog.getByTestId('import-counts')).toBeVisible();
  return dialog;
}

const cardsRow = (dialog: Locator) => dialog.getByRole('row', { name: /^Cards/ }).getByRole('cell');

const confirm = async (dialog: Locator) => {
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();
};

test('a CSV file imports as cards, shows a preview, and importing it again changes nothing', async ({
  page,
}) => {
  const csv = writeTemp(
    'spanish.csv',
    'front,back,deck\n"dog","perro","Spanish::Animals"\n"cat","gato","Spanish::Animals"\n"house; home","casa","Spanish"\n',
  );
  const dialog = await openImport(page, csv, 'Import cards from text');
  await expect(dialog.getByTestId('text-import-preview')).toContainText('perro');
  await expect(cardsRow(dialog)).toHaveText(['3', '0', '0']);
  await confirm(dialog);

  const counts = await readCounts(page);
  expect(counts.cards).toBe(3);
  expect(counts.folders).toBe(1);
  expect(counts.decks).toBe(2);
  expect(counts.schedule).toBe(0);

  const again = await openImport(page, csv, 'Import cards from text');
  await expect(cardsRow(again)).toHaveText(['0', '0', '3']);
  await again.getByRole('button', { name: 'Cancel' }).click();

  await page.goto('/decks');
  await page
    .getByRole('link', { name: /Spanish/ })
    .first()
    .click();
  await page
    .getByRole('link', { name: /Animals/ })
    .first()
    .click();
  await expect(page.getByText('perro')).toBeVisible();
});

test('a text file with another separator can be corrected in the dialog', async ({ page }) => {
  const file = writeTemp('terms.txt', 'dog - perro\ncat - gato\n');
  const dialog = await openImport(page, file, 'Import cards from text');
  // Detected as one column: the questions are whole lines until the separator is chosen.
  await dialog.getByLabel('Separator between columns').selectOption('custom');
  await dialog.getByLabel('Separator text').fill(' - ');
  await expect(dialog.getByTestId('text-import-preview')).toContainText('perro');
  await confirm(dialog);
  expect((await readCounts(page)).cards).toBe(2);
});

test('an Anki text export keeps its decks, tags and cloze cards', async ({ page }) => {
  const file = writeTemp(
    'anki.txt',
    [
      '#separator:tab',
      '#html:true',
      '#guid column:1',
      '#notetype column:2',
      '#deck column:3',
      '#tags column:6',
      'g1\tBasic\tLangs::French\tBonjour <b>monde</b>\tHello world\tmarked',
      'g2\tCloze\tLangs::French\t{{c1::Paris}} is in {{c2::France::country}}\t\t',
    ].join('\n'),
  );
  const dialog = await openImport(page, file, 'Import cards from text');
  await expect(dialog.getByTestId('import-notes')).toContainText('1 cloze hints were dropped');
  await confirm(dialog);
  const counts = await readCounts(page);
  expect(counts.cards).toBe(2);
  expect(counts.folders).toBe(1);
  expect(counts.decks).toBe(1);
});

test('pasted lines from Home become a deck', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Paste' }).click();
  const paste = page.getByRole('dialog', { name: 'Paste cards' });
  await paste.getByLabel('Cards, one per line').fill('one\tuno\ntwo\tdos\nthree\ttres');
  await paste.getByRole('button', { name: 'Continue' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import cards from text' });
  await expect(cardsRow(dialog)).toHaveText(['3', '0', '0']);
  await confirm(dialog);
  expect((await readCounts(page)).cards).toBe(3);
});

test('an Anki package imports notes and images; the modern format is explained', async ({
  page,
}) => {
  const SQL = await initSqlJs();
  const apkg = writeTemp(
    'french.apkg',
    buildLegacyApkg(
      SQL,
      [
        {
          guid: 'a',
          model: MODEL.basic,
          fields: ['What is this?<br><img src="pixel.png">', 'A pixel'],
          deck: 'Languages::French',
        },
        { guid: 'b', model: MODEL.cloze, fields: ['{{c1::Paris}} is a city', ''], deck: 'Science' },
        { guid: 'c', model: MODEL.custom, fields: ['x', 'y', 'z'] },
      ],
      { 'pixel.png': PNG },
    ),
  );
  const dialog = await openImport(page, apkg, 'Import Anki package');
  await expect(dialog.getByTestId('import-notes')).toContainText('1 notes of type “Vocabulary”');
  await expect(cardsRow(dialog)).toHaveText(['2', '0', '0']);
  await confirm(dialog);
  const counts = await readCounts(page);
  expect(counts).toMatchObject({ cards: 2, media: 1, schedule: 0, folders: 1 });

  const modern = writeTemp(
    'modern.apkg',
    zipSync({ 'collection.anki21b': Uint8Array.from([1, 2, 3]), meta: Uint8Array.from([8, 3]) }),
  );
  await page.goto('/settings');
  await page.getByTestId('import-input').setInputFiles(modern);
  await expect(
    page.getByRole('dialog', { name: 'Import Anki package' }).getByRole('alert'),
  ).toContainText(/Support older Anki versions/);
});

test('exports an Anki package, Anki text and CSV that this app can read back', async ({ page }) => {
  const csv = writeTemp(
    'cards.csv',
    'front,back,deck\n"2+2","4","Maths"\n"Capital of France","Paris","Geography"\n',
  );
  const dialog = await openImport(page, csv, 'Import cards from text');
  await confirm(dialog);

  for (const [label, ext] of [
    ['Anki deck package (.apkg)', 'apkg'],
    ['Anki notes in plain text (.txt)', 'txt'],
    ['CSV (.csv)', 'csv'],
  ] as const) {
    await page.goto('/settings');
    await page.getByTestId('export-open').click();
    const exporter = page.getByRole('dialog', { name: 'Export cards for other apps' });
    await expect(exporter.getByTestId('export-summary')).toContainText('2 cards in 2 decks');
    await exporter.getByLabel(label).check();
    const download = page.waitForEvent('download');
    await exporter.getByRole('button', { name: 'Export', exact: true }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${ext}$`));
    const path = test.info().outputPath(`out.${ext}`);
    await file.saveAs(path);
    if (ext === 'apkg') {
      expect(Object.keys(unzipSync(readFileSync(path))).sort()).toEqual([
        'collection.anki2',
        'media',
      ]);
    } else {
      expect(readFileSync(path, 'utf8')).toContain('Capital of France');
    }
  }
});

test('a whole Anki collection and unreadable binary files are refused with a reason', async ({
  page,
}) => {
  const cases: [string, string | Uint8Array, string][] = [
    ['data.bin', Uint8Array.from([0, 1, 2, 0, 3]), 'cannot be read'],
    ['all.colpkg', zipSync({ a: Uint8Array.from([1]) }), 'whole Anki collection'],
  ];
  for (const [name, content, message] of cases) {
    await page.goto('/settings');
    await page.getByTestId('import-input').setInputFiles(writeTemp(name, content));
    const dialog = page.getByRole('dialog', { name: 'Cannot import this file' });
    await expect(dialog.getByTestId('unsupported-file')).toContainText(message);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
  }
  const empty = await readCounts(page);
  expect(COUNT_KEYS.map((k) => empty[k])).toEqual([0, 0, 0, 0, 0, 0]);
});
