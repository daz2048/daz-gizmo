import type { Page } from '@playwright/test';
import { expect, test } from './support/test.ts';

const CORS = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };

/**
 * Answers the three hosts the app may use (ADR 0008) and records every request to them. Any other host still reaches
 * the harness guard in `support/test.ts`, which fails the test, so a fourth host cannot slip in. Live weather is on by
 * default in the app; the harness switches it off unless a spec asks for `liveWeather`.
 */
async function mockWeatherHosts(page: Page, code = 61) {
  const requests: string[] = [];
  const json = (body: unknown) => ({ status: 200, headers: CORS, body: JSON.stringify(body) });
  await page.route('https://api.open-meteo.com/**', (route) => {
    requests.push(route.request().url());
    const now = Math.floor(Date.now() / 1000);
    return route.fulfill(
      json({
        current: { time: now, weather_code: code, is_day: 1, temperature_2m: 7.6 },
        daily: { sunrise: [now - 6 * 3600], sunset: [now + 6 * 3600] },
        hourly: { time: [now - 600], precipitation_probability: [80] },
      }),
    );
  });
  await page.route('https://geocoding-api.open-meteo.com/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill(
      json({
        results: [
          {
            name: 'Warsaw',
            admin1: 'Masovian',
            country: 'Poland',
            latitude: 52.2297,
            longitude: 21.0122,
          },
        ],
      }),
    );
  });
  await page.route('https://ipwho.is/**', (route) => {
    requests.push(route.request().url());
    return route.fulfill(
      json({
        success: true,
        city: 'Leeds',
        country: 'United Kingdom',
        latitude: 53.8008,
        longitude: -1.5491,
      }),
    );
  });
  return requests;
}

test('with live weather switched off, browsing the app makes no outside request @core', async ({
  page,
}) => {
  const requests = await mockWeatherHosts(page);
  await page.goto('/');
  await page.goto('/settings');
  await expect(page.getByRole('button', { name: 'Turn on live weather' })).toBeVisible();
  expect(requests).toEqual([]);
});

test.describe('on by default', () => {
  test.use({ liveWeather: true });
  test('a first visit finds the approximate place once and Home shows its weather @core', async ({
    page,
  }) => {
    const requests = await mockWeatherHosts(page, 61);
    await page.goto('/');
    const chip = page.getByTestId('weather-chip');
    await expect(chip).toContainText('Leeds, United Kingdom');
    await expect(chip).toContainText('8 °C · Rain this hour: 80%');
    await expect(page.locator('html')).toHaveAttribute('data-background', 'scenery');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'rain');

    await page.reload();
    await expect(chip).toContainText('Leeds, United Kingdom');
    expect(requests.filter((url) => url.includes('ipwho.is'))).toHaveLength(1);
    expect(requests.filter((url) => url.startsWith('https://api.open-meteo.com/'))).toHaveLength(1);
  });
});

test('a typed city turns live weather on, drives the scenery and is remembered @core', async ({
  page,
}) => {
  const requests = await mockWeatherHosts(page, 61);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Scenery' }).check({ force: true });
  await page.getByRole('button', { name: 'Turn on live weather' }).click();
  await expect(page.getByTestId('weather-consent')).toContainText('ipwho.is');
  expect(requests).toEqual([]);

  await page.getByLabel('City').fill('Warsaw');
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByRole('button', { name: 'Warsaw, Masovian, Poland' }).click();

  await expect(page.locator('html')).toHaveAttribute('data-scene', 'rain');
  await expect(page.getByTestId('weather-status')).toContainText(
    'Rain, 8 °C in Warsaw, Masovian, Poland',
  );
  await expect(page.getByTestId('scenery-following')).toBeVisible();
  const forecasts = () => requests.filter((url) => url.startsWith('https://api.open-meteo.com/'));
  expect(forecasts()).toHaveLength(1);
  expect(forecasts()[0]).toContain('latitude=52.23');
  expect(requests.some((url) => url.includes('ipwho.is'))).toBe(false);

  // Home shows a small chip that opens these settings
  await page.getByRole('link', { name: 'Home', exact: true }).first().click();
  const chip = page.getByTestId('weather-chip');
  await expect(chip).toContainText('Warsaw, Masovian, Poland');
  await expect(chip).toContainText('8 °C');
  await expect(chip).toContainText('Rain this hour: 80%');
  await chip.click();
  await expect(page).toHaveURL(/\/settings#weather-heading$/);

  // a reload shows the scene from the saved answer without asking again
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'rain');
  expect(forecasts()).toHaveLength(1);

  await page.getByRole('button', { name: 'Forget my location' }).click();
  await expect(page.getByRole('button', { name: 'Turn on live weather' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-scene', 'rain');
});

test('the approximate location asks ipwho.is once, after a choice @core', async ({ page }) => {
  const requests = await mockWeatherHosts(page, 71);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Scenery' }).check({ force: true });
  await page.getByRole('button', { name: 'Turn on live weather' }).click();
  await page.getByRole('button', { name: 'Use my approximate location' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'snow');
  await expect(page.getByTestId('weather-status')).toContainText('Leeds, United Kingdom');
  expect(requests.filter((url) => url.includes('ipwho.is'))).toHaveLength(1);
});

// The browser logs the failed request itself; that is the behaviour under test.
test.describe('provider failure', () => {
  test.use({ allowedProblems: [/status of 500/] });
  test('when the weather cannot be loaded the scenery keeps the scene you picked @core', async ({
    page,
  }) => {
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({ status: 500, headers: CORS, body: '{}' }),
    );
    await page.route('https://geocoding-api.open-meteo.com/**', (route) =>
      route.fulfill({
        status: 200,
        headers: CORS,
        body: JSON.stringify({
          results: [{ name: 'Warsaw', country: 'Poland', latitude: 52.23, longitude: 21.01 }],
        }),
      }),
    );
    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Scenery' }).check({ force: true });
    await page.getByRole('radio', { name: 'Snow' }).check({ force: true });
    await page.getByRole('button', { name: 'Turn on live weather' }).click();
    await page.getByLabel('City').fill('Warsaw');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.getByRole('button', { name: 'Warsaw, Poland' }).click();
    await expect(page.getByTestId('weather-status')).toContainText('unavailable');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'snow');
  });
});
