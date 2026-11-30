import { type Page } from '@playwright/test';
import { readBundle, readCounts } from './support/app.ts';
import { expect, test } from './support/test.ts';

/**
 * Dexie version 1 as it shipped: the object stores and indexes the first release created. It is written out
 * here on purpose, not imported, so a later edit to the app cannot quietly change what "an old database" means.
 */
const V1_STORES: Record<string, { keyPath: string; indexes: [string, string | string[]][] }> = {
  folders: { keyPath: 'id', indexes: [['parentId', 'parentId']] },
  decks: {
    keyPath: 'id',
    indexes: [
      ['folderId', 'folderId'],
      ['origin.gizmoId', 'origin.gizmoId'],
    ],
  },
  cards: {
    keyPath: 'id',
    indexes: [
      ['deckId', 'deckId'],
      ['[deckId+position]', ['deckId', 'position']],
      ['origin.gizmoId', 'origin.gizmoId'],
    ],
  },
  schedule: {
    keyPath: 'cardId',
    indexes: [
      ['due', 'due'],
      ['state', 'state'],
      ['[state+due]', ['state', 'due']],
    ],
  },
  reviewLogs: {
    keyPath: 'id',
    indexes: [
      ['cardId', 'cardId'],
      ['reviewedAt', 'reviewedAt'],
      ['deckId', 'deckId'],
    ],
  },
  media: { keyPath: 'id', indexes: [] },
  settings: { keyPath: 'key', indexes: [] },
  importRuns: { keyPath: 'id', indexes: [['startedAt', 'startedAt']] },
};
/** Dexie stores version n as IndexedDB version n * 10. */
const V1_IDB_VERSION = 10;

const DAY = 86_400_000;
const NOW = Date.now();
const created = NOW - 30 * DAY;

const card = (id: string, position: number, type: string, content: unknown) => ({
  id,
  deckId: 'd-old',
  position,
  type,
  starred: false,
  createdAt: created,
  updatedAt: created,
  content,
  contentHash: `hash-${id}`,
  origin: { source: 'gizmo', gizmoId: `g-${id}`, scrapedAt: created },
});

const OLD_ROWS: Record<string, unknown[]> = {
  folders: [{ id: 'f-old', name: 'Legacy', position: 0, createdAt: created, updatedAt: created }],
  decks: [
    {
      id: 'd-old',
      folderId: 'f-old',
      title: 'Legacy deck',
      createdAt: created,
      updatedAt: created,
      origin: { source: 'gizmo', gizmoId: 'g-d-old', scrapedAt: created },
    },
  ],
  cards: [
    card('c-old-0', 0, 'qa', {
      question: { md: 'Legacy question one?' },
      answer: { md: 'The answer is ==alpha==' },
    }),
    card('c-old-1', 1, 'fill_blanks', { text: { md: 'Legacy blanks ==beta== here' } }),
    card('c-old-2', 2, 'true_false', {
      statement: { md: 'Legacy statement is true' },
      answer: true,
    }),
  ],
  schedule: [
    {
      cardId: 'c-old-0',
      due: NOW - DAY,
      state: 2,
      stability: 5,
      stabilityFast: 0,
      difficulty: 4,
      scheduledDays: 5,
      learningStep: 0,
      reps: 2,
      lapses: 0,
      lastReview: NOW - 6 * DAY,
    },
  ],
  reviewLogs: [
    {
      id: 'r-old-0',
      cardId: 'c-old-0',
      deckId: 'd-old',
      rating: 3,
      state: 2,
      reviewedAt: NOW - 6 * DAY,
      due: NOW - DAY,
      scheduledDays: 5,
      stability: 5,
      difficulty: 4,
      questionKind: 'flashcard',
      correct: true,
      durationMs: 1200,
    },
  ],
  media: [{ id: 'a'.repeat(64), mime: 'image/png', size: 1 }],
  settings: [
    { key: 'lastBackupAt', value: NOW - DAY },
    { key: 'study.newPerDay', value: 7 },
    { key: 'study.questionMode', value: 'flashcard' },
  ],
  importRuns: [
    {
      id: 'run-old',
      source: 'gizmo',
      startedAt: created,
      finishedAt: created,
      bundleHash: 'hash-run-old',
      mode: 'merge',
      overwrite: false,
      counts: Object.fromEntries(
        ['folders', 'decks', 'cards', 'schedule', 'reviewLogs', 'media'].map((k) => [
          k,
          { added: 1, updated: 0, skipped: 0 },
        ]),
      ),
    },
  ],
};

/**
 * Writes a version 1 database with the raw IndexedDB API on a page that does not run the app,
 * so nothing holds the database open and nothing has upgraded it yet.
 */
