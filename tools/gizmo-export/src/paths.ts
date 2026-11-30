import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CliError } from './errors.ts';

export interface DataPaths {
  repoRoot: string;
  dataDir: string;
  /** Playwright persistent profile = live session cookies. Treat as a secret. */
  profileDir: string;
  rawDir: string;
  reconRawDir: string;
  mediaDir: string;
  mediaIndexFile: string;
  configFile: string;
  bundlesDir: string;
  /** Public, deck-owned source snapshots and generated catalog bundles. */
  importsDir: string;
  /** Tracked, shapes-only recon notes. */
  reconDocFile: string;
}

const RUN_ID = /^\d{8}-\d{6}$/;

function hasWorkspaces(packageJson: string): boolean {
  try {
    const parsed: unknown = JSON.parse(readFileSync(packageJson, 'utf8'));
    return typeof parsed === 'object' && parsed !== null && 'workspaces' in parsed;
  } catch {
    return false;
  }
}

/** Walks up from `start` to the package.json that declares npm workspaces. */
export function findRepoRoot(start: string = dirname(fileURLToPath(import.meta.url))): string {
  let dir = resolve(start);
  for (;;) {
    const candidate = join(dir, 'package.json');
    if (existsSync(candidate) && hasWorkspaces(candidate)) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`Repo root not found above ${start}`);
    dir = parent;
  }
}

export function dataPathsFor(repoRoot: string, dataDir: string): DataPaths {
  return {
    repoRoot,
    dataDir,
    profileDir: join(dataDir, '.browser-profile'),
    rawDir: join(dataDir, 'raw'),
    reconRawDir: join(dataDir, 'raw', 'recon'),
    mediaDir: join(dataDir, 'media'),
    mediaIndexFile: join(dataDir, 'media', 'index.json'),
    configFile: join(dataDir, '.run', 'config.json'),
    bundlesDir: join(dataDir, 'bundles'),
    importsDir: join(repoRoot, 'imports_gizmo_ai'),
    reconDocFile: join(repoRoot, 'docs', 'recon', 'network-shapes.md'),
  };
}

/** `DAZ_GIZMO_DATA` overrides the default `<repo>/data`. */
export function resolveDataPaths(env: NodeJS.ProcessEnv = process.env, start?: string): DataPaths {
  const repoRoot = findRepoRoot(start);
  const override = env['DAZ_GIZMO_DATA'];
  return dataPathsFor(repoRoot, override ? resolve(override) : join(repoRoot, 'data'));
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

/** UTC timestamp id, sortable as text: `20260101-120000`. */
export function newRunId(now: Date = new Date()): string {
  return (
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  );
}

/** `yyyymmdd` (UTC) for bundle file names. */
export function dateStamp(epochMs: number): string {
  return newRunId(new Date(epochMs)).slice(0, 8);
}

export async function ensureDir(dir: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  return dir;
}

export async function listRunIds(paths: DataPaths): Promise<string[]> {
  try {
    const entries = await readdir(paths.rawDir, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && RUN_ID.test(e.name))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

/** Accepts a run id or `latest`. */
export async function resolveRunId(paths: DataPaths, arg: string): Promise<string> {
  if (arg !== 'latest') {
    if (!RUN_ID.test(arg)) throw new CliError(`Invalid run id "${arg}" (expected yyyymmdd-hhmmss)`);
    return arg;
  }
  const runs = await listRunIds(paths);
  const last = runs[runs.length - 1];
  if (!last) throw new CliError(`No raw runs found in ${paths.rawDir}. Run "extract" first.`);
  return last;
}
