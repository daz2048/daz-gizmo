import { type Locator, type Page } from '@playwright/test';
import { readCounts, useSessionStyle } from './support/app.ts';
import { expect, test } from './support/test.ts';

/** Selects `word` inside the labelled textarea and presses that editor's own Highlight button. */
async function highlight(dialog: Locator, label: string, word: string) {
  const area = dialog.getByLabel(label, { exact: true });
  await area.evaluate((el, target) => {
    const textarea = el as HTMLTextAreaElement;
    const start = textarea.value.indexOf(target);
    if (start < 0) throw new Error(`"${target}" is not in the text`);
    textarea.focus();
    textarea.setSelectionRange(start, start + target.length);
  }, word);
  await area.locator('xpath=..').getByRole('button', { name: 'Highlight' }).click();
}

async function saveCard(page: Page, dialog: Locator) {
  await dialog.getByRole('button', { name: 'Save card' }).click();
  await expect(dialog).toBeHidden();
}

test('empty app → folder, deck and cards of each editable type → reload keeps them @core', async ({
  page,
}) => {
  // ---- the empty state explains what to do and reports nothing
  await page.goto('/');
  await expect(page.getByText('No decks yet.')).toBeVisible();
  await expect(page.getByTestId('deck-card')).toHaveCount(0);
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click();
  expect(Object.values(await readCounts(page))).toEqual([0, 0, 0, 0, 0, 0]);
  await page.goto('/');

  // ---- a folder, then a deck inside it
  await page.getByRole('button', { name: 'New folder' }).click();
  const folderDialog = page.getByRole('dialog', { name: 'New folder' });
  await folderDialog.getByLabel('Name').fill('Languages');
  await folderDialog.getByRole('button', { name: 'Create folder' }).click();
  // a top-level folder is one card; its decks are listed on its own page
  await expect(page.getByRole('heading', { name: /Languages/ })).toBeVisible();
  await page.getByRole('link', { name: 'Languages', exact: true }).click();
  await expect(page.getByText('This deck is empty.')).toBeVisible();

  await page.getByRole('button', { name: /^Add deck/ }).click();
  const deckDialog = page.getByRole('dialog', { name: 'New deck' });
  await expect(deckDialog.getByLabel('Folder')).toHaveValue(/.+/);
  await deckDialog.getByLabel('Title').fill('Capitals');
  await deckDialog.getByRole('button', { name: 'Create deck' }).click();
  await page.getByTestId('subdeck-row').filter({ hasText: 'Capitals' }).click();
  await expect(page.getByText('This deck has no cards yet.')).toBeVisible();

  // ---- a Q&A card whose answer is highlighted, a fill-the-blanks card, then the native types
  await page.getByRole('button', { name: 'Add card' }).click();
  let dialog = page.getByRole('dialog', { name: 'Add card' });
  await expect(dialog.getByLabel('Card type')).toHaveValue('qa');
  await dialog.getByLabel('Question', { exact: true }).fill('Capital of France?');
  await dialog.getByLabel('Answer', { exact: true }).fill('The capital is Paris');
  await expect(dialog.getByText('Highlight the key words in the answer')).toBeVisible();
  await highlight(dialog, 'Answer', 'Paris');
  await expect(dialog.getByLabel('Answer', { exact: true })).toHaveValue(
    'The capital is ==Paris==',
  );
  await expect(dialog.getByLabel('Answer preview').locator('mark')).toHaveText('Paris');
  await saveCard(page, dialog);

  await page.getByRole('button', { name: 'Add card' }).click();
  dialog = page.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Card type').selectOption('fill_blanks');
  await dialog.getByLabel('Text', { exact: true }).fill('Berlin is the capital of Germany');
  await highlight(dialog, 'Text', 'Berlin');
  await highlight(dialog, 'Text', 'Germany');
  await expect(dialog.getByLabel('Text', { exact: true })).toHaveValue(
    '==Berlin== is the capital of ==Germany==',
  );
  await expect(dialog.getByLabel('Text preview').locator('mark')).toHaveText(['Berlin', 'Germany']);
  await saveCard(page, dialog);

  await page.getByRole('button', { name: 'Add card' }).click();
  dialog = page.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Card type').selectOption('true_false');
  await dialog.getByLabel('Statement', { exact: true }).fill('Rome is in Spain');
  await dialog.getByLabel('Correct answer').selectOption('false');
  await saveCard(page, dialog);

  await page.getByRole('button', { name: 'Add card' }).click();
  dialog = page.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Card type').selectOption('multi_select');
  await dialog.getByLabel('Question', { exact: true }).fill('Pick the capitals');
  await dialog.getByLabel('Option 1', { exact: true }).fill('Madrid');
  await dialog.getByLabel('Option 2', { exact: true }).fill('Seville');
  await dialog.getByLabel('Option 1 is correct').check();
  await saveCard(page, dialog);

  await page.getByRole('button', { name: 'Add card' }).click();
  dialog = page.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Card type').selectOption('order_items');
  await dialog.getByLabel('Prompt', { exact: true }).fill('Order by size');
  await dialog.getByLabel('Item 1', { exact: true }).fill('Small');
  await dialog.getByLabel('Item 2', { exact: true }).fill('Large');
  await saveCard(page, dialog);

  await page.getByRole('button', { name: 'Add card' }).click();
  dialog = page.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Card type').selectOption('match_pairs');
  await dialog.getByLabel('Pair 1 left', { exact: true }).fill('Paris');
  await dialog.getByLabel('Pair 1 right', { exact: true }).fill('France');
  await dialog.getByLabel('Pair 2 left', { exact: true }).fill('Rome');
  await dialog.getByLabel('Pair 2 right', { exact: true }).fill('Italy');
  await saveCard(page, dialog);

  const rows = page.getByTestId('card-row');
  await expect(rows).toHaveCount(6);
  const types = [
    'Question & answer',
    'Fill in the blanks',
    'True / false',
    'Multi-select',
    'Order items',
    'Match pairs',
  ];
  for (const [i, type] of types.entries()) await expect(rows.nth(i)).toContainText(type);

  // ---- everything survives a reload
  const deckUrl = page.url();
  await page.reload();
  await expect(page.getByTestId('card-row')).toHaveCount(6);
  await expect(page.getByTestId('card-row').first()).toContainText('Capital of France?');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Languages/ })).toBeVisible();
  await expect(page.getByTestId('deck-card')).toHaveCount(1);
  await page.goto(deckUrl);
  await expect(page.getByTestId('card-row')).toHaveCount(6);
  expect(await readCounts(page)).toMatchObject({ folders: 1, decks: 1, cards: 6 });
});

test('the highlighted cards are studied as blanks', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New deck' }).click();
  const deckDialog = page.getByRole('dialog', { name: 'New deck' });
  await deckDialog.getByLabel('Title').fill('Blanks');
  await deckDialog.getByRole('button', { name: 'Create deck' }).click();
  await page.getByRole('link', { name: 'Blanks', exact: true }).click();
  await page.getByRole('button', { name: 'Add card' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add card' });
  await dialog.getByLabel('Card type').selectOption('fill_blanks');
  await dialog.getByLabel('Text', { exact: true }).fill('Water boils at 100 degrees');
  await highlight(dialog, 'Text', '100');
  await saveCard(page, dialog);

  await page.goto('/');
  await page.getByRole('link', { name: /Study deck Blanks/ }).click();
  await useSessionStyle(page, 'mixed');
  const panel = page.locator('[data-question-kind]');
  await panel.waitFor();
  await expect(panel).not.toContainText('100');
  await panel.locator('input').fill('100');
  await panel.locator('input').press('Enter');
  await expect(page.getByTestId('feedback')).toContainText('Correct');
});
