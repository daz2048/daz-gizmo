import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { type Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};

/** A synthetic, solid-colour RGBA PNG. */
function png(side: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(side * 4, 0x80)]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: side }, () => row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A valid two-frame 64×64 GIF padded past the 1 MB limit with comment blocks. */
function bigAnimatedGif(): Buffer {
  const frame = [0x21, 0xf9, 4, 0, 10, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
  const comment = [0x21, 0xfe];
  for (let i = 0; i < 4200; i++) comment.push(255, ...new Array<number>(255).fill(0x61));
  comment.push(0);
  return Buffer.from([
    ...Buffer.from('GIF89a', 'latin1'),
    64,
    0,
    64,
    0,
    0x80,
    0,
    0,
    0,
    0,
    0,
    255,
    255,
    255,
    ...comment,
    ...frame,
    ...frame,
    0x3b,
  ]);
}

const mascot = (page: Page) => page.getByTestId('mascot');

test('a chosen built-in mascot shows on the home page and survives a reload', async ({ page }) => {
  await page.goto('/');
  await expect(mascot(page)).toHaveAttribute('data-mascot', 'builtin:studyfox-day');
  await page.goto('/settings');
  await page.getByRole('button', { name: /^Show all \d+ mascots$/ }).click();
  await expect(page.getByRole('group', { name: 'Busy day' })).toBeVisible();
  await page.getByRole('radio', { name: 'Owl' }).click({ force: true });
  await expect(page.getByRole('radio', { name: 'Owl' })).toBeChecked();
  await page.goto('/');
  await expect(mascot(page)).toHaveAttribute('data-mascot', 'builtin:owl');
  await expect(mascot(page).locator('img')).toHaveJSProperty('complete', true);
  expect(
    await mascot(page)
      .locator('img')
      .evaluate((i: HTMLImageElement) => i.naturalWidth),
  ).toBeGreaterThan(0);
});

test('the mascot opens its umbrella while the scenery rains, on Home and Profile, unless it is put away', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Rain (with a frog)' }).check({ force: true });
  for (const path of ['/', '/profile']) {
    await page.goto(path);
    await expect(page.getByTestId('mascot-umbrella')).toBeVisible();
    await expect(page.getByTestId('mascot-umbrella')).toHaveAttribute('data-umbrella', 'classic');
  }

  await page.goto('/settings');
  await page.getByRole('radio', { name: 'No umbrella' }).check({ force: true });
  await page.goto('/');
  await expect(page.getByTestId('mascot')).toBeVisible();
  await expect(page.getByTestId('mascot-umbrella')).toHaveCount(0);

  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Classic' }).check({ force: true });
  await page.getByRole('radio', { name: 'Clear', exact: true }).check({ force: true });
  await page.goto('/');
  await expect(page.getByTestId('mascot')).toBeVisible();
  await expect(page.getByTestId('mascot-umbrella')).toHaveCount(0);
});

test('an uploaded mascot is used, an oversize animation is refused, and a backup brings it back', async ({
  page,
}) => {
  const small = test.info().outputPath('cat.png');
  const big = test.info().outputPath('huge.gif');
  writeFileSync(small, png(96));
  writeFileSync(big, bigAnimatedGif());

  await page.goto('/settings');
  const input = page.getByTestId('mascot-upload-input');
  await input.setInputFiles(big);
  await expect(page.getByRole('alert')).toContainText(
    /animated image .* Try a smaller GIF or WebP/,
  );

  await input.setInputFiles(small);
  await expect(page.getByText('Mascot added.')).toBeVisible();
  const uploaded = page.getByRole('radio', { name: 'cat', exact: true });
  await expect(uploaded).toBeChecked();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const backupPath = test.info().outputPath('backup.json');
  await (await download).saveAs(backupPath);

  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.deleteDatabase('daz-gizmo');
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      }),
  );
  await page.reload();
  await expect(page.getByRole('radio', { name: 'cat', exact: true })).toHaveCount(0);
  await page.getByTestId('restore-input').setInputFiles(backupPath);
  const restore = page.getByRole('dialog', { name: 'Restore from backup' });
  await restore.getByRole('button', { name: 'Replace all data' }).click();
  await expect(restore).toBeHidden();
  await expect(page.getByRole('radio', { name: 'cat', exact: true })).toBeChecked();

  await page.goto('/');
  await expect(mascot(page)).toHaveAttribute('data-mascot', /^upload:[a-f0-9]{64}$/);
  await expect(mascot(page).locator('img')).toHaveAttribute('src', /^blob:/);
});

test('the busy-day default is drawn wide and still fits a phone @mobile', async ({ page }) => {
  await page.goto('/');
  await expect(mascot(page)).toHaveAttribute('data-mascot', 'builtin:studyfox-day');
  await expect(mascot(page).locator('img')).toHaveJSProperty('complete', true);
  const box = await mascot(page).boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box?.width).toBeGreaterThan(box?.height ?? Infinity);
  expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThanOrEqual(width);
});
