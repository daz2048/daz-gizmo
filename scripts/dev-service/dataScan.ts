import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

export interface DataFileInfo {
  name: string;
  /** Short content hash: identifies a version of the file without exposing anything in it. */
  hash: string;
  size: number;
  mtimeMs: number;
  readable: boolean;
  /** Why the file could not be read as a bundle (never includes file content). */
  problem?: string;
  version?: number;
  source?: string;
  decks?: number;
  cards?: number;
}

const BUNDLE_SCHEMA_ID = 'daz-gizmo/bundle';

/**
 * Reads only the shape of a bundle or backup: version, source and how many decks and cards it holds.
 * Full validation stays in the app's import dialog; this exists to say "something new arrived".
 */
export function scanDataFile(absPath: string, name: string): DataFileInfo {
  const stats = statSync(absPath);
  const raw = readFileSync(absPath);
  const info: DataFileInfo = {
    name,
    hash: createHash('sha256').update(raw).digest('hex').slice(0, 12),
    size: stats.size,
    mtimeMs: stats.mtimeMs,
    readable: false,
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch {
    info.problem = raw.length === 0 ? 'file is empty (still being written?)' : 'not valid JSON';
    return info;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    info.problem = 'not a JSON object';
    return info;
  }
  const bundle = parsed as Record<string, unknown>;
  if (bundle['schema'] !== BUNDLE_SCHEMA_ID) {
    info.problem = 'not a julia-studyfox bundle';
    return info;
  }
  info.readable = true;
  if (typeof bundle['version'] === 'number') info.version = bundle['version'];
  if (typeof bundle['source'] === 'string') info.source = bundle['source'];
  info.decks = Array.isArray(bundle['decks']) ? bundle['decks'].length : 0;
  info.cards = Array.isArray(bundle['cards']) ? bundle['cards'].length : 0;
  return info;
}
