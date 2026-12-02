/**
 * Command line for the julia-studyfox dev service. `./start-gizmo.sh` calls this; it is not meant to be run directly.
 *
 *   run      supervise the Vite dev server in this process (what the background service executes)
 *   launch   start `run` detached from the terminal and wait until the app answers
 *   restart  restart the dev server and report each step (--no-wait returns at once; --service relaunches the service)
 *   selfcheck  exit 0 once this file and its modules load (the service runs it before a relaunch)
 *   status | health [--wait N] | probe <url> | stop | skip | logs
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger, rotateLog, type LogLevel } from './logger.ts';
import { diagnose, interestingLines, lastRun } from './diagnose.ts';
import type { RestartRecord, Snapshot } from './protocol.ts';
import { Service, type CommandSpec } from './service.ts';
import {
  bold,
  cyan,
  debugLog,
  dim,
  duration,
  fail,
  heading,
  info,
  ok,
  printLogLines,
  setDebug,
  step,
  warn,
} from './ui.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const stateDir = process.env['DAZ_SERVICE_DIR'] ?? join(root, 'data/.run/service');
const logFile = join(stateDir, 'service.log');
const stateFile = join(stateDir, 'service.json');
const version = process.env['DAZ_START_VERSION'] ?? 'dev';
const selfPath = fileURLToPath(import.meta.url);
const relaunchLog = join(stateDir, 'relaunch.log');

/** Exit status of the relaunch helper, once its last line is written. */
const RELAUNCH_EXIT = /^relaunch: exit (\d+)$/m;
const RELAUNCH_SH = [
  'echo "relaunch: stopping the old service"',
  'bash "$0" stop || { echo "relaunch: exit 1"; exit 1; }',
  'echo "relaunch: starting the new service"',
  'bash "$0" --no-alias -- --no-open "$@"',
  'code=$?',
  'echo "relaunch: exit $code"',
  'exit $code',
].join('\n');

interface State {
  pid: number;
  url: string;
  startedAt: number;
  version: string;
  devArgs: string[];
}

function readState(): State | null {
  try {
    const state = JSON.parse(readFileSync(stateFile, 'utf8')) as State;
    process.kill(state.pid, 0);
    return state;
  } catch {
    // Missing, unreadable or the process is gone: a stale record is not a running service.
    rmSync(stateFile, { force: true });
    return null;
  }
}

