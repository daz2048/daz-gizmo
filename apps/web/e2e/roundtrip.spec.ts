import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { highlightsOf, parseBundle, type Card } from '@daz-gizmo/core';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(here, 'fixtures', 'synthetic-bundle.json');
const fixture = parseBundleFile(FIXTURE);

function parseBundleFile(path: string) {
  const parsed = parseBundle(JSON.parse(readFileSync(path, 'utf8')));
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.value;
}

const COUNT_KEYS = ['folders', 'decks', 'cards', 'schedule', 'reviewLogs', 'media'] as const;

async function readCounts(page: Page): Promise<Record<(typeof COUNT_KEYS)[number], number>> {
  await page.goto('/settings');
  const out = {} as Record<(typeof COUNT_KEYS)[number], number>;
  for (const key of COUNT_KEYS) {
    const locator = page.getByTestId(`count-${key}`);
    await expect(locator).toHaveText(/^\d+$/);
    out[key] = Number(await locator.innerText());
  }
  return out;
}

const textOf = (card: Card): string => {
  switch (card.type) {
    case 'qa':
      return card.content.question.md;
    case 'fill_blanks':
      return card.content.text.md;
    case 'multi_select':
      return card.content.question.md;
    case 'order_items':
      return card.content.prompt.md;
    case 'match_pairs':
      return card.content.prompt?.md ?? '';
    case 'true_false':
      return card.content.statement.md;
    default:
      return '';
  }
};

/** Finds the fixture card a question belongs to: by its full text, else by its leading label, e.g. "Alpha fact 3:". */
function cardFor(questionText: string): Card | undefined {
  const exact = fixture.cards.find((c) => textOf(c) !== '' && questionText.includes(textOf(c)));
  if (exact) return exact;
  return fixture.cards.find((c) => {
    const key = textOf(c).split(':')[0];
    return key !== undefined && key.length > 3 && questionText.includes(`${key}:`);
  });
}

/** The highlights that are blanked out of what is on screen, in reading order. */
function blankedAnswers(card: Card, shownText: string): string[] {
  const source = card.type === 'qa' ? (card.content.answer?.md ?? '') : textOf(card);
  return highlightsOf(source).filter((h) => !shownText.includes(h));
}

type Kind =
  | 'typing'
  | 'multiple_choice'
  | 'flashcard'
  | 'true_false'
  | 'multi_select'
  | 'order_items'
  | 'match_pairs';
const NATIVE_KINDS: Kind[] = ['true_false', 'multi_select', 'order_items', 'match_pairs'];

/** Answers a true/false, multi-select, order or match question correctly, using the fixture card. */
async function answerNative(panel: Locator, kind: Kind, card: Card): Promise<void> {
  if (card.type === 'true_false' && kind === 'true_false') {
    await panel.getByRole('button', { name: card.content.answer ? 'True' : 'False' }).click();
  } else if (card.type === 'multi_select' && kind === 'multi_select') {
    for (const option of card.content.options.filter((o) => o.correct)) {
      await panel.locator('label', { hasText: option.text.md }).click();
    }
    await panel.getByRole('button', { name: /Check/ }).click();
  } else if (card.type === 'order_items' && kind === 'order_items') {
    const items = card.content.items.map((i) => i.md);
    for (const [position, text] of items.entries()) {
      const shown = await panel.locator('ol li .md').allInnerTexts();
      for (let at = shown.indexOf(text); at > position; at--) {
        await panel.getByRole('button', { name: `Move item ${at + 1} up` }).click();
      }
    }
    await panel.getByRole('button', { name: /Check/ }).click();
  } else if (card.type === 'match_pairs' && kind === 'match_pairs') {
    const rows = panel.locator('ul[aria-label="Pairs to match"] > li');
    expect(await rows.count()).toBe(card.content.pairs.length);
    for (let i = 0; i < card.content.pairs.length; i++) {
      const left = await rows.nth(i).locator('.md').innerText();
      const pair = card.content.pairs.find((p) => p.left.md === left);
      expect(pair, `no pair for ${left}`).toBeDefined();
      await rows
        .nth(i)
        .getByRole('combobox')
        .selectOption({ label: (pair as (typeof card.content.pairs)[number]).right.md });
    }
    await panel.getByRole('button', { name: /Check/ }).click();
  } else {
    throw new Error(`question kind ${kind} does not fit card type ${card.type}`);
  }
}

