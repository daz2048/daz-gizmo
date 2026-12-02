import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { type Check } from './common.ts';

const DIST = 'apps/web/dist';
const BASELINE_FILE = 'scripts/test/baselines.json';

function distFiles(root: string, dir = join(root, DIST)): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? distFiles(root, path) : [path];
  });
}

/**
 * Hosts that appear only as inert text in the built app: XML/schema namespaces, search metadata,
 * and URLs inside library error messages and schema metadata (React, React Router, react-i18next, Dexie, zod).
 * The Studyfox Pages origin appears in canonical/Open Graph/structured data, and is not fetched.
 * Reviewed on 2026-12-02.
 * A new host means new code reaches for the network, or a dependency started to: look before adding it.
 */
export const ALLOWED_HOSTS = [
  'www.w3.org',
  'schema.org',
  'react.dev',
  'reactrouter.com',
  'react.i18next.com',
  'github.com',
  'daz2048.github.io',
  'tinyurl.com',
  'bit.ly',
  'json-schema.org',
  'localhost',
  // The opt-in weather client and its attribution links (ADR 0008). Nothing else may reach these hosts.
  'api.open-meteo.com',
  'geocoding-api.open-meteo.com',
  'ipwho.is',
  'open-meteo.com',
  'creativecommons.org',
];

export function remoteHosts(text: string): string[] {
  const hosts = new Set<string>();
  for (const match of text.matchAll(/\bhttps?:\/\/([a-z0-9.-]+\.[a-z]{2,}|localhost)\b/gi)) {
    hosts.add((match[1] as string).toLowerCase());
  }
  return [...hosts].filter((h) => !ALLOWED_HOSTS.includes(h));
}

export const noNetworkDist: Check = (root) => {
  const files = distFiles(root).filter((f) => /\.(js|css|html)$/.test(f));
  if (files.length === 0) return [`${DIST} has no built files: run npm run build first`];
  return files.flatMap((file) =>
    remoteHosts(readFileSync(file, 'utf8')).map(
      (host) => `${relative(root, file)}: references remote host ${host}`,
    ),
  );
};

export interface SizeBaseline {
  distJsCssBytes: number;
  tolerancePercent: number;
}

export function distSize(root: string): number {
  return distFiles(root)
    .filter((f) => /\.(js|css)$/.test(f))
    .reduce((sum, f) => sum + statSync(f).size, 0);
}

export function sizeFindings(actual: number, baseline: SizeBaseline): string[] {
  const limit = Math.round(baseline.distJsCssBytes * (1 + baseline.tolerancePercent / 100));
  if (actual <= limit) return [];
  return [
    `dist JS+CSS is ${actual} bytes, over the limit ${limit} (baseline ${baseline.distJsCssBytes} + ${baseline.tolerancePercent}%). ` +
      `If the growth is intended, run: npx tsx scripts/test/guard.ts bundle-size --update`,
  ];
}

export const bundleSize: Check = (root) => {
  const actual = distSize(root);
  if (actual === 0) return [`${DIST} has no built JS or CSS: run npm run build first`];
  if (!existsSync(join(root, BASELINE_FILE))) {
    return [`${BASELINE_FILE} is missing: run npx tsx scripts/test/guard.ts bundle-size --update`];
  }
  const baseline = JSON.parse(readFileSync(join(root, BASELINE_FILE), 'utf8')) as SizeBaseline;
  return sizeFindings(actual, baseline);
};

/** Records the current size as the new baseline; a deliberate, reviewable change. */
export function updateSizeBaseline(root: string): number {
  const path = join(root, BASELINE_FILE);
  const previous = existsSync(path)
    ? (JSON.parse(readFileSync(path, 'utf8')) as SizeBaseline)
    : { distJsCssBytes: 0, tolerancePercent: 15 };
  const size = distSize(root);
  writeFileSync(path, `${JSON.stringify({ ...previous, distJsCssBytes: size }, null, 2)}\n`);
  return size;
}
