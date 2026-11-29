import { readFile, readdir } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { formatVerifyResult, parseExpected, verifyBundle } from '../verify/verify.ts';
import { reportPathFor } from './normalize.ts';
import { CliError, type CommandEnv } from './shared.ts';
import type { NormalizeReport } from '../normalize/pipeline.ts';

export interface VerifyCommandOptions {
  bundle: string;
  expected?: string;
  minCards?: number;
  strict: boolean;
}

async function readJson(file: string, what: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    throw new CliError(
      `Cannot read ${what} ${file}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function resolveBundle(env: CommandEnv, arg: string): Promise<string> {
  if (arg !== 'latest') return resolve(arg);
  let names: string[] = [];
  try {
    names = await readdir(env.paths.bundlesDir);
  } catch {
    // handled below
  }
  const bundles = names
    .filter((n) => /^gizmo-export-.*\.json$/.test(n) && !n.endsWith('.report.json'))
    .sort();
  const latest = bundles[bundles.length - 1];
  if (!latest) throw new CliError(`No gizmo-export-*.json bundles in ${env.paths.bundlesDir}`);
  return join(env.paths.bundlesDir, latest);
}

async function mediaIdsOnDisk(dir: string): Promise<Set<string>> {
  try {
    return new Set((await readdir(dir)).map((name) => basename(name, extname(name))));
  } catch {
    return new Set();
  }
}

export async function runVerify(env: CommandEnv, options: VerifyCommandOptions): Promise<void> {
  const bundleFile = await resolveBundle(env, options.bundle);
  const bundle = await readJson(bundleFile, 'bundle');
  let report: NormalizeReport | undefined;
  try {
    report = JSON.parse(await readFile(reportPathFor(bundleFile), 'utf8')) as NormalizeReport;
  } catch {
    report = undefined;
  }
  const expected = options.expected
    ? parseExpected(await readJson(resolve(options.expected), '--expected file'))
    : undefined;

  const result = verifyBundle(bundle, {
    ...(expected ? { expected } : {}),
    ...(options.minCards === undefined ? {} : { minCards: options.minCards }),
    ...(report ? { report } : {}),
    strict: options.strict,
    mediaOnDisk: await mediaIdsOnDisk(env.paths.mediaDir),
  });
  console.log(`Bundle: ${bundleFile}`);
  formatVerifyResult(result).forEach((line) => console.log(line));
  if (!result.ok) process.exitCode = 1;
}
