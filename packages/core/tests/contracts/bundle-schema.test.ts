/// <reference types="node" />
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  BUNDLE_VERSION,
  checkBundleIntegrity,
  ExportBundleSchema,
  parseBundle,
} from '../../src/index.ts';

/**
 * The ExportBundle schema is the contract between the exporter and the app and the app's backup
 * format (AGENTS.md). Changing it needs a version bump and a migration, which this test enforces:
 *   - the JSON Schema of the current version must equal its committed snapshot;
 *   - every older version must have a fixture that upgrades, parses and passes the integrity check.
 * Refresh the snapshot only after bumping BUNDLE_VERSION, then format it:
 * UPDATE_CONTRACTS=1 npm test -w @julia-studyfox/core && npx prettier --write packages/core/tests/contracts
 */
const here = dirname(fileURLToPath(import.meta.url));
const snapshotPath = join(here, 'schemas', `bundle-v${BUNDLE_VERSION}.json`);
const fixturePath = (version: number) => join(here, 'versions', `bundle-v${version}.json`);

const currentSchema = () => z.toJSONSchema(ExportBundleSchema, { io: 'input' });

describe('bundle schema contract', () => {
  it('matches the committed snapshot for the current BUNDLE_VERSION', () => {
    if (process.env['UPDATE_CONTRACTS'] === '1') {
      mkdirSync(dirname(snapshotPath), { recursive: true });
      writeFileSync(snapshotPath, `${JSON.stringify(currentSchema(), null, 2)}\n`);
    }
    expect(
      existsSync(snapshotPath),
      `no snapshot for version ${BUNDLE_VERSION}: add a fixture for version ${BUNDLE_VERSION - 1}, then run UPDATE_CONTRACTS=1`,
    ).toBe(true);
    expect(
      currentSchema(),
      'The ExportBundle schema changed without a version bump. Bump BUNDLE_VERSION, add a step to ' +
        'migrateBundle, add a fixture for the previous version, and refresh the snapshot ' +
        '(UPDATE_CONTRACTS=1). Never edit an existing snapshot.',
    ).toEqual(JSON.parse(readFileSync(snapshotPath, 'utf8')));
  });

  it('has a fixture for every older version, and each upgrades to the current one', () => {
    const reference = fixtureBundle(1);
    for (let version = 1; version < BUNDLE_VERSION; version += 1) {
      expect(
        existsSync(fixturePath(version)),
        `missing fixture for bundle version ${version}`,
      ).toBe(true);
      const raw = fixtureBundle(version);
      expect(raw['version']).toBe(version);

      const parsed = parseBundle(raw);
      expect(parsed.ok, JSON.stringify(parsed)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.value.version).toBe(BUNDLE_VERSION);
      expect(checkBundleIntegrity(parsed.value).errors).toEqual([]);

      // Upgrading must not change the user's data: every fixture holds the same synthetic content.
      expect(parsed.value.cards).toEqual(parseOk(reference).cards);
      expect(parsed.value.schedule).toEqual(parseOk(reference).schedule);
      expect(parsed.value.reviewLogs).toEqual(parseOk(reference).reviewLogs);
    }
  });

  it('has no fixture newer than the current version', () => {
    expect(existsSync(fixturePath(BUNDLE_VERSION + 1))).toBe(false);
    expect(parseBundle({ ...fixtureBundle(1), version: BUNDLE_VERSION + 1 }).ok).toBe(false);
  });
});

function fixtureBundle(version: number): Record<string, unknown> {
  return JSON.parse(readFileSync(fixturePath(version), 'utf8')) as Record<string, unknown>;
}

function parseOk(raw: unknown) {
  const parsed = parseBundle(raw);
  if (!parsed.ok) throw new Error(parsed.errors.join('; '));
  return parsed.value;
}
