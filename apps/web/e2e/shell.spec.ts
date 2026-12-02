import { type Page } from '@playwright/test';
import {
  importBundleThroughUi,
  importOwnCardsThroughUi,
  fixtureBundle,
  FIXTURE_PATH,
} from './support/app.ts';
import { expect, test } from './support/test.ts';

const theme = (page: Page) => page.locator('html').getAttribute('data-theme');
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

test('light is the default and the theme choice survives a reload @core', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  const toggle = page.getByTestId('theme-toggle');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // "Match my device" follows the device, live
  await toggle.click();
  await expect(toggle).toHaveAccessibleName(/Match my device/);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('a device that prefers dark still starts light until "Match my device" is chosen', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  expect(await theme(page)).toBe('light');
  await page.goto('/settings');
  await expect(page.getByRole('radio', { name: 'Light' })).toBeChecked();
  await page.getByRole('radio', { name: 'Match my device' }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a palette and background are chosen per look and survive a reload @core', async ({
  page,
}) => {
  await page.goto('/settings');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-palette', 'studyfox');
  await page.getByRole('radio', { name: 'Mint' }).check({ force: true });
  await page.getByRole('radio', { name: 'Soft gradient' }).check({ force: true });
  await expect(html).toHaveAttribute('data-palette', 'mint');
  await expect(html).toHaveAttribute('data-background', 'gradient');

  await page.reload();
  await expect(html).toHaveAttribute('data-palette', 'mint');
  await expect(page.getByRole('radio', { name: 'Mint' })).toBeChecked();

  // dark has its own palette; the light choice is kept for later. Clicking the visible label waits for the page to
  // settle after the reload restores its scroll position.
  await page.getByRole('group', { name: 'Theme' }).getByText('Dark', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
  await expect(html).toHaveAttribute('data-palette', 'slate');
  await page.getByRole('radio', { name: 'Plum' }).check({ force: true });
  await expect(html).toHaveAttribute('data-palette', 'plum');
  await page.getByRole('radio', { name: 'Light', exact: true }).check({ force: true });
  await expect(html).toHaveAttribute('data-palette', 'mint');
});

test('the Scenery background draws the chosen scene, can be held still, and is gone when switched off @core', async ({
  page,
}) => {
  await page.goto('/settings');
  const html = page.locator('html');
  // Scenery is the default background.
  await expect(page.getByRole('radio', { name: 'Scenery' })).toBeChecked();
  await expect(page.getByTestId('scenery')).toBeAttached();
  await expect(page.getByTestId('scenery-controls')).toBeVisible();

  await page.getByRole('radio', { name: 'Rain (with a frog)' }).check({ force: true });
  await page.getByRole('radio', { name: 'Night', exact: true }).check({ force: true });
  await expect(page.getByTestId('scenery')).toBeAttached();
  await expect(html).toHaveAttribute('data-scene', 'rain');
  await expect(html).toHaveAttribute('data-sky-stage', 'night');

  await page.getByRole('checkbox', { name: 'Animate the scenery' }).uncheck();
  await expect(html).toHaveAttribute('data-motion', 'off');

  await page.reload();
  await expect(html).toHaveAttribute('data-scene', 'rain');
  await expect(html).toHaveAttribute('data-motion', 'off');

  await page.getByRole('radio', { name: 'Plain' }).check({ force: true });
  await expect(page.getByTestId('scenery')).toHaveCount(0);
  await expect(html).not.toHaveAttribute('data-scene', /.*/);
});

test('drizzle, heavy rain and wind each look different and bring their own visitors', async ({
  page,
}) => {
  await page.goto('/settings');
  const html = page.locator('html');
  const animation = (selector: string) =>
    page.locator(selector).evaluate((el) => getComputedStyle(el).animationName);

  await page.getByRole('radio', { name: 'Drizzle (with a snail)' }).check({ force: true });
  await expect(html).toHaveAttribute('data-scene', 'drizzle');
  expect(await animation('.scenery-snail')).toBe('scenery-visitor-crossing');
  expect(await animation('.scenery-ducklings')).toBe('none');

  await page.getByRole('radio', { name: 'Heavy rain (with ducklings)' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Windy (with a kite)' }).check();
  await expect(html).toHaveAttribute('data-scene', 'heavy-rain');
  await expect(html).toHaveAttribute('data-wind', '');
  expect(await animation('.scenery-ducklings')).toBe('scenery-visitor-crossing');
  expect(await animation('.scenery-kite')).toBe('scenery-visitor-crossing');
  expect(await animation('.scenery-particles')).toBe('scenery-rain-wind');

  await page.getByRole('radio', { name: 'Storm' }).check({ force: true });
  await page.getByRole('checkbox', { name: 'Windy (with a kite)' }).uncheck();
  await expect(html).not.toHaveAttribute('data-wind', /.*/);
  expect(await animation('.scenery-owl-hollow')).toBe('scenery-stand');
});

test('the rain sound plays once when it rains and the sound button stops it', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Rain (with a frog)' }).check({ force: true });
  await page.goto('/');
  // The browser may wait for a first click before any sound; a click on the page is one.
  await page.getByRole('heading', { name: 'Home' }).click();
  const button = page.getByTestId('sound-toggle');
  await expect(button).toHaveAttribute('data-rain-sound', 'playing');
  await expect(button).toHaveAccessibleName('Stop the rain sound');
  await button.click();
  await expect(button).not.toHaveAttribute('data-rain-sound', /.*/);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await page.getByRole('heading', { name: 'Home' }).click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

const COMING_SOON_ITEMS: { name: string; open: (page: Page) => Promise<void>; title: string }[] = [
  ...['Social', 'Study groups'].map((label) => ({
    name: `sidebar: ${label}`,
    title: label,
    open: async (page: Page) =>
      mainNav(page).getByRole('link', { name: label, exact: true }).click(),
  })),
  ...[['Notifications', 'Notifications']].map(([label, title]) => ({
    name: `top bar: ${label}`,
    title: title as string,
    open: async (page: Page) => page.getByRole('link', { name: label, exact: true }).click(),
  })),
  {
    name: 'top bar: classmates',
    title: 'Classmates',
    open: async (page) => page.getByRole('link', { name: '0 classmates' }).click(),
  },
  ...[
    ['Add material to study', 'Adding material to study'],
    ['YouTube', 'Study from a YouTube video'],
    ['More', 'More ways to add material'],
    ['Play', 'Challenge friends'],
  ].map(([label, title]) => ({
    name: `home: ${label}`,
    title: title as string,
    open: async (page: Page) => page.getByRole('link', { name: label, exact: true }).click(),
  })),
];

for (const item of COMING_SOON_ITEMS) {
  test(`${item.name} leads to the in-progress page with a way to comment on GitHub`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 900 }); // wide enough to show every top bar item
    await page.goto('/');
    await item.open(page);
    await expect(page).toHaveURL(/\/coming-soon\//);
    const soon = page.getByTestId('coming-soon');
    await expect(soon.getByRole('heading', { level: 1 })).toHaveText(
      `${item.title} is not ready yet`,
    );
    await expect(soon).toContainText('come back later, or leave a comment on GitHub issues');
    await expect(soon.getByRole('link', { name: 'Suggest this on GitHub' })).toHaveAttribute(
      'href',
      /^https:\/\/github\.com\/daz2048\/studyfox\/issues\/new\?/,
    );
    await expect(soon.getByRole('link', { name: 'See all issues' })).toHaveAttribute(
      'href',
      'https://github.com/daz2048/studyfox/issues',
    );
    await soon.getByRole('link', { name: 'Back to Home' }).click();
    await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  });
}

test('Public decks is a real page, not a placeholder', async ({ page }) => {
  await page.goto('/');
  await mainNav(page).getByRole('link', { name: 'Public decks', exact: true }).click();
  await expect(page).toHaveURL(/\/public-decks$/);
  await expect(page.getByRole('heading', { name: 'Public decks', level: 1 })).toBeVisible();
  await expect(page.getByTestId('coming-soon')).toHaveCount(0);
});

test('an unknown in-progress address still gets the page, not a blank screen', async ({ page }) => {
  await page.goto('/coming-soon/something-new');
  await expect(page.getByTestId('coming-soon').getByRole('heading', { level: 1 })).toHaveText(
    'Something new is not ready yet',
  );
});

test('the sidebar Add buttons open the new deck dialog once', async ({ page }) => {
  await page.goto('/');
  await mainNav(page).locator('xpath=..').getByRole('link', { name: 'Add', exact: true }).click();
  await expect(page).toHaveURL(/\/decks$/);
  await expect(page.getByRole('dialog', { name: 'New deck' })).toBeVisible();
  await page
    .getByRole('dialog', { name: 'New deck' })
    .getByRole('button', { name: 'Cancel' })
    .click();
  await page.reload();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Home: import a file, jump back in, search from the prompt, and open a deck from the sidebar', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('home-import-input').setInputFiles(FIXTURE_PATH);
  const dialog = page.getByRole('dialog', { name: 'Import bundle' });
  await expect(dialog.getByTestId('import-counts')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(dialog).toBeHidden();

  const jump = page.getByRole('region', { name: 'Jump back in' });
  await expect(jump.getByRole('link', { name: /^Resume / })).toHaveCount(3);
  await expect(jump.getByRole('link', { name: 'Resume Alpha facts' })).toBeVisible();

  await page.getByLabel('Search your decks and cards').fill('Alpha');
  await page.getByLabel('Search your decks and cards').press('Enter');
  await expect(page).toHaveURL(/\/search\?q=Alpha/);
  await expect(page.getByText(/\d+ results?/)).toBeVisible();

  const folder = fixtureBundle.folders[0]?.name ?? '';
  await page.getByRole('button', { name: folder, exact: true }).click();
  await expect(page.getByRole('button', { name: folder, exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await page.locator('#sidebar').getByRole('link', { name: 'Alpha facts' }).click();
  await expect(page.getByTestId('card-row')).toHaveCount(12);
});

test('on a phone the sidebar is behind a menu button and closes after navigating', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Open menu' });
  await expect(page.locator('#sidebar')).toBeHidden();
  await menu.click();
  await expect(page.locator('#sidebar')).toBeVisible();
  await mainNav(page).getByRole('link', { name: 'My decks' }).click();
  await expect(page).toHaveURL(/\/decks$/);
  await expect(page.locator('#sidebar')).toBeHidden();
  await menu.click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#sidebar')).toBeHidden();
});

test('importing still works through the dialog from Settings', async ({ page }) => {
  await importBundleThroughUi(page);
  await page.goto('/decks');
  await expect(page.getByTestId('deck-card')).toHaveCount(2);
});

test('a backup reminder can be postponed for three days, including after reload', async ({
  page,
}) => {
  await page.clock.install();
  await importOwnCardsThroughUi(page, test.info().outputPath('own-cards.json'));
  const banner = page.getByTestId('backup-banner');
  await expect(banner).toBeVisible();
  await banner.getByRole('button', { name: 'Remind me in 3 days' }).click();
  await expect(banner).toBeHidden();
  await page.reload();
  await expect(page.getByTestId('count-cards')).toHaveText('30');
  await expect(banner).toBeHidden();

  await page.clock.fastForward(3 * 24 * 60 * 60 * 1000 - 60_000);
  await expect(banner).toBeHidden();
  await page.clock.fastForward(60_000);
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('You have never backed up.');
});

test('the sound button loads and loops the Opus track on demand and switches on restart', async ({
  page,
  context,
}) => {
  // Muted before playing: the browser still loads and decodes the file, so the CSP and the asset are checked silently.
  await context.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.muted = true;
      (window as unknown as { soundElement: HTMLMediaElement }).soundElement = this;
      return play.call(this);
    };
  });
  const soundRequests: string[] = [];
  page.on('request', (request) => {
    if (
      request.resourceType() === 'media' &&
      /\.(mp3|opus)$/.test(new URL(request.url()).pathname)
    ) {
      soundRequests.push(request.url());
    }
  });
  await page.goto('/');
  const button = page.getByTestId('sound-toggle');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(soundRequests).toEqual([]);
  // Select music, the second of four tracks in filename order.
  await page.evaluate(() => {
    Math.random = () => 0.375;
  });
  const musicResponse = page.waitForResponse((response) =>
    /\/music(?:-[^/]+)?\.opus$/.test(new URL(response.url()).pathname),
  );
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveAccessibleName('Stop the background sound');
  await expect(button).toHaveAttribute('data-track', 'music.opus');
  const response = await musicResponse;
  expect(response.ok()).toBe(true);
  expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { soundElement?: HTMLMediaElement }).soundElement?.currentTime ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { soundElement?: HTMLMediaElement }).soundElement?.duration ?? 0,
      ),
    )
    .toBeGreaterThan(1);
  await page.evaluate(() => {
    const audio = (window as unknown as { soundElement: HTMLMediaElement }).soundElement;
    audio.currentTime = audio.duration - 0.25;
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { soundElement?: HTMLMediaElement }).soundElement?.currentTime ??
          Infinity,
      ),
    )
    .toBeLessThan(3);
  await expect(button).toHaveAttribute('data-track', 'music.opus');
  expect(
    await page.evaluate(
      () => (window as unknown as { soundElement: HTMLMediaElement }).soundElement.paused,
    ),
  ).toBe(false);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(
    await page.evaluate(
      () => (window as unknown as { soundElement?: HTMLMediaElement }).soundElement?.paused,
    ),
  ).toBe(true);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveAttribute('data-track', /^(white|pink|brown)-noise\.mp3$/);
});
