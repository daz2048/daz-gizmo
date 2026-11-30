import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  AREAS,
  SLOW_TESTS,
  VERIFY_STAGES,
  WORKSPACES,
  type Stage,
  type Workspace,
} from './inventory.ts';
import { ROOT } from './root.ts';

const FORMAT_EXT = /\.(ts|tsx|js|mjs|cjs|json|md|css|html|yml|yaml)$/;
const LINT_EXT = /\.(ts|tsx|js|mjs|cjs)$/;
const FAST: Pick<Stage, 'ci'> = { ci: [] };

export function workspaceOf(file: string): Workspace | undefined {
  return WORKSPACES.find((w) => file.startsWith(`${w.dir}/`));
}

const rel = (ws: Workspace, file: string) => file.slice(ws.dir.length + 1);

function slowExcludes(ws: Workspace): string[] {
  return SLOW_TESTS.filter((t) => t.startsWith(`${ws.dir}/`)).flatMap((t) => [
    '--exclude',
    rel(ws, t),
  ]);
}

/** Vitest runs from the workspace; the scripts suite has its own config and runs from the root. */
function vitest(ws: Workspace, args: string[]): Pick<Stage, 'command' | 'cwd'> {
  return ws.name === 'scripts'
    ? {
        command: [
          'vitest',
          ...args.slice(0, 1),
          '-c',
          'scripts/test/vitest.config.ts',
          ...args.slice(1),
        ],
      }
    : { command: ['vitest', ...args], cwd: ws.dir };
}

function relatedPath(ws: Workspace, file: string): string {
  return ws.name === 'scripts' ? file : rel(ws, file);
}

export function typecheckStage(ws: Workspace, prefix = 'fast'): Stage {
  return {
    id: `${prefix}.typecheck.${ws.name}`,
    title: `tsc --noEmit in ${ws.dir}`,
    command: ['tsc', '--noEmit', '-p', 'tsconfig.json'],
    cwd: ws.dir,
    tier: 'static',
    estimateSec: 2,
    ...FAST,
  };
}

/** Every unit test of one workspace, slow files and contracts included. */
export function workspaceTestStage(ws: Workspace, idPrefix = 'unit'): Stage {
  return {
    id: `${idPrefix}.${ws.name}`,
    title: `all unit tests in ${ws.dir}`,
    ...vitest(ws, ['run']),
    tier: 'unit',
    estimateSec: 3,
    ...FAST,
  };
}

/** What `npm run t` runs for these changed files: no build, no browser, nothing slow. */
export function fastStages(changed: string[], exists: (file: string) => boolean): Stage[] {
  if (changed.length === 0) return [];
  const present = changed.filter(exists);
  const stages: Stage[] = [];

  const format = present.filter((f) => FORMAT_EXT.test(f));
  if (format.length > 0) {
    stages.push({
      id: 'fast.format',
      title: 'prettier --check on changed files',
      command: ['prettier', '--check', '--ignore-unknown', ...format],
      tier: 'static',
      estimateSec: 1,
      ...FAST,
    });
  }
  const lint = present.filter((f) => LINT_EXT.test(f));
  if (lint.length > 0) {
    stages.push({
      id: 'fast.lint',
      title: 'eslint on changed files',
      command: ['eslint', '--no-warn-ignored', ...lint],
      tier: 'static',
      estimateSec: 2,
      ...FAST,
    });
  }

  // Every workspace imports core, and the shared tsconfig applies to all of them.
  const widens = changed.some(
    (f) => f.startsWith('packages/core/src/') || f === 'tsconfig.base.json',
  );
  const touched = new Set(changed.map(workspaceOf).filter((w): w is Workspace => w !== undefined));
  const affected = widens ? WORKSPACES : WORKSPACES.filter((w) => touched.has(w));
  for (const ws of affected) stages.push(typecheckStage(ws));

  for (const ws of affected.filter((w) => w.unit)) {
    if (widens) {
      stages.push({
        ...workspaceTestStage(ws, 'fast.unit'),
        command: [...workspaceTestStage(ws).command, ...slowExcludes(ws)],
      });
      continue;
    }
    const files = present.filter((f) => workspaceOf(f) === ws).map((f) => relatedPath(ws, f));
    const { command, cwd } = vitest(ws, [
      'related',
      '--run',
      '--passWithNoTests',
      ...slowExcludes(ws),
      ...files,
    ]);
    stages.push({
      id: `fast.unit.${ws.name}`,
      title: `unit tests related to the changed files in ${ws.dir}`,
      command,
      cwd,
      tier: 'unit',
      estimateSec: 3,
      ...FAST,
    });
  }

  if (changed.some((f) => f.endsWith('.md') || !exists(f))) {
    stages.push({
      ...(VERIFY_STAGES.find((s) => s.id === 'static.docs-links') as Stage),
      id: 'fast.docs-links',
    });
  }
  return stages;
}

