import { parseBundle, checkBundleIntegrity } from '@julia-studyfox/core';
import { scanForLeaks } from '../../../tools/gizmo-export/src/redact.ts';
import { gitFiles, readText, type Check } from './common.ts';

/** Leak kinds that cannot occur in honest card content; ids and hashes are long hex by design. */
const BLOCKING_LEAKS = ['jwt', 'bearer-token'];

export function bundleProblems(file: string, text: string): string[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [`${file}: not valid JSON`];
  }
  const parsed = parseBundle(json);
  if (!parsed.ok) return parsed.errors.map((e) => `${file}: ${e}`);
  const problems = checkBundleIntegrity(parsed.value).errors.map((e) => `${file}: ${e}`);
  for (const kind of scanForLeaks(text)) {
    if (BLOCKING_LEAKS.includes(kind)) problems.push(`${file}: contains a ${kind}`);
  }
  return problems;
}

export const dataValid: Check = (root) =>
  gitFiles(root, true)
    .filter((f) => /^data\/(bundles|backups)\/[^/]+\.json$/.test(f))
    .flatMap((file) => bundleProblems(file, readText(root, file) ?? ''));
