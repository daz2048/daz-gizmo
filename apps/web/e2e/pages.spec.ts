import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Page } from '@playwright/test';
import { FIXTURE_PATH } from './support/app.ts';
import { expect, test } from './support/test.ts';

/**
 * GitHub Pages serves the app from a sub-address (/studyfox/) and answers any unknown address with its
 * 404 page. This spec builds the app the way the Pages build does and serves it the same way, so a base-path or
 * deep-link regression shows up here, not after publishing.
 */
const BASE = '/studyfox/';
const OLD_BASE = '/daz-gizmo/';
const PORT = 4174;
const webDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

let dist = '';
let oldDist = '';
let server: Server;

// A deep link is answered with a 404 status on purpose, and the browser logs that as a console message.
// Anything other than the page itself failing to load (an asset, the logo) is still caught by `assetFailures`.
test.use({
  baseURL: `http://localhost:${PORT}`,
  allowedProblems: [/Failed to load resource: the server responded with a status of 404/],
});

function assetFailures(page: Page): string[] {
  const failed: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400 && response.request().resourceType() !== 'document') {
      failed.push(`${response.status()} ${response.url()}`);
    }
  });
  return failed;
}

test.beforeAll(async () => {
  dist = mkdtempSync(join(tmpdir(), 'studyfox-pages-'));
  oldDist = mkdtempSync(join(tmpdir(), 'studyfox-old-pages-'));
  for (const { outDir, base } of [
    { outDir: dist, base: BASE },
    { outDir: oldDist, base: OLD_BASE },
  ]) {
    execFileSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], {
      cwd: webDir,
      env: { ...process.env, VITE_BASE: base },
      stdio: 'pipe',
    });
  }
  server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
    const base = path.startsWith(OLD_BASE) ? OLD_BASE : BASE;
    const root = base === OLD_BASE ? oldDist : dist;
    const file = path.startsWith(base)
      ? normalize(join(root, path.slice(base.length) || 'index.html'))
      : '';
    const found = file.startsWith(root) && existsSync(file) && !file.endsWith(root);
    const target = found ? file : join(root, '404.html');
    res.writeHead(found ? 200 : 404, { 'content-type': TYPES[extname(target)] ?? 'text/plain' });
    res.end(readFileSync(target));
  });
  await new Promise<void>((resolve) => server.listen(PORT, resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dist, { recursive: true, force: true });
  rmSync(oldDist, { recursive: true, force: true });
});

test('the Pages build opens under its sub-address and keeps links inside it', async ({ page }) => {
  const failed = assetFailures(page);
  await page.goto(BASE);
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await expect(page).toHaveTitle(/Julia Studyfox/);

  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Social' })
    .click();
  await expect(page).toHaveURL(`http://localhost:${PORT}${BASE}coming-soon/social`);
  await expect(page.getByTestId('coming-soon')).toBeVisible();
  expect(failed).toEqual([]);
});

test('cards saved at the old path remain available at the new path on the same origin', async ({
  page,
}) => {
  await page.goto(`${OLD_BASE}settings`);
  await page.getByTestId('import-input').setInputFiles(FIXTURE_PATH);
  const dialog = page.getByRole('dialog', { name: 'Import bundle' });
  await expect(dialog.getByTestId('import-counts')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('count-cards')).toHaveText('30');

  await page.goto(`${BASE}settings`);
  await expect(page.getByTestId('count-cards')).toHaveText('30');
});

test('a deep link and a reload work, through the 404 fallback', async ({ page }) => {
  const failed = assetFailures(page);
  const response = await page.goto(`${BASE}coming-soon/study-groups`);
  expect(response?.status()).toBe(404); // what GitHub Pages sends; the app takes over from 404.html
  await expect(page.getByTestId('coming-soon').getByRole('heading', { level: 1 })).toHaveText(
    'Study groups is not ready yet',
  );
  await page.reload();
  await expect(page.getByTestId('coming-soon')).toBeVisible();
  expect(failed).toEqual([]);
});

test('stored data and the logo load from the sub-address', async ({ page }) => {
  const failed = assetFailures(page);
  await page.goto(BASE);
  await expect(page.locator('#sidebar img[src$="favicon.svg"]')).toHaveJSProperty('complete', true);
  expect(
    await page.locator('#sidebar img').evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeGreaterThan(0);
  await page.goto(`${BASE}settings`);
  await expect(page.getByTestId('count-cards')).toHaveText('0');
  expect(failed).toEqual([]);
});

test('after one visit the app opens offline, on any page, and a reload still works', async ({
  page,
  context,
}) => {
  await page.goto(BASE);
  await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  // The worker installs after load; "ready" waits for it and it claims this page when it activates.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);

  await context.setOffline(true);
  await page.goto(`${BASE}decks`);
  await expect(page.getByRole('heading', { name: 'My decks', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'My decks', level: 1 })).toBeVisible();
  await page.goto(`${BASE}settings`);
  await expect(page.getByTestId('count-cards')).toHaveText('0');
  await context.setOffline(false);
});