export class AreaError extends Error {}

/** Resolves an area's unit entries to existing test files or directories. */
export function resolveAreaTests(
  entries: string[],
  exists: (path: string) => boolean = (p) => existsSync(join(ROOT, p)),
): string[] {
  return entries.map((entry) => {
    for (const candidate of [`${entry}.test.ts`, `${entry}.test.tsx`, entry]) {
      if (exists(candidate)) return candidate;
    }
    throw new AreaError(`area test not found: ${entry}`);
  });
}

function collectAreas(names: string[]): { own: Set<string>; extra: Set<string>; all: boolean } {
  const own = new Set<string>();
  const extra = new Set<string>();
  let all = false;
  for (const name of names) {
    const area = AREAS[name];
    if (!area)
      throw new AreaError(`unknown area "${name}". Areas: ${Object.keys(AREAS).join(', ')}`);
    own.add(name);
    for (const other of area.alsoRun ?? []) {
      if (other === '*') all = true;
      else extra.add(other);
    }
  }
  for (const name of own) extra.delete(name);
  return { own, extra, all };
}

export function areaStages(
  names: string[],
  options: { e2e: boolean; exists?: (path: string) => boolean },
): Stage[] {
  const { own, extra, all } = collectAreas(names);
  const specs = [...new Set([...own].flatMap((n) => (AREAS[n] as (typeof AREAS)[string]).e2e))];
  const e2eStage = (specList: string[]): Stage => ({
    id: 'area.e2e',
    title: 'Playwright specs against the dev server',
    command: ['playwright', 'test', ...specList.map((s) => `e2e/${s}.spec.ts`)],
    cwd: 'apps/web',
    tier: 'unit',
    estimateSec: 20,
    ...FAST,
  });

  if (all) {
    // A core change reaches every workspace, so the area is the whole verify profile minus the build.
    const stages = VERIFY_STAGES.filter(
      (s) => s.tier !== 'build' && s.id !== 'guard.no-network-dist' && s.id !== 'guard.bundle-size',
    );
    return options.e2e ? [...stages, e2eStage([])] : stages;
  }

  const unitFiles = (areaNames: Set<string>, skipSlow: boolean) =>
    resolveAreaTests(
      [...areaNames].flatMap((n) => (AREAS[n] as (typeof AREAS)[string]).unit),
      options.exists,
    ).filter((f) => !(skipSlow && SLOW_TESTS.includes(f)));
  const files = [...new Set([...unitFiles(own, false), ...unitFiles(extra, true)])];

  const stages: Stage[] = [];
  const byWorkspace = new Map<Workspace, string[]>();
  for (const file of files) {
    const ws = workspaceOf(file.endsWith('.ts') || file.endsWith('.tsx') ? file : `${file}/`);
    if (ws) byWorkspace.set(ws, [...(byWorkspace.get(ws) ?? []), file]);
  }
  for (const [ws, list] of byWorkspace) {
    stages.push(typecheckStage(ws, 'area'), {
      id: `area.unit.${ws.name}`,
      title: `area unit tests in ${ws.dir}`,
      ...vitest(ws, ['run', ...list.map((f) => relatedPath(ws, f))]),
      tier: 'unit',
      estimateSec: 5,
      ...FAST,
    });
  }
  if (options.e2e && specs.length > 0) stages.push(e2eStage(specs));
  return stages;
}
