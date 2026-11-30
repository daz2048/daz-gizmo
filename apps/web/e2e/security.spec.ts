import { writeFileSync } from 'node:fs';
import { type Page } from '@playwright/test';
import { BUNDLE_VERSION } from '@julia-studyfox/core';
import { importBundleThroughUi } from './support/app.ts';
import { expect, test } from './support/test.ts';

/** Every payload would set `window.__pwned` (or open a dialog) if it ran. All are synthetic. */
const CANARY = (name: string) => `window.__pwned='${name}'`;
const PAYLOADS = [
  `<img src=x onerror="${CANARY('img')}">`,
  `<script>${CANARY('script')}</script>`,
  `[click me](javascript:${CANARY('md-link')})`,
  `<a href="javascript:${CANARY('raw-link')}">raw link</a>`,
  `<svg onload="${CANARY('svg')}"><script>${CANARY('svg-script')}</script></svg>`,
  `$\\href{javascript:${CANARY('katex')}}{katex link}$`,
  `<math><mtext><table><mglyph><style><img src=x onerror="${CANARY('mxss')}">`,
  `<iframe srcdoc="<script>parent.${CANARY('iframe')}</script>"></iframe>`,
  `<form action="javascript:${CANARY('form')}"><input autofocus onfocus="${CANARY('focus')}"><button>go</button></form>`,
  `<div style="position:fixed;top:0;left:0;width:100vw;height:100vh" onclick="${CANARY('overlay')}">overlay</div>`,
  `<details open ontoggle="${CANARY('toggle')}">details</details>`,
];
const ALL_PAYLOADS = PAYLOADS.join('\n\n');
const TOKEN = 'zzsecurity';

const md = (text: string) => ({ md: text });
const stamp = { createdAt: 1767225600000, updatedAt: 1767225600000 };

/** A current-version bundle whose every text field carries every payload, one card per type. */
function payloadBundle() {
  const card = (n: number, body: Record<string, unknown>) => ({
    id: `card-sec-${n}`,
    deckId: 'deck-sec',
    position: n,
    starred: false,
    ...stamp,
    ...body,
  });
  return {
    schema: 'daz-gizmo/bundle',
    version: BUNDLE_VERSION,
    exportedAt: 1767225600000,
    source: 'gizmo',
    decks: [
      {
        id: 'deck-sec',
        title: `Payloads ${TOKEN} <img src=x onerror="${CANARY('deck-title')}">`,
        description: `${TOKEN} ${PAYLOADS[0]}`,
        ...stamp,
      },
    ],
    cards: [
      card(0, {
        type: 'qa',
        content: {
          question: md(`${TOKEN} qa\n\n${ALL_PAYLOADS}`),
          answer: md(`The answer is ==safe==\n\n${ALL_PAYLOADS}`),
        },
      }),
      card(1, {
        type: 'fill_blanks',
        content: { text: md(`${TOKEN} blanks ==one==\n\n${ALL_PAYLOADS}`) },
      }),
      card(2, {
        type: 'true_false',
        content: { statement: md(`${TOKEN} statement\n\n${ALL_PAYLOADS}`), answer: true },
      }),
      card(3, {
        type: 'multi_select',
        content: {
          question: md(`${TOKEN} multi\n\n${ALL_PAYLOADS}`),
          options: [
            { text: md(PAYLOADS[0] ?? ''), correct: true },
            { text: md(PAYLOADS[5] ?? ''), correct: false },
          ],
        },
      }),
      card(4, {
        type: 'order_items',
        content: {
          prompt: md(`${TOKEN} order\n\n${ALL_PAYLOADS}`),
          items: [md(PAYLOADS[1] ?? ''), md(PAYLOADS[2] ?? '')],
        },
      }),
      card(5, {
        type: 'match_pairs',
        content: {
          prompt: md(`${TOKEN} match\n\n${ALL_PAYLOADS}`),
          pairs: [
            { left: md(PAYLOADS[3] ?? ''), right: md(PAYLOADS[4] ?? '') },
            { left: md('safe left'), right: md(PAYLOADS[6] ?? '') },
          ],
        },
      }),
    ],
  };
}

/**
 * Nothing rendered from card text may be live: no script-capable element, no event-handler attribute, no
 * `javascript:` URL, no positioned overlay. Only the Markdown containers are inspected, because the app's own
 * controls legitimately contain buttons and inputs.
 */
async function expectInert(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const banned =
      'script, iframe, object, embed, form, input, textarea, select, style, link, meta';
    for (const root of document.querySelectorAll('.md')) {
      for (const el of root.querySelectorAll(banned)) found.push(`<${el.localName}> inside .md`);
      for (const el of root.querySelectorAll('*')) {
        for (const attr of el.attributes) {
          if (/^on/i.test(attr.name)) found.push(`${el.localName} has ${attr.name}`);
          if (/^\s*javascript:/i.test(attr.value))
            found.push(`${el.localName} ${attr.name}=javascript:`);
          if (attr.name === 'style' && /position|url\(/i.test(attr.value)) {
            found.push(`${el.localName} has style ${attr.value}`);
          }
        }
      }
    }
    return found;
  });
  expect(problems, `live content in ${where}`).toEqual([]);
  expect(
    await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned),
  ).toBeUndefined();
}

async function importPayloads(page: Page) {
  const file = test.info().outputPath('payloads.json');
  writeFileSync(file, JSON.stringify(payloadBundle()));
  await importBundleThroughUi(page, file);
}

