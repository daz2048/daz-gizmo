import { chromium, defineConfig, devices, firefox, webkit } from '@playwright/test';
import { assertPlaywrightBrowsers } from './playwright.preflight.ts';

/**
 * `E2E_TARGET=preview` serves the production build with `vite preview` on port 4173, the artifact that ships.
 * The default is the dev server on port 5173, the fixed origin the app uses day to day.
 * Specs tagged `@mobile` run only in the `mobile` project (a Pixel 7: small touch screen, coarse pointer); every other
 * spec runs in the desktop `chromium` project.
 * `E2E_BROWSERS=cross` adds Firefox and WebKit, which run only specs tagged `@core` (install them first with
 * `./bootstrap --cross`); they exercise the download fallback, since neither has the
 * File System Access API.
 */
const preview = process.env['E2E_TARGET'] === 'preview';
const cross = process.env['E2E_BROWSERS'] === 'cross';
const requestedPort = Number(process.env['E2E_PORT']);
const port =
  Number.isInteger(requestedPort) && requestedPort > 0 ? requestedPort : preview ? 4173 : 5173;
const origin = `http://localhost:${port}`;

assertPlaywrightBrowsers(
  [
    ['Chromium', chromium],
    ...(cross
      ? ([
          ['Firefox', firefox],
          ['WebKit', webkit],
        ] as const)
      : []),
  ],
  cross,
);

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  // CI retries once and keeps an HTML report; a test that passes only on retry is flaky and gets fixed.
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: origin,
    acceptDownloads: true,
    // Page/context request routing cannot guard fetches handed to a controlling worker in WebKit.
    // The offline spec opts in explicitly.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', grepInvert: /@mobile/, use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', grep: /@mobile/, use: { ...devices['Pixel 7'] } },
    ...(cross
      ? [
          { name: 'firefox', grep: /@core/, use: { ...devices['Desktop Firefox'] } },
          { name: 'webkit', grep: /@core/, use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
  webServer: {
    command: preview
      ? `npm run build && npx vite preview --port ${port} --strictPort`
      : `npx vite --port ${port} --strictPort`,
    url: origin,
    // A server left over from another checkout would silently test old code; a preview is always rebuilt.
    reuseExistingServer: !preview && !process.env['CI'],
    timeout: 120_000,
  },
});
