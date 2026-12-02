import { spawn, type ChildProcess } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { delimiter, join } from 'node:path';
import type { Stage } from './inventory.ts';
import { ROOT } from './root.ts';
import { err, out, say, seconds, warn } from './ui.ts';

const LOG_ROOT = join(ROOT, '.smoke', 'logs');
const KEEP_RUNS = 10;
const TAIL_LINES = 60;

export interface RunOptions {
  /** Stream stage output instead of keeping it only in the log. */
  verbose: boolean;
  /** Timings, paths and log tails on stderr. */
  debug: boolean;
  /** Run every stage and list all failures at the end. */
  keepGoing: boolean;
  /** Rerun commands printed under a failure, given the failed stage. */
  rerunHints: (stage: Stage) => string[];
  /** Printed with a failure when `-debug` was not used. */
  debugHint: string;
}

export interface StageResult {
  id: string;
  status: 'pass' | 'fail';
  durationMs: number;
  exitCode: number | null;
  log: string;
}

let current: ChildProcess | undefined;
process.on('SIGINT', () => {
  // Stop only the process this runner started.
  current?.kill('SIGTERM');
  process.exit(130);
});

export function shellLine(stage: Stage): string {
  const cmd = stage.command.join(' ');
  const env = Object.entries(stage.env ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join(' ');
  const body = `${env ? `${env} ` : ''}${cmd}`;
  return stage.cwd ? `(cd ${stage.cwd} && ${body})` : body;
}

function newLogDir(): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
  const dir = join(LOG_ROOT, stamp);
  mkdirSync(dir, { recursive: true });
  const runs = readdirSync(LOG_ROOT).sort();
  for (const old of runs.slice(0, Math.max(0, runs.length - KEEP_RUNS))) {
    rmSync(join(LOG_ROOT, old), { recursive: true, force: true });
  }
  return dir;
}

function runCommand(
  stage: Stage,
  logPath: string,
  verbose: boolean,
): Promise<{ exitCode: number | null }> {
  return new Promise((resolveRun) => {
    const fd = openSync(logPath, 'w');
    writeSync(fd, `$ ${shellLine(stage)}\n`);
    const [bin, ...args] = stage.command;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...stage.env,
      PATH: [join(ROOT, 'node_modules', '.bin'), process.env['PATH'] ?? ''].join(delimiter),
      NO_COLOR: '1',
    };
    delete env['FORCE_COLOR'];
    const child = spawn(bin as string, args, {
      cwd: stage.cwd ? join(ROOT, stage.cwd) : ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
    });
    current = child;
    const sink = (chunk: Buffer) => {
      writeSync(fd, chunk);
      if (verbose) process.stdout.write(chunk);
    };
    child.stdout.on('data', sink);
    child.stderr.on('data', sink);
    const finish = (exitCode: number | null) => {
      current = undefined;
      closeSync(fd);
      resolveRun({ exitCode });
    };
    child.on('error', (e) => {
      writeSync(fd, `could not start ${bin}: ${e.message}\n`);
      finish(127);
    });
    child.on('close', (code) => finish(code));
  });
}

function tail(logPath: string): string {
  return readFileSync(logPath, 'utf8').trimEnd().split('\n').slice(-TAIL_LINES).join('\n');
}

export interface RunSummary {
  results: StageResult[];
  ok: boolean;
  durationMs: number;
  logDir: string;
}

export async function runStages(stages: Stage[], options: RunOptions): Promise<RunSummary> {
  const logDir = newLogDir();
  const started = Date.now();
  const results: StageResult[] = [];
  const width = Math.max(0, ...stages.map((s) => s.id.length));

  for (const [index, stage] of stages.entries()) {
    const log = join(logDir, `${stage.id}.log`);
    if (options.debug) {
      warn(err.dim(`[debug] ${stage.id}: ${shellLine(stage)}`));
      warn(err.dim(`[debug] ${stage.id}: log ${log}`));
    }
    if (options.verbose) say(out.magenta(`==> ${stage.id}`));
    const t0 = Date.now();
    const { exitCode } = await runCommand(stage, log, options.verbose);
    const durationMs = Date.now() - t0;
    const status = exitCode === 0 ? 'pass' : 'fail';
    results.push({ id: stage.id, status, durationMs, exitCode, log });
    appendFileSync(
      join(logDir, 'stages.jsonl'),
      `${JSON.stringify({ id: stage.id, status, durationMs, exitCode })}\n`,
    );

    const mark = status === 'pass' ? out.green('PASS') : out.red('FAIL');
    say(`${mark} ${stage.id.padEnd(width)} ${seconds(durationMs)}`);
    if (options.debug) warn(err.dim(`[debug] ${stage.id}: exit ${exitCode}, ${durationMs} ms`));
    if (status === 'pass') continue;

    say(`\n${out.dim(`--- last ${TAIL_LINES} lines of ${stage.id} ---`)}`);
    say(tail(log));
    say(`\nLog: ${log}`);
    say('Re-run:');
    for (const hint of options.rerunHints(stage)) say(`  ${hint}`);
    if (!options.debug) say(options.debugHint);
    say('');
    if (!options.keepGoing) {
      const skipped = stages.length - index - 1;
      if (skipped > 0) say(out.dim(`${skipped} later stage(s) not run (use --keep-going).`));
      break;
    }
  }

  const failed = results.filter((r) => r.status === 'fail');
  if (options.keepGoing && failed.length > 0) {
    say(out.red(`Failed stages: ${failed.map((r) => r.id).join(', ')}`));
  }
  return { results, ok: failed.length === 0, durationMs: Date.now() - started, logDir };
}