async function call(state: State, method: 'GET' | 'POST', path: string): Promise<Response | null> {
  try {
    return await fetch(`${state.url}${path}`, {
      method,
      headers: method === 'POST' ? { 'X-Daz-Service': '1' } : {},
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const APP_MARKER = 'data-julia-studyfox-app';

/** Returns null when `url` serves the julia-studyfox page, otherwise what is wrong with it. */
async function checkApp(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return `${url} answered HTTP ${res.status}`;
    const page = await res.text();
    return page.includes(APP_MARKER)
      ? null
      : `${url} answers, but does not identify as the julia-studyfox app`;
  } catch {
    return `${url} does not answer`;
  }
}

function splitArgs(argv: string[]): { own: string[]; dev: string[] } {
  const at = argv.indexOf('--');
  return at === -1 ? { own: argv, dev: [] } : { own: argv.slice(0, at), dev: argv.slice(at + 1) };
}

function tail(lines = 20, file = logFile): string {
  try {
    return readFileSync(file, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
  } catch {
    return '';
  }
}

// ------------------------------------------------------------------ run

async function run(own: string[], devArgs: string[]): Promise<void> {
  mkdirSync(stateDir, { recursive: true });
  const existing = readState();
  if (existing) {
    console.error(`julia-studyfox service already running (pid ${existing.pid}, ${existing.url})`);
    process.exit(1);
  }
  rotateLog(logFile);
  const level: LogLevel = own.includes('--debug')
    ? 'debug'
    : own.includes('--verbose')
      ? 'verbose'
      : 'info';
  const foreground = own.includes('--foreground');
  let echo = foreground;
  process.stdout.on('error', () => {
    echo = false;
  });
  const logger = new Logger({
    file: logFile,
    level,
    echo: (line) => {
      if (echo) process.stdout.write(`${line}\n`);
    },
  });

  const seconds = Number(process.env['DAZ_SERVICE_COUNTDOWN_SECONDS'] ?? 60);
  const service = new Service({
    root,
    stateDir,
    logger,
    version,
    devArgs,
    port: Number(process.env['DAZ_SERVICE_PORT'] ?? 0),
    countdownMs: Math.max(0, seconds) * 1000,
    settleMs: Number(process.env['DAZ_SERVICE_SETTLE_MS'] ?? 3000),
    childCommand: ({ first }): CommandSpec => {
      // Only the first launch opens a browser tab; restarts reload the tab that is already open.
      const args = first
        ? devArgs
        : devArgs.filter((a) => a !== '--open' && !a.startsWith('--open='));
      return { cmd: 'npm', args: ['run', 'dev', '-w', '@julia-studyfox/web', '--', ...args] };
    },
    prepareCommand: existsSync(join(root, 'start-gizmo.sh'))
      ? { cmd: 'bash', args: [join(root, 'start-gizmo.sh'), '--prepare'] }
      : null,
    selfcheckCommand: { cmd: process.execPath, args: [selfPath, 'selfcheck'] },
    // The new service reuses this one's Vite options; the tab that is already open just reloads.
    relaunchCommand: existsSync(join(root, 'start-gizmo.sh'))
      ? {
          cmd: 'bash',
          args: [
            '-c',
            RELAUNCH_SH,
            join(root, 'start-gizmo.sh'),
            ...devArgs.filter((a) => a !== '--open' && !a.startsWith('--open=')),
          ],
          env: { BROWSER: 'none' },
        }
      : null,
    onExit: (code) => process.exit(code),
  });

  logger.info(
    `options: level=${level}, foreground=${foreground}, countdown=${seconds}s, vite args: ${devArgs.join(' ') || '(none)'}`,
  );
  const stop = (signal: string) => () => void service.shutdown(0, `received ${signal}`);
  process.on('SIGINT', stop('SIGINT'));
  process.on('SIGTERM', stop('SIGTERM'));
  // Closing the terminal must not stop the service.
  process.on('SIGHUP', () => {
    echo = false;
    logger.info('terminal closed (SIGHUP); the service keeps running');
  });
  process.on('uncaughtException', (e) => {
    logger.error(`uncaught exception: ${e.stack ?? e.message}`);
    void service.shutdown(1, 'uncaught exception');
  });
  process.on('unhandledRejection', (e) => {
    logger.error(`unhandled rejection: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
  });
  try {
    await service.start();
  } catch (e) {
    logger.error(`service failed to start: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

// ------------------------------------------------------------------ launch

async function launch(own: string[], devArgs: string[]): Promise<number> {
  const running = readState();
  if (running) {
    ok(`already running (pid ${running.pid})`);
    return 0;
  }
  mkdirSync(stateDir, { recursive: true });
  // The service writes its own log; stderr catches a crash before the logger exists.
  const errFd = openSync(logFile, 'a');
  const began = Date.now();
  const child = spawn(process.execPath, [selfPath, 'run', ...own, '--', ...devArgs], {
    cwd: root,
    detached: true,
    stdio: ['ignore', 'ignore', errFd],
    env: process.env,
  });
  child.unref();
  closeSync(errFd);
  let exited = false;
  child.once('exit', () => {
    exited = true;
  });

  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    await sleep(300);
    const state = readState();
    if (state) {
      const snap = await snapshotOf(state);
      if (snap?.phase === 'running') {
        ok(
          `service pid ${state.pid} is up; dev server pid ${snap.devServerPid ?? '?'} ready after ${duration(Date.now() - began)}`,
        );
        return 0;
      }
      if (snap?.phase === 'failed') {
        warn(snap.lastError ?? 'the dev server failed to start');
        // A service that never came up would otherwise linger in the background.
        await stop(true);
        return 1;
      }
    } else if (exited) {
      warn('the service exited during startup');
      return 1;
    }
  }
  warn('timed out waiting for the dev server');
  return 1;
}

// ------------------------------------------------------------------ health

/**
 * Exit 0 and print the app URL only when the service is current, the dev server is running and the URL serves
 * the app; otherwise print the problem (exit 1, or 3 when no service runs). `--wait N` retries for N seconds.
 */
async function health(own: string[]): Promise<number> {
  const w = own.indexOf('--wait');
  const deadline = Date.now() + (w === -1 ? 0 : Number(own[w + 1] ?? 0) * 1000);
  for (;;) {
    const state = readState();
    if (!state) {
      console.log('not running');
      return 3;
    }
    const result = await checkHealth(state);
    if ('url' in result) {
      console.log(result.url);
      return 0;
    }
    if (Date.now() >= deadline) {
      console.log(result.problem);
      return 1;
    }
    await sleep(500);
  }
}

async function checkHealth(state: State): Promise<{ url: string } | { problem: string }> {
  const snap = await snapshotOf(state);
  if (!snap) return { problem: `the service (pid ${state.pid}) does not answer` };
  if (snap.version !== version)
    return { problem: `the service runs start ${snap.version}, this checkout has ${version}` };
  if (snap.phase !== 'running')
    return {
      problem: `the dev server is ${snap.phase}${snap.lastError ? ` (${snap.lastError})` : ''}`,
    };
  if (!snap.appUrl) return { problem: 'the dev server did not report its address' };
  const problem = await checkApp(snap.appUrl);
  return problem ? { problem } : { url: snap.appUrl };
}

// ------------------------------------------------------------------ shared helpers

async function snapshotOf(state: State): Promise<Snapshot | null> {
  const res = await call(state, 'GET', '/status');
  return res?.ok ? ((await res.json()) as Snapshot) : null;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Signals a whole process group (the service and the dev server each lead one), falling back to the process. */
function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
}

async function waitGone(pid: number, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!alive(pid)) return true;
    await sleep(100);
  }
  return !alive(pid);
}

function readLog(file = logFile): string {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** Log lines from the first line matching `marker` (searching backwards) to the end. */
function linesSince(marker: RegExp, file = logFile): string[] {
  const lines = readLog(file).trimEnd().split('\n');
  for (let i = lines.length - 1; i >= 0; i--)
    if (marker.test(lines[i] ?? '')) return lines.slice(i);
  return lines.slice(-20);
}

function describeRecord(r: RestartRecord): string {
  const at = new Date(r.startedAt).toLocaleTimeString();
  const outcome =
    r.finishedAt === null
      ? `in progress (${r.step})`
      : r.step === 'done'
        ? `ok in ${duration(r.finishedAt - r.startedAt)}`
        : `failed: ${r.error ?? 'unknown error'}`;
  return `#${r.id} at ${at} by ${r.trigger}, ${outcome}`;
}

function reportedPort(problem: string): string {
  const match = /https?:\/\/[^\s/)]+(?:\/[^\s)]*)?/.exec(problem);
  if (match) {
    try {
      return new URL(match[0]).port || (match[0].startsWith('https:') ? '443' : '80');
    } catch {
      // The fallback below is more useful than echoing malformed diagnostic text.
    }
  }
  return process.env['DAZ_APP_PORT'] ?? '5173';
}

function printFreshStart(problem: string): void {
  const port = reportedPort(problem);
  heading('Fresh start');
  info('Stop + start', './start-gizmo.sh stop && ./start-gizmo.sh');
  info('Status', './start-gizmo.sh status');
  info('Problem lines', './start-gizmo.sh logs --errors');
  info('Full log', `./start-gizmo.sh logs -n 100`);
  info('Debug', './start-gizmo.sh -debug');
  info('Port owner', `lsof -nP -iTCP:${port} -sTCP:LISTEN`);
  info('Targeted stop', 'kill <PID> (only after checking that PID is a stale service)');
}

/** The "Service" section shared by status, stop, restart and restart --service. */
function printService(state: State, snap: Snapshot | null): void {
  heading('Service');
  info(
    'Service',
    `pid ${state.pid}, up ${duration(Date.now() - state.startedAt)}, start ${snap?.version ?? state.version}`,
  );
  if (!snap) {
    warn(`it does not answer on ${state.url}`);
    return;
  }
  info(
    'Dev server',
    `${snap.phase}${snap.devServerPid ? `, pid ${snap.devServerPid}` : ''}${snap.appUrl ? `, ${bold(cyan(snap.appUrl))}` : ''}`,
  );
  info(
    'Restarts',
    snap.lastRestart ? `${snap.restarts}; last ${describeRecord(snap.lastRestart)}` : 'none yet',
  );
  info('Web UI', `${snap.clients} open tab(s)`);
}

/** Things the user may want to act on; returns how many were printed. */
function printAttention(snap: Snapshot): number {
  const items: string[] = [];
  if (snap.version !== version)
    items.push(
      `the service runs start ${snap.version}, this checkout has ${version}: run ./start-gizmo.sh`,
    );
  if (snap.lastError) items.push(`problem: ${snap.lastError}`);
  if (snap.restart) {
    const when = snap.restart.skipped
      ? 'skipped'
      : snap.restart.restartInMs === null
        ? 'waiting for changes to settle'
        : `in ${Math.ceil(snap.restart.restartInMs / 1000)}s`;
    items.push(`restart ${when}: ${snap.restart.reasons.join('; ')}`);
  }
  if (snap.service) items.push(snap.service);
  if (snap.relaunch?.step === 'failed')
    items.push(`service relaunch failed: ${snap.relaunch.error}`);
  if (items.length === 0) return 0;
  heading('Needs attention');
  for (const i of items) warn(i);
  return items.length;
}

// ------------------------------------------------------------------ status

async function status(own: string[]): Promise<number> {
  const state = readState();
  if (own.includes('--quiet')) return state ? 0 : 3;
  if (!state) {
    heading('Service');
    warn('not running');
    info('Start', './start-gizmo.sh');
    return 3;
  }
  const snap = await snapshotOf(state);
  printService(state, snap);
  if (!snap) {
    info('Next', './start-gizmo.sh logs -n 50, or ./start-gizmo.sh stop && ./start-gizmo.sh');
    return 0;
  }
  if (snap.appUrl) {
    const problem = await checkApp(snap.appUrl);
    if (problem) warn(problem);
    else ok(`${snap.appUrl} serves the app`);
  }
  info('Log', `./start-gizmo.sh logs ${dim(`(${logFile})`)}`);
  printAttention(snap);
  if (snap.data.length > 0) {
    heading('Card files');
    for (const d of snap.data) {
      const what = d.status === 'unreadable' ? d.problem : `${d.decks} deck(s), ${d.cards} card(s)`;
      info(d.status, `${d.path} (${what})`);
    }
  }
  return 0;
}

// ------------------------------------------------------------------ stop

/**
 * Stops the service and checks the dev server and its address are really gone. A service that ignores SIGTERM is
 * killed together with its dev server. `quiet` is for internal use (a failed launch).
 */
async function stop(quiet = false): Promise<number> {
  const say =
    <A extends unknown[]>(fn: (...a: A) => void) =>
    (...a: A) => {
      if (!quiet) fn(...a);
    };
  const [sHeading, sInfo, sOk, sWarn, sStep] = [heading, info, ok, warn, step].map(say) as [
    typeof heading,
    typeof info,
    typeof ok,
    typeof warn,
    typeof step,
  ];
  const state = readState();
  if (!state) {
    sHeading('Stopping the service');
    sOk('not running; nothing to stop');
    return 0;
  }
  const snap = await snapshotOf(state);
  if (!quiet) printService(state, snap);
  sHeading('Stopping the service');
  const began = Date.now();
  const timeoutMs = Number(process.env['DAZ_STOP_TIMEOUT_SECONDS'] ?? 20) * 1000;
  sStep(`asking pid ${state.pid} to stop (SIGTERM); it stops the dev server first`);
  try {
    process.kill(state.pid, 'SIGTERM');
  } catch {
    // gone already
  }
  let forced = false;
  if (await waitGone(state.pid, timeoutMs)) {
    sOk(`service pid ${state.pid} stopped in ${duration(Date.now() - began)}`);
  } else {
    forced = true;
    sWarn(`it did not stop within ${duration(timeoutMs)}; forcing it (SIGKILL)`);
    signalGroup(state.pid, 'SIGKILL');
    if (await waitGone(state.pid, 3000)) sOk(`service pid ${state.pid} stopped by force`);
    else {
      if (!quiet) fail(`pid ${state.pid} survived SIGKILL; check it with ps -p ${state.pid}`);
      return 1;
    }
  }
  rmSync(stateFile, { force: true });

  const devPid = snap?.devServerPid;
  if (devPid) {
    if (alive(devPid)) {
      sWarn(`dev server pid ${devPid} outlived the service; stopping it`);
      signalGroup(devPid, 'SIGTERM');
      if (!(await waitGone(devPid, 3000))) signalGroup(devPid, 'SIGKILL');
      if (await waitGone(devPid, 2000)) sOk(`dev server pid ${devPid} stopped`);
      else sWarn(`dev server pid ${devPid} is still running (kill ${devPid})`);
    } else sOk(`dev server pid ${devPid} is gone`);
  }
  if (snap?.appUrl) {
    const answers = await fetch(snap.appUrl, { signal: AbortSignal.timeout(1500) })
      .then(() => true)
      .catch(() => false);
    if (answers) {
      const port = new URL(snap.appUrl).port;
      sWarn(`${snap.appUrl} still answers: another process listens there (lsof -iTCP:${port})`);
    } else sOk(`${snap.appUrl} is free`);
  }
  if (forced && !quiet) printLogLines('Last log lines', interestingLines(lastRun(readLog())));
  sInfo('Start again', './start-gizmo.sh');
  return 0;
}

// ------------------------------------------------------------------ skip

async function skip(): Promise<number> {
  const state = readState();
  if (!state) {
    fail('not running; start it with ./start-gizmo.sh');
    return 1;
  }
  const snap = await snapshotOf(state);
  heading('Restart countdown');
  const res = await call(state, 'POST', '/skip');
  if (res?.ok) {
    ok(
      `restart skipped; the change stays pending: ${snap?.restart?.reasons.join('; ') ?? 'unknown'}`,
    );
    info('Apply later', './start-gizmo.sh restart, or Restart now in the app');
    return 0;
  }
  warn(
    snap?.restart?.skipped
      ? 'the pending restart was already skipped'
      : snap?.restart
        ? 'the change is still settling; skip again in a few seconds'
        : 'no restart countdown is running',
  );
  return 1;
}

// ------------------------------------------------------------------ logs

function logs(own: string[]): number {
  if (!existsSync(logFile)) {
    fail(`no log yet (${logFile})`);
    return 1;
  }
  if (own.includes('--errors')) {
    const lines = interestingLines(lastRun(readLog()), 40);
    printLogLines('Problems since the service started', lines);
    if (lines.length === 0) ok('nothing that looks like a problem');
    return 0;
  }
  const n = own.indexOf('-n');
  const lines = n !== -1 && own[n + 1] ? (own[n + 1] as string) : '50';
  const args = [
    '-n',
    lines,
    ...(own.includes('-f') || own.includes('--follow') ? ['-f'] : []),
    logFile,
  ];
  return spawnSync('tail', args, { stdio: 'inherit' }).status ?? 1;
}

// ------------------------------------------------------------------ diagnose (used by ./start-gizmo.sh)

/** `diagnose --kind`: only the failure kind; otherwise the explanation with the relevant log lines. */
function diagnoseCmd(own: string[], viteArgs: string[]): number {
  const p = own.indexOf('--problem');
  const problem = p === -1 ? '' : (own[p + 1] ?? '');
  const d = diagnose(problem, readLog(), viteArgs);
  if (own.includes('--kind')) {
    console.log(d.kind);
    return 0;
  }
  heading('Why it did not start');
  warn(d.summary);
  info('Fix', d.hint);
  printLogLines('Log lines from the last start', d.lines);
  info('Log file', `./start-gizmo.sh logs -n 100 ${dim(`(${logFile})`)}`);
  printFreshStart(problem);
  return 0;
}

// ------------------------------------------------------------------ restart (with a report)

const STEP_TEXT: Record<RestartRecord['step'], string> = {
  stopping: 'stopping the dev server',
  installing: 'running npm install (dependencies changed)',
  starting: 'starting the dev server',
  done: 'dev server is ready',
  failed: 'dev server did not come back',
};

async function restart(own: string[]): Promise<number> {
  const state = readState();
  if (!state) {
    fail('not running; start it with ./start-gizmo.sh');
    return 1;
  }
  debugLog(`state file ${stateFile}: pid ${state.pid}, control ${state.url}`);
  const before = await snapshotOf(state);
  printService(state, before);
  if (!before) {
    fail(`the service (pid ${state.pid}) does not answer`);
    printLogLines('Last log lines', interestingLines(lastRun(readLog())));
    console.error('Try ./start-gizmo.sh stop && ./start-gizmo.sh; re-run with -debug for details.');
    return 1;
  }
  info(
    'Pending',
    before.restart
      ? `${before.restart.reasons.join('; ')}${before.restart.install ? ' (npm install first)' : ''}`
      : dim('no changed files; restarting on request'),
  );
  if (before.service) warn(`${before.service} A dev-server restart does not apply it.`);

  heading('Restarting the dev server');
  const asked = Date.now();
  const res = await call(state, 'POST', '/restart');
  if (!res?.ok) {
    fail(`restart request failed (HTTP ${res?.status ?? 'no answer'})`);
    printLogLines('Last log lines', interestingLines(lastRun(readLog())));
    return 1;
  }
  const { id } = (await res.json()) as { id: number | null };
  if (id === null) {
    fail('the service is shutting down; start it again with ./start-gizmo.sh');
    return 1;
  }
  step(`restart #${id} requested`);
  if (own.includes('--no-wait')) {
    info(
      'Follow it',
      './start-gizmo.sh status, or ./start-gizmo.sh logs -f (not waiting: --no-wait)',
    );
    return 0;
  }

  const timeoutMs = Number(process.env['DAZ_RESTART_TIMEOUT_SECONDS'] ?? 180) * 1000;
  const at = () => dim(`${duration(Date.now() - asked).padStart(6)} `);
  let shown = '';
  let lastProblem: string | null = null;
  let snap: Snapshot | null = before;
  let record: RestartRecord | null = null;
  const sinceRestart = () => linesSince(new RegExp(`restart #${id} begins`));
  while (Date.now() - asked < timeoutMs) {
    snap = alive(state.pid) ? await snapshotOf(state) : null;
    if (!snap) {
      fail(`the service (pid ${state.pid}) stopped answering during the restart`);
      printLogLines('Log lines from this restart', interestingLines(sinceRestart()));
      return 1;
    }
    record = snap.lastRestart && snap.lastRestart.id >= id ? snap.lastRestart : null;
    debugLog(`+${Date.now() - asked}ms phase=${snap.phase} step=${record?.step ?? '-'}`);
    if (record && record.step !== shown) {
      shown = record.step;
      if (record.step !== 'done' && record.step !== 'failed')
        step(`${at()}${STEP_TEXT[record.step]}`);
    }
    if (snap.lastError && snap.lastError !== lastProblem && record?.step !== 'failed') {
      lastProblem = snap.lastError;
      warn(`${at()}${snap.lastError}`);
    }
    if (record?.finishedAt) break;
    await sleep(250);
  }

  if (!record?.finishedAt) {
    fail(`restart #${id} not finished after ${duration(timeoutMs)}`);
    printLogLines('Log lines from this restart', interestingLines(sinceRestart()));
    console.error('Check ./start-gizmo.sh status; re-run with -debug for each step.');
    return 1;
  }
  const took = duration(record.finishedAt - record.startedAt);
  if (record.step === 'failed') {
    fail(`restart #${id} failed after ${took}: ${record.error ?? 'unknown error'}`);
    printLogLines('Log lines from this restart', interestingLines(sinceRestart()));
    console.error('Fix the problem above, then ./start-gizmo.sh restart (-debug for details).');
    return 1;
  }
  ok(`${at()}${STEP_TEXT.done}`);
  const url = snap?.appUrl ?? null;
  const problem = url ? await checkApp(url) : 'the dev server did not report its address';
  debugLog(`app check ${url ?? '-'}: ${problem ?? 'ok'}`);
  if (problem) {
    fail(`restart #${id} finished in ${took}, but ${problem}`);
    printLogLines('Log lines from this restart', interestingLines(sinceRestart()));
    return 1;
  }
  ok(`${url ?? ''} serves the app`);

  heading('Result');
  ok(
    `restart #${id} done in ${took}: dev server pid ${before.devServerPid ?? '?'} → ${snap?.devServerPid ?? '?'}`,
  );
  info('App', bold(cyan(url ?? '')));
  info(
    'Web UI',
    snap && snap.clients > 0
      ? `${snap.clients} open tab(s) reload by themselves and show a "restarted" notice`
      : 'no tab open',
  );
  info('Log', `./start-gizmo.sh logs ${dim(`(${logFile})`)}`);
  return 0;
}

// ------------------------------------------------------------------ restart --service

/** `restart --service`: new supervisor code, new pid, same address. */
async function relaunch(): Promise<number> {
  const state = readState();
  if (!state) {
    fail('not running; start it with ./start-gizmo.sh');
    return 1;
  }
  const before = await snapshotOf(state);
  printService(state, before);
  if (!before) {
    fail(
      `the service (pid ${state.pid}) does not answer; run ./start-gizmo.sh stop && ./start-gizmo.sh`,
    );
    return 1;
  }
  heading('Relaunching the service');
  const asked = Date.now();
  const res = await call(state, 'POST', '/relaunch');
  if (!res?.ok) {
    fail(
      res?.status === 409
        ? 'a relaunch is already running, or this service cannot relaunch itself (it predates the feature)'
        : `relaunch request failed (HTTP ${res?.status ?? 'no answer'})`,
    );
    console.error('Use ./start-gizmo.sh stop && ./start-gizmo.sh instead.');
    return 1;
  }
  step(`relaunch requested (old pid ${state.pid})`);

  const timeoutMs = Number(process.env['DAZ_RESTART_TIMEOUT_SECONDS'] ?? 180) * 1000;
  const at = () => dim(`${duration(Date.now() - asked).padStart(6)} `);
  let last = '';
  const say = (text: string) => {
    if (text !== last) step(`${at()}${(last = text)}`);
  };
  while (Date.now() - asked < timeoutMs) {
    if (alive(state.pid)) {
      const snap = await snapshotOf(state);
      const st = snap?.relaunch?.step;
      debugLog(`+${Date.now() - asked}ms old service relaunch=${st ?? '-'}`);
      if (st === 'failed') {
        fail(snap?.relaunch?.error ?? 'relaunch failed');
        console.error(
          `The old service (pid ${state.pid}) keeps running. Fix the error, then try again.`,
        );
        return 1;
      }
      if (st === 'checking') say('checking that the new service code loads');
      else if (st === 'relaunching') say('stopping the old service');
    } else {
      const exit = RELAUNCH_EXIT.exec(tail(5, relaunchLog));
      const next = readState();
      debugLog(
        `+${Date.now() - asked}ms new state=${next?.pid ?? '-'} helper exit=${exit?.[1] ?? '-'}`,
      );
      if (next && next.pid !== state.pid) {
        say(`new service pid ${next.pid} is starting the dev server`);
        const result = await checkHealth(next);
        if ('url' in result) {
          const snap = await snapshotOf(next);
          ok(`${at()}${result.url} serves the app`);
          heading('Result');
          ok(
            `service relaunched in ${duration(Date.now() - asked)}: pid ${state.pid} → ${next.pid}`,
          );
          info('Start version', `${before.version} → ${snap?.version ?? next.version}`);
          info('App', bold(cyan(result.url)));
          info('Web UI', 'open tabs reload by themselves and show a "service relaunched" notice');
          info('Log', `./start-gizmo.sh logs ${dim(`(relaunch output: ${relaunchLog})`)}`);
          return 0;
        }
        debugLog(result.problem);
      } else if (exit && exit[1] !== '0') {
        fail(`the new service did not start (exit ${exit[1]})`);
        printLogLines(
          'Relaunch output',
          interestingLines(readLog(relaunchLog).trimEnd().split('\n')),
        );
        console.error('Fix the problem, then run ./start-gizmo.sh (-debug for details).');
        return 1;
      } else say('old service stopped; starting the new one');
    }
    await sleep(300);
  }
  fail(`the relaunch did not finish within ${duration(timeoutMs)}`);
  printLogLines('Relaunch output', readLog(relaunchLog).trimEnd().split('\n').slice(-25));
  console.error('Check ./start-gizmo.sh status; if nothing runs, start it with ./start-gizmo.sh.');
  return 1;
}

// ------------------------------------------------------------------ dispatch

const [command = 'help', ...rest] = process.argv.slice(2);
const { own, dev } = splitArgs(rest);
setDebug(own.includes('--debug'));
switch (command) {
  case 'run':
    await run(own, dev);
    break;
  case 'launch':
    process.exit(await launch(own, dev));
    break;
  case 'status':
    process.exit(await status(own));
    break;
  case 'health':
    process.exit(await health(own));
    break;
  case 'probe': {
    const problem = own[0] ? await checkApp(own[0]) : 'usage: probe <url>';
    if (problem) console.log(problem);
    process.exit(problem ? 1 : 0);
    break;
  }
  case 'diagnose':
    process.exit(diagnoseCmd(own, dev));
    break;
  case 'stop':
    process.exit(await stop(own.includes('--quiet')));
    break;
  case 'restart':
    process.exit(own.includes('--service') ? await relaunch() : await restart(own));
    break;
  case 'selfcheck':
    process.exit(0);
    break;
  case 'skip':
    process.exit(await skip());
    break;
  case 'logs':
    process.exit(logs(own));
    break;
  default:
    console.error(`unknown command: ${command}`);
    process.exit(2);
}
