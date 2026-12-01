import { test as base, expect } from '@playwright/test';

export { expect };

export interface HarnessOptions {
  /**
   * Keep the browser's real File System Access pickers. Off by default: headless browsers cannot
   * drive them, so the app is exercised through its download fallback, like Firefox and Safari.
   */
  fsAccess: boolean;
  /** Console errors and page errors matching one of these are expected in this test. */
  allowedProblems: RegExp[];
  /**
   * Keep the app's default of live weather on. Off by default here: it would ask ipwho.is and Open-Meteo on the first
   * visit, so only specs that answer those hosts themselves (`weather.spec.ts`) turn it on.
   */
  liveWeather: boolean;
}

/**
 * Every spec imports `test` from here. Two guards run on every test, whatever it asserts:
 * - **console guard:** an uncaught page error or a `console.error` fails the test;
 * - **network guard:** a request to any origin but the app's own is aborted and fails the test.
 *   AGENTS.md: the app makes no network calls, so a spec can never rely on one.
 * Each test also gets a fresh browser context, so IndexedDB never leaks between tests.
 */
export const test = base.extend<HarnessOptions & { guards: void }>({
  fsAccess: [false, { option: true }],
  allowedProblems: [[], { option: true }],
  liveWeather: [false, { option: true }],

  guards: [
    async ({ page, context, baseURL, fsAccess, allowedProblems, liveWeather }, use) => {
      const appOrigin = new URL(baseURL ?? 'http://localhost').origin;
      const consoleProblems: string[] = [];
      const networkProblems: string[] = [];
      const allowed = (text: string) => allowedProblems.some((pattern) => pattern.test(text));

      page.on('pageerror', (error) => {
        const text = `pageerror: ${error.message}`;
        if (!allowed(text)) consoleProblems.push(text);
      });
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = `console: ${message.text()}`;
        if (!allowed(text)) consoleProblems.push(text);
      });

      await context.route('**/*', (route) => {
        const url = route.request().url();
        if (new URL(url).origin === appOrigin) return route.continue();
        networkProblems.push(`${route.request().method()} ${url}`);
        return route.abort('blockedbyclient');
      });

      if (!fsAccess) {
        await context.addInitScript(() => {
          Reflect.deleteProperty(window, 'showSaveFilePicker');
          Reflect.deleteProperty(window, 'showDirectoryPicker');
        });
      }

      if (!liveWeather) {
        // Only when nothing is saved yet, so a spec that changes the appearance keeps its choice across reloads.
        await context.addInitScript(() => {
          const key = 'julia-studyfox.appearance';
          if (localStorage.getItem(key) === null) {
            localStorage.setItem(key, JSON.stringify({ version: 2, liveWeather: false }));
          }
        });
      }

      await use();

      expect(networkProblems, 'requests to another origin').toEqual([]);
      expect(consoleProblems, 'console and page errors').toEqual([]);
    },
    { auto: true },
  ],
});
