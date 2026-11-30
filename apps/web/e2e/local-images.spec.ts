import { type Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

// Same 1x1 PNG the unit tests use.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);
const REMOTE_HOST = 'example.invalid';

async function openNewCard(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New deck' }).click();
  const deckDialog = page.getByRole('dialog', { name: 'New deck' });
  await deckDialog.getByLabel('Title').fill('Images');
  await deckDialog.getByRole('button', { name: 'Create deck' }).click();
  await page.getByRole('link', { name: 'Images', exact: true }).click();
  await page.getByRole('button', { name: 'Add card' }).click();
  return page.getByRole('dialog', { name: 'Add card' });
}

test('remote images are replaced by a placeholder and never requested', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === REMOTE_HOST) requested.push(request.url());
  });

  const dialog = await openNewCard(page);
  await dialog
    .getByLabel('Question', { exact: true })
    .fill(
      `![diagram](https://${REMOTE_HOST}/a.png)\n\n<img src="https://${REMOTE_HOST}/b.png" alt="raw">`,
    );
  const preview = dialog.getByLabel('Question preview');
  await expect(preview.locator('img.md-blocked')).toHaveCount(2);
  await expect(preview.locator('img[src]')).toHaveCount(0);
  await expect(preview.locator('img.md-blocked').first()).toHaveAttribute(
    'alt',
    'Remote image not shown: diagram',
  );

  // give any stray request time to appear before asserting there were none
  await page.waitForTimeout(500);
  expect(requested).toEqual([]);
});

test('a stored image still renders under the page policy', async ({ page }) => {
  const dialog = await openNewCard(page);
  await dialog
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'dot.png', mimeType: 'image/png', buffer: PNG });

  const image = dialog.getByLabel('Question preview').locator('img[data-media-id]');
  await expect(image).toHaveAttribute('src', /^blob:/);
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
});

test.describe('page policy', () => {
  // The browser reports the blocked image as a console error; that is the behaviour under test.
  test.use({ allowedProblems: [/Content Security Policy/i] });

  test('blocks an image from another origin even if one reached the DOM', async ({ page }) => {
    await page.goto('/');
    const directive = await page.evaluate(
      (host) =>
        new Promise<string>((resolve) => {
          document.addEventListener(
            'securitypolicyviolation',
            (e) => resolve(e.violatedDirective),
            {
              once: true,
            },
          );
          const img = new Image();
          img.src = `https://${host}/policy.png`;
          document.body.append(img);
        }),
      REMOTE_HOST,
    );
    expect(directive).toMatch(/^img-src/);
  });
});
