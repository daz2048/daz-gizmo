import { expect, test } from './support/test.ts';

// These specs test the harness itself. A guard that never fires protects nothing, so each guard is shown to
// fail a test: `test.fail()` passes only when the test, including the guards run after it, fails.

test.describe('guards fail a test @harness', () => {
  test('network guard: a request to another origin', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(() => fetch('https://example.invalid/tracker').catch(() => undefined));
  });

  test('network guard: an image from another origin', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = img.onerror = () => resolve();
          img.src = 'https://example.invalid/pixel.png';
          document.body.append(img);
        }),
    );
  });

  test('console guard: console.error', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(() => console.error('boom'));
  });

  test('console guard: an uncaught error', async ({ page }) => {
    test.fail();
    await page.goto('/');
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('uncaught boom');
      });
    });
    await page.waitForTimeout(200);
  });
});

test.describe('guards stay out of the way @harness', () => {
  test('same-origin pages load and the pickers are removed by default', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'New deck' })).toBeVisible();
    const pickers = await page.evaluate(() => ({
      save: 'showSaveFilePicker' in window,
      directory: 'showDirectoryPicker' in window,
    }));
    expect(pickers).toEqual({ save: false, directory: false });
  });

  test.describe('an expected problem', () => {
    test.use({ allowedProblems: [/expected boom/] });

    test('is allowed when the test declares it', async ({ page }) => {
      await page.goto('/');
      await page.evaluate(() => console.error('expected boom'));
    });
  });
});
