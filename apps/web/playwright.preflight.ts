import { existsSync } from 'node:fs';

export interface PlaywrightBrowser {
  executablePath(): string;
}

export function missingPlaywrightBrowsers(
  requested: ReadonlyArray<readonly [string, PlaywrightBrowser]>,
): string[] {
  return requested.flatMap(([name, browser]) =>
    existsSync(browser.executablePath()) ? [] : [name],
  );
}

export function assertPlaywrightBrowsers(
  requested: ReadonlyArray<readonly [string, PlaywrightBrowser]>,
  crossBrowser: boolean,
): void {
  const missing = missingPlaywrightBrowsers(requested);
  if (missing.length === 0) return;

  const command = crossBrowser ? './bootstrap --cross' : './bootstrap';
  throw new Error(
    `Playwright browser binaries are not installed (${missing.join(', ')}). From the repository root, run \`${command}\` and retry.`,
  );
}