/** Resolves once the session has moved past the card whose progress text was `before` (or ended). */
const waitForAdvance = (page: Page, before: string) =>
  page.waitForFunction(
    (prev) => document.querySelector('[data-testid="study-progress"]')?.textContent !== prev,
    before,
  );

async function answerCurrent(page: Page, kinds: Set<Kind>): Promise<void> {
  const panel: Locator = page.locator('[data-question-kind]');
  await panel.waitFor();
  const before = await page.getByTestId('study-progress').innerText();
  const kind = (await panel.getAttribute('data-question-kind')) as Kind;
  kinds.add(kind);
  // Only the prompt: multiple-choice options sit outside it and would give the answer away.
  const shown = await panel.locator('.md').first().innerText();

  if (kind === 'flashcard') {
    await page.keyboard.press('Space');
    await expect(page.getByRole('group', { name: /how well/i })).toBeVisible();
    await page.keyboard.press('3');
    await waitForAdvance(page, before);
    return;
  }

  const card = cardFor(shown);
  expect(card, `no fixture card for question:\n${shown}`).toBeDefined();
  if (NATIVE_KINDS.includes(kind)) {
    await answerNative(panel, kind, card as Card);
    await expect(page.getByTestId('feedback')).toContainText('Correct');
    await page.keyboard.press('Enter');
    return;
  }
  const answers = blankedAnswers(card as Card, shown);
  expect(answers.length).toBeGreaterThan(0);

  if (kind === 'typing') {
    const inputs = panel.locator('input');
    expect(await inputs.count()).toBe(answers.length);
    for (const [i, answer] of answers.entries()) await inputs.nth(i).fill(answer);
    await inputs.first().press('Enter');
  } else {
    await panel
      .locator('button', { has: page.locator('span', { hasText: new RegExp(`^${answers[0]}$`) }) })
      .click();
  }
  await expect(page.getByTestId('feedback')).toContainText('Correct');
  await page.keyboard.press('Enter');
}

/** Answers questions until the session summary appears. */
async function studyUntilSummary(page: Page, kinds: Set<Kind>, max = 30): Promise<void> {
  const next = page.locator('[data-question-kind], [data-testid="session-summary"]').first();
  for (let i = 0; i < max; i++) {
    await next.waitFor();
    if (await page.getByTestId('session-summary').isVisible()) return;
    await answerCurrent(page, kinds);
  }
  throw new Error(`session did not finish within ${max} answers`);
}

