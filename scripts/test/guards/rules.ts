import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitFiles, readText, stripComments, type Check } from './common.ts';

/**
 * Private data that must never be tracked ([AGENTS.md](../../../AGENTS.md) "Privacy and safety"). The repository is
 * public, so personal backups and exports (your cards and study history) and Gizmo-derived deck snapshots stay on
 * your machine: only the placeholder files below may be tracked in those folders.
 */
const PRIVATE_PREFIXES = [
  'data/raw/',
  'data/media/',
  'data/pdf/',
  'data/.browser-profile/',
  'data/.run/',
  'data/bundles/',
  'data/backups/',
  'imports_gizmo_ai/',
  '.smoke/',
];
const ALLOWED_PLACEHOLDERS = new Set([
  'data/bundles/.gitkeep',
  'data/backups/.gitkeep',
  'imports_gizmo_ai/README.md',
  'imports_gizmo_ai/readme.md',
]);

export function forbiddenPaths(files: string[]): string[] {
  return files
    .filter(
      (f) =>
        (PRIVATE_PREFIXES.some((p) => f.startsWith(p)) && !ALLOWED_PLACEHOLDERS.has(f)) ||
        /(^|\/)\.env(\.(?!example$)[^/]*)?$/.test(f),
    )
    .map((f) => `tracked private path: ${f} (git rm --cached it; see .gitignore)`);
}

export const privacyPaths: Check = (root) => forbiddenPaths(gitFiles(root));

const SECRET_PATTERNS: [string, RegExp][] = [
  ['jwt', /eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}/],
  ['bearer token', /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/],
  ['cookie header', /\b(?:Set-)?Cookie\s*:\s*[\w.-]+=[^\s;]{8,}/i],
  ['authorization header value', /\bauthorization['"]?\s*[:=]\s*['"][^'"\s]{16,}['"]/i],
  ['private key', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['aws access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['github token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{20,})\b/],
  ['api key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['browser storage state', /"cookies"\s*:\s*\[\s*\{/],
];

/** Put this marker on the line, or the line above it, to allow an obviously synthetic test value. */
export const ALLOW_MARKER = 'guard:allow-secret';

export function secretFindings(file: string, text: string): string[] {
  const lines = text.split('\n');
  const found: string[] = [];
  lines.forEach((line, index) => {
    if (line.includes(ALLOW_MARKER) || (lines[index - 1] ?? '').includes(ALLOW_MARKER)) return;
    for (const [kind, pattern] of SECRET_PATTERNS) {
      if (pattern.test(line)) found.push(`${file}:${index + 1}: looks like a ${kind}`);
    }
  });
  return found;
}

export const secrets: Check = (root) =>
  gitFiles(root, true).flatMap((file) => {
    const text = readText(root, file);
    return text === undefined ? [] : secretFindings(file, text);
  });

const NETWORK_PATTERNS: [string, RegExp][] = [
  ['fetch', /\bfetch\b/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['remote import', /\bimport\s*\(\s*['"`]https?:/],
];
const NETWORK_ROOTS = ['apps/web/src/', 'packages/core/src/'];
const DEV_SERVICE_NETWORK_FILE = 'apps/web/src/features/service/useDevService.ts';
const DEV_SERVICE_NETWORK_MARKER = 'guard:allow-dev-service';

export function networkFindings(file: string, source: string): string[] {
  const original = source.split('\n');
  const code = stripComments(source).split('\n');
  return code.flatMap((line, index) => {
    const markedForDevService =
      file === DEV_SERVICE_NETWORK_FILE &&
      (original[index]?.includes(DEV_SERVICE_NETWORK_MARKER) ||
        original[index - 1]?.includes(DEV_SERVICE_NETWORK_MARKER));
    return markedForDevService
      ? []
      : NETWORK_PATTERNS.filter(([, pattern]) => pattern.test(line)).map(
          ([kind]) => `${file}:${index + 1}: ${kind} (the app makes no network calls)`,
        );
  });
}

export const noNetworkSrc: Check = (root) =>
  gitFiles(root, true)
    .filter((f) => NETWORK_ROOTS.some((r) => f.startsWith(r)) && /\.(ts|tsx|js|jsx)$/.test(f))
    .flatMap((file) => networkFindings(file, readText(root, file) ?? ''));

export const NODE_MAJOR_FILE = '.nvmrc';

export const preflight: Check = (root) => {
  const problems: string[] = [];
  const wanted = readFileSync(join(root, NODE_MAJOR_FILE), 'utf8')
    .trim()
    .replace(/^v/, '')
    .split('.')[0];
  const actual = process.versions.node.split('.')[0];
  if (wanted !== actual) {
    problems.push(
      `Node ${wanted} is required (.nvmrc), running ${process.versions.node}: run nvm use`,
    );
  }
  if (!existsSync(join(root, 'node_modules', '@julia-studyfox', 'core'))) {
    problems.push('dependencies are not installed: run npm install');
  }
  return problems;
};