/** Collects dialogs the page opens; every payload that calls alert(), confirm() or prompt() would show up here. */
function watchDialogs(page: Page): string[] {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  return dialogs;
}

async function chooseQuestionStyle(page: Page, style: 'flashcard' | 'mixed') {
  await page.goto('/settings');
  await page.getByLabel('Question style').selectOption(style);
  await page.getByRole('button', { name: 'Save study settings' }).click();
  await expect(page.getByText('Study settings saved')).toBeVisible();
}

async function startStudy(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: /^Study deck Payloads/ }).click();
}

/** Resolves once the session has moved past the question whose progress text was `before` (or ended). */
const waitForAdvance = (page: Page, before: string) =>
  page.waitForFunction(
    (prev) => document.querySelector('[data-testid="study-progress"]')?.textContent !== prev,
    before,
  );

test('script-bearing card text renders as inert text in lists, editor and search', async ({
  page,
}) => {
  const dialogs = watchDialogs(page);
  await importPayloads(page);

  // the home page: a deck title and description are plain text
  await page.goto('/');
  await expect(page.getByTestId('deck-card')).toHaveCount(1);
  await expect(page.getByTestId('deck-card')).toContainText('<img src=x onerror=');
  await expect(page.locator('main img[src="x"]')).toHaveCount(0);
  await expectInert(page, 'home');

  // the deck's card list shows every card, still inert
  await page.getByRole('link', { name: /^Payloads/ }).click();
  await expect(page.getByTestId('card-row')).toHaveCount(6);
  await expectInert(page, 'card list');

  // the editor preview of a payload card is inert too
  await page
    .getByTestId('card-row')
    .first()
    .getByRole('button', { name: /Edit card/ })
    .click();
  const editor = page.getByRole('dialog', { name: /Edit card/ });
  await expect(editor.getByLabel('Question preview')).toBeVisible();
  await expectInert(page, 'card editor preview');
  await editor.getByRole('button', { name: 'Cancel' }).click();

  // search: the payload words match and results show text only
  await page.goto('/search');
  await page.getByLabel('Search cards and decks').fill(TOKEN);
  await expect(page.getByText(/\d+ results?/)).toBeVisible();
  await expect(page.locator('main a img, main a script, main a svg')).toHaveCount(0);
  await expectInert(page, 'search results');

  // give any deferred handler time to fire before concluding that none did
  await page.waitForTimeout(500);
  await expectInert(page, 'after waiting');
  expect(dialogs, 'alert/confirm/prompt dialogs').toEqual([]);
});

test('every card is inert when studied as a flashcard, front and back', async ({ page }) => {
  const dialogs = watchDialogs(page);
  await importPayloads(page);
  await chooseQuestionStyle(page, 'flashcard');
  await startStudy(page);
  for (let i = 0; i < 6; i++) {
    await page.locator('[data-question-kind]').waitFor();
    const progress = await page.getByTestId('study-progress').innerText();
    await expectInert(page, `flashcard front ${i + 1}`);
    await page.keyboard.press('Space');
    await expect(page.getByRole('group', { name: /how well/i })).toBeVisible();
    await expectInert(page, `flashcard back ${i + 1}`);
    await page.keyboard.press('3');
    if (i < 5) await waitForAdvance(page, progress);
  }
  await expect(page.getByTestId('session-summary')).toBeVisible();
  await page.waitForTimeout(500);
  await expectInert(page, 'after waiting');
  expect(dialogs, 'alert/confirm/prompt dialogs').toEqual([]);
});

test('every question kind is inert in mixed style, before and after answering', async ({
  page,
}) => {
  const dialogs = watchDialogs(page);
  await importPayloads(page);
  await chooseQuestionStyle(page, 'mixed');
  await startStudy(page);
  const kinds = new Set<string>();
  const native = ['true_false', 'multi_select', 'order_items', 'match_pairs'];
  // A wrong answer brings a card back, so keep going until every native kind has been shown.
  for (let i = 0; i < 20 && !native.every((k) => kinds.has(k)); i++) {
    const panel = page.locator('[data-question-kind]');
    await panel.waitFor();
    const progress = await page.getByTestId('study-progress').innerText();
    const kind = (await panel.getAttribute('data-question-kind')) ?? '';
    kinds.add(kind);
    await expectInert(page, `${kind} question ${i + 1}`);

    // a wrong or empty answer is fine: it only has to reach the feedback
    if (kind === 'typing') {
      await panel.locator('input').first().fill('x');
      await panel.locator('input').first().press('Enter');
    } else if (kind === 'multiple_choice') {
      await panel.getByRole('list', { name: 'Answer options' }).getByRole('button').first().click();
    } else if (kind === 'true_false') {
      await panel.getByRole('button', { name: /True/ }).click();
    } else {
      if (kind === 'multi_select') await panel.getByRole('checkbox').first().check();
      await panel.getByRole('button', { name: /Check/ }).click();
    }
    await expect(page.getByTestId('feedback')).toBeVisible();
    await expectInert(page, `${kind} feedback ${i + 1}`);
    await page.keyboard.press('Enter');
    await waitForAdvance(page, progress);
  }
  for (const kind of native) expect(kinds.has(kind), `${kind} was never asked`).toBe(true);
  await page.waitForTimeout(500);
  await expectInert(page, 'after waiting');
  expect(dialogs, 'alert/confirm/prompt dialogs').toEqual([]);
});