async function seedVersion1Database(page: Page) {
  await page
    .context()
    .route('**/__seed.html', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>seed</title>' }),
    );
  await page.goto('/__seed.html');
  await page.evaluate(
    ({ stores, rows, version }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('daz-gizmo', version);
        open.onupgradeneeded = () => {
          for (const [name, { keyPath, indexes }] of Object.entries(stores)) {
            const store = open.result.createObjectStore(name, { keyPath });
            for (const [indexName, path] of indexes) store.createIndex(indexName, path);
          }
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const names = Object.keys(rows);
          const tx = db.transaction(names, 'readwrite');
          for (const name of names) {
            for (const row of rows[name] ?? []) tx.objectStore(name).put(row);
          }
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    { stores: V1_STORES, rows: OLD_ROWS, version: V1_IDB_VERSION },
  );
}

const databaseVersion = (page: Page) =>
  page.evaluate(async () => {
    const all = await indexedDB.databases();
    return all.find((d) => d.name === 'daz-gizmo')?.version;
  });

test('a version 1 database opens with its data intact and keeps working', async ({ page }) => {
  await seedVersion1Database(page);
  expect(await databaseVersion(page)).toBe(V1_IDB_VERSION);

  // ---- the app opens it: nothing lost, and the database is now the current version
  expect(await readCounts(page)).toEqual({
    folders: 1,
    decks: 1,
    cards: 3,
    schedule: 1,
    reviewLogs: 1,
    media: 1,
  });
  expect(await databaseVersion(page)).toBeGreaterThan(V1_IDB_VERSION);
  await expect(page.getByLabel('New cards per day')).toHaveValue('7');
  await expect(page.getByLabel('Question style')).toHaveValue('flashcard');
  await expect(page.getByTestId('backup-banner')).toBeHidden();
  await page.getByText('Recent imports').click();
  await expect(page.getByText(/gizmo · merge: 1 new/)).toBeVisible();

  // ---- the deck, its folder and its cards are where they were, in order
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Legacy/ })).toBeVisible();
  await expect(page.getByTestId('deck-row')).toHaveCount(1);
  await page.getByRole('link', { name: 'Legacy deck', exact: true }).click();
  const rows = page.getByTestId('card-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Legacy question one?');
  await expect(rows.nth(1)).toContainText('Legacy blanks');
  await expect(rows.nth(2)).toContainText('Legacy statement is true');

  // ---- the old schedule and history still drive study: one card is due, two are new
  await page.goto('/');
  await expect(page.getByTestId('stat-new')).toHaveText('2');
  await page.getByRole('link', { name: /Study Legacy deck/ }).click();
  for (let i = 0; i < 3; i++) {
    await page.locator('[data-question-kind="flashcard"]').waitFor();
    const progress = await page.getByTestId('study-progress').innerText();
    await page.keyboard.press('Space');
    await page.keyboard.press('3');
    if (i < 2) {
      await page.waitForFunction(
        (before) =>
          document.querySelector('[data-testid="study-progress"]')?.textContent !== before,
        progress,
      );
    }
  }
  await expect(page.getByTestId('session-summary')).toBeVisible();
  const afterStudy = await readCounts(page);
  expect(afterStudy.reviewLogs).toBe(4);
  expect(afterStudy.schedule).toBe(3);

  // ---- tables added after version 1 work on the upgraded database: delete a card, back up
  await page.goto('/');
  await page.getByRole('link', { name: 'Legacy deck', exact: true }).click();
  await page
    .getByTestId('card-row')
    .filter({ hasText: 'Legacy statement is true' })
    .getByRole('button', { name: /^Delete/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Delete card?' })
    .getByRole('button', { name: 'Delete card' })
    .click();
  await expect(page.getByTestId('card-row')).toHaveCount(2);

  await page.goto('/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const backupPath = test.info().outputPath('migrated-backup.json');
  await (await download).saveAs(backupPath);
  const backup = readBundle(backupPath);
  expect(backup.cards.map((c) => c.id).sort()).toEqual(['c-old-0', 'c-old-1']);
  expect(backup.decks.map((d) => d.id)).toEqual(['d-old']);
  expect(backup.folders.map((f) => f.id)).toEqual(['f-old']);
  expect(backup.deletions.map((d) => `${d.kind}:${d.id}`)).toEqual(['card:c-old-2']);
  expect(backup.reviewLogs).toHaveLength(4);
  expect(backup.reviewLogs.map((r) => r.id)).toContain('r-old-0');
  expect(backup.settings?.study?.newPerDay).toBe(7);
});