test('import → study → backup → wipe → restore keeps everything identical', async ({
  page,
  context,
}) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  // Headless Chromium cannot drive the native file pickers; exercise the download fallback instead.
  await context.addInitScript(() => {
    Reflect.deleteProperty(window, 'showSaveFilePicker');
    Reflect.deleteProperty(window, 'showDirectoryPicker');
  });

  // ---- import through the UI file input
  await page.goto('/settings');
  await page.getByTestId('import-input').setInputFiles(FIXTURE);
  const importDialog = page.getByRole('dialog', { name: 'Import bundle' });
  await expect(importDialog.getByRole('row', { name: /^Cards/ }).getByRole('cell')).toHaveText([
    String(fixture.cards.length),
    '0',
    '0',
  ]);
  await importDialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(importDialog).toBeHidden();
  await expect(page.getByTestId('count-cards')).toHaveText(String(fixture.cards.length));
  await expect(page.getByTestId('count-decks')).toHaveText('3');
  await expect(page.getByTestId('backup-banner')).toBeVisible();

  // importing the same file again must not duplicate anything
  await page.getByTestId('import-input').setInputFiles(FIXTURE);
  await expect(importDialog.getByRole('row', { name: /^Cards/ }).getByRole('cell')).toHaveText([
    '0',
    '0',
    String(fixture.cards.length),
  ]);
  await importDialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(importDialog).toBeHidden();
  await expect(page.getByTestId('count-cards')).toHaveText(String(fixture.cards.length));
  await expect(page.getByTestId('count-decks')).toHaveText('3');

  // ---- the home page lists the decks with due/new badges
  await page.goto('/');
  await expect(page.getByTestId('deck-row')).toHaveCount(3);
  await expect(page.getByTestId('stat-new')).toHaveText('20');

  // ---- one study session with typing and multiple-choice answers
  await page.getByRole('link', { name: 'Study all decks' }).click();
  const kinds = new Set<Kind>();
  for (
    let i = 0;
    i < 40 && !(kinds.has('typing') && kinds.has('multiple_choice') && i >= 10);
    i++
  ) {
    await answerCurrent(page, kinds);
  }
  expect(kinds.has('typing') && kinds.has('multiple_choice')).toBe(true);
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByTestId('session-summary')).toContainText('Accuracy');
  await expect(page.getByTestId('session-summary')).toContainText('100%');

  // ---- study the mixed-types deck: true/false, multi-select, order and match are asked as themselves
  await page.goto('/');
  await page.getByRole('link', { name: /Study Zeta mixed types/ }).click();
  await studyUntilSummary(page, kinds);
  for (const kind of NATIVE_KINDS) expect(kinds.has(kind), `${kind} was never asked`).toBe(true);
  expect(kinds.has('flashcard')).toBe(true);

  const before = await readCounts(page);
  expect(before.cards).toBe(fixture.cards.length);
  expect(before.schedule).toBeGreaterThanOrEqual(20);
  expect(before.reviewLogs).toBeGreaterThanOrEqual(20);

  // ---- backup: the downloaded JSON is a valid bundle
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^daz-gizmo-backup-\d{8}-\d{4}\.json$/);
  const backupPath = test.info().outputPath('backup.json');
  await download.saveAs(backupPath);
  const backup = parseBundleFile(backupPath);
  expect(backup.source).toBe('app-backup');
  expect(backup.cards).toHaveLength(before.cards);
  expect(backup.decks).toHaveLength(before.decks);
  expect(backup.schedule).toHaveLength(before.schedule);
  expect(backup.reviewLogs).toHaveLength(before.reviewLogs);
  await expect(page.getByTestId('backup-banner')).toBeHidden();

  // ---- wipe IndexedDB behind the app's back, then restore from the file
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.deleteDatabase('daz-gizmo');
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      }),
  );
  await page.goto('/settings');
  await page.reload();
  await expect(page.getByTestId('count-cards')).toHaveText('0');
  await expect(page.getByTestId('count-reviewLogs')).toHaveText('0');

  await page.getByTestId('restore-input').setInputFiles(backupPath);
  const restoreDialog = page.getByRole('dialog', { name: 'Restore from backup' });
  await expect(restoreDialog.getByTestId('import-counts')).toContainText('Cards');
  await restoreDialog.getByRole('button', { name: 'Replace all data' }).click();
  await expect(restoreDialog).toBeHidden();

  const after = await readCounts(page);
  expect(after).toEqual(before);

  // restored data is usable: a deck opens and shows its cards
  await page.goto('/');
  await expect(page.getByTestId('deck-row')).toHaveCount(3);
  await page.getByRole('link', { name: 'Alpha facts', exact: true }).click();
  await expect(page.getByTestId('card-row')).toHaveCount(12);

  expect(problems).toEqual([]);
});
