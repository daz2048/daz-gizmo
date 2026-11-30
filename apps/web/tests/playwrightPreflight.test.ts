import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertPlaywrightBrowsers, missingPlaywrightBrowsers } from '../playwright.preflight.ts';

const fixtures: string[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture, { recursive: true, force: true });
});

function browserAt(path: string) {
  return { executablePath: () => path };
}

describe('Playwright browser preflight', () => {
  it('reports only browser builds that are absent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'julia-studyfox-browser-preflight-'));
    fixtures.push(dir);
    const installed = join(dir, 'installed');
    writeFileSync(installed, '');

    expect(
      missingPlaywrightBrowsers([
        ['Chromium', browserAt(installed)],
        ['Firefox', browserAt(join(dir, 'missing'))],
      ]),
    ).toEqual(['Firefox']);
  });

  it('directs a cross-browser failure to bootstrap --cross', () => {
    const dir = mkdtempSync(join(tmpdir(), 'julia-studyfox-browser-preflight-'));
    fixtures.push(dir);
    mkdirSync(join(dir, 'chromium'));
    expect(() =>
      assertPlaywrightBrowsers(
        [
          ['Chromium', browserAt(join(dir, 'chromium', 'binary'))],
          ['Firefox', browserAt(join(dir, 'firefox'))],
          ['WebKit', browserAt(join(dir, 'webkit'))],
        ],
        true,
      ),
    ).toThrow('./bootstrap --cross');
  });
});
