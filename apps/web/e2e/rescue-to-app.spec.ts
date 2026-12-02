import { execFile } from 'node:child_process';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import type { ExportBundle } from '@julia-studyfox/core';
import { expect, test } from './support/test.ts';
import { importBundleThroughUi, readCounts } from './support/app.ts';

const run = promisify(execFile);
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const exporter = join(repo, 'tools/gizmo-export');
const csv = join(exporter, 'fixtures/sample-cards.csv');

test('the exporter CLI produces a verified synthetic bundle that the app imports', async ({
  page,
}) => {
  const temp = test.info().outputPath('rescue');
  const privateData = join(temp, 'data');
  const bundle = join(temp, 'cards.bundle.json');
  await mkdir(privateData, { recursive: true });
  const env = { ...process.env, DAZ_GIZMO_DATA: privateData };

  await run('npm', ['run', 'cli', '--', 'normalize', '--csv', csv, '--out', bundle], {
    cwd: exporter,
    env,
  });
  await run('npm', ['run', 'cli', '--', 'verify', '--bundle', bundle], {
    cwd: exporter,
    env,
  });

  const prepared = JSON.parse(await readFile(bundle, 'utf8')) as ExportBundle;
  expect(prepared.cards.length).toBeGreaterThan(0);
  expect(prepared.decks.length).toBeGreaterThan(0);

  await importBundleThroughUi(page, bundle);
  const counts = await readCounts(page);
  expect(counts.cards).toBe(prepared.cards.length);
  expect(counts.decks).toBe(prepared.decks.length);
});
