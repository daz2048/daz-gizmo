import { expect, test } from './support/test.ts';
import { importOwnCardsThroughUi } from './support/app.ts';

test('storage reports its durability and the user can request protection', async ({ page }) => {
  await page.addInitScript(() => {
    const storage = {
      persisted: async () => false,
      persist: async () => true,
      estimate: async () => ({ usage: 1024, quota: 10 * 1024 * 1024 }),
    };
    Object.defineProperty(navigator, 'storage', { configurable: true, value: storage });
  });

  await page.goto('/settings');
  const status = page.getByTestId('persistence-status');
  await expect(status).toContainText('Not persistent');
  await page.getByRole('button', { name: 'Request persistent storage' }).click();
  await expect(status).toContainText('Persistent:');
  await expect(
    page.getByRole('status').filter({ hasText: 'Storage is now persistent' }),
  ).toBeVisible();
});

test('the backup reminder returns after seven stale days and a backup clears it', async ({
  page,
}) => {
  await page.clock.install();
  await importOwnCardsThroughUi(page, test.info().outputPath('own-cards.json'));
  const banner = page.getByTestId('backup-banner');
  await expect(banner).toContainText('never backed up');

  let download = page.waitForEvent('download');
  await banner.getByRole('button', { name: 'Back up now' }).click();
  await download;
  await expect(banner).toBeHidden();

  await page.clock.fastForward(7 * 24 * 60 * 60 * 1000 + 60_000);
  await expect(banner).toContainText('over a week old');

  download = page.waitForEvent('download');
  await banner.getByRole('button', { name: 'Back up now' }).click();
  await download;
  await expect(banner).toBeHidden();
});
