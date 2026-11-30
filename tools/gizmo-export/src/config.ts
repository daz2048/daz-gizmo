import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { DataPaths } from './paths.ts';

export const APP_HOST = 'app.gizmo.ai';

/** Everything Gizmo-specific lives here; it is discovered with `recon`, never hard-coded. */
export interface GizmoConfig {
  /** Hosts whose JSON responses are recorded. Add `app.gizmo.ai` if the API is same-origin. */
  apiHosts: string[];
  /** Hosts images may be downloaded from. */
  mediaHosts: string[];
  /** Unanchored regex tested against absolute link URLs on the deck list page. */
  deckLinkPattern?: string;
  /** Only used with `extract --mode auto --include-public`. */
  publicDeckLinkPattern?: string;
  /** The "My decks" page. Must be on app.gizmo.ai. */
  deckListUrl?: string;
  /** Relative path for a deck's materials page, discovered during recon. */
  deckMaterialsPath?: string;
  /** Relative path for a deck's direct-card page, discovered during recon. */
  deckCardsPath?: string;
  /** Regex for read-only material links discovered beneath deck pages. */
  materialLinkPattern?: string;
}

export const CONFIG_KEYS = [
  'apiHosts',
  'mediaHosts',
  'deckLinkPattern',
  'publicDeckLinkPattern',
  'deckListUrl',
  'deckMaterialsPath',
  'deckCardsPath',
  'materialLinkPattern',
] as const;
export type ConfigKey = (typeof CONFIG_KEYS)[number];

export const emptyConfig = (): GizmoConfig => ({ apiHosts: [], mediaHosts: [] });

/** Accepts `host`, `*.host` or a full URL and returns a bare lower-case hostname. */
export function normalizeHost(input: string): string {
  const trimmed = input.trim().toLowerCase();
  const host = /^[a-z][a-z0-9+.-]*:\/\//.test(trimmed) ? new URL(trimmed).hostname : trimmed;
  if (!/^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(host)) {
    throw new Error(`Invalid host "${input}" (use a bare hostname such as api.example.com)`);
  }
  return host;
}

function assertRegex(pattern: string, label: string): string {
  try {
    new RegExp(pattern);
  } catch {
    throw new Error(`${label} is not a valid regular expression: ${pattern}`);
  }
  return pattern;
}

function normalizeDeckListUrl(input: string): string {
  const url = new URL(input, `https://${APP_HOST}`);
  if (url.protocol !== 'https:' || url.hostname !== APP_HOST) {
    throw new Error(`deckListUrl must be an https://${APP_HOST} page (got ${url.origin})`);
  }
  return url.toString();
}

const uniq = (items: string[]) => [...new Set(items)];

function normalizeRelativePath(input: string): string {
  const path = input.trim().replace(/^\/+|\/+$/g, '');
  if (!path || /[?#]/.test(path) || path.split('/').includes('..')) {
    throw new Error(`Invalid relative deck path "${input}"`);
  }
  return path;
}

export function setConfigValue(config: GizmoConfig, key: ConfigKey, values: string[]): GizmoConfig {
  const next: GizmoConfig = { ...config };
  switch (key) {
    case 'apiHosts':
    case 'mediaHosts':
      next[key] = uniq(
        values
          .flatMap((v) => v.split(','))
          .filter(Boolean)
          .map(normalizeHost),
      );
      break;
    case 'deckLinkPattern':
    case 'publicDeckLinkPattern':
    case 'materialLinkPattern': {
      const [value] = values;
      if (value === undefined) delete next[key];
      else next[key] = assertRegex(value, key);
      break;
    }
    case 'deckListUrl': {
      const [value] = values;
      if (value === undefined) delete next.deckListUrl;
      else next.deckListUrl = normalizeDeckListUrl(value);
      break;
    }
    case 'deckMaterialsPath':
    case 'deckCardsPath': {
      const [value] = values;
      if (value === undefined) delete next[key];
      else next[key] = normalizeRelativePath(value);
      break;
    }
  }
  return next;
}

/** Validates a parsed config file; unknown keys are ignored, bad values throw. */
export function parseConfig(raw: unknown): GizmoConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('config must be a JSON object');
  }
  const record = raw as Record<string, unknown>;
  let config = emptyConfig();
  for (const key of CONFIG_KEYS) {
    const value = record[key];
    if (value === undefined) continue;
    const values = Array.isArray(value) ? value : [value];
    if (!values.every((v): v is string => typeof v === 'string')) {
      throw new Error(`config.${key} must be a string${key.endsWith('Hosts') ? ' array' : ''}`);
    }
    config = setConfigValue(config, key, values);
  }
  return config;
}

export async function loadConfig(paths: DataPaths): Promise<GizmoConfig> {
  let text: string;
  try {
    text = await readFile(paths.configFile, 'utf8');
  } catch {
    return emptyConfig();
  }
  return parseConfig(JSON.parse(text));
}

export async function saveConfig(paths: DataPaths, config: GizmoConfig): Promise<void> {
  await mkdir(dirname(paths.configFile), { recursive: true });
  const tmp = `${paths.configFile}.tmp`;
  await writeFile(tmp, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  await rename(tmp, paths.configFile);
}
