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
import type { RestartRecord, Snapshot } from './protocol.ts';
import { Service, type CommandSpec } from './service.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const stateDir = process.env['DAZ_SERVICE_DIR'] ?? join(root, 'data/.run/service');
const logFile = join(stateDir, 'service.log');
const stateFile = join(stateDir, 'service.json');
const version = process.env['DAZ_START_VERSION'] ?? 'dev';
const selfPath = fileURLToPath(import.meta.url);
const relaunchLog = join(stateDir, 'relaunch.log');

const tty = process.stdout.isTTY === true && !process.env['NO_COLOR'];
const paint = (code: string) => (text: string) => (tty ? `\u001b[${code}m${text}\u001b[0m` : text);
const bold = paint('1');
const dim = paint('2');
const red = paint('31');
const green = paint('32');
const yellow = paint('33');
const cyan = paint('36');

/** `-debug` details go to stderr so they never mix with output other commands parse. */
let debugOn = false;
const debugLog = (text: string) => {
  if (debugOn) console.error(dim(`debug: ${text}`));
};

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

/** Returns null when `url` serves the julia-studyfox page, otherwise what is wrong with it. */
async function checkApp(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return `${url} answered HTTP ${res.status}`;
    const page = await res.text();
    return page.includes('<title>Julia Studyfox')
      ? null
      : `${url} answers, but not with the julia-studyfox page`;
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
    console.log(`already running (pid ${running.pid})`);
    return 0;
  }
  mkdirSync(stateDir, { recursive: true });
  // The service writes its own log; stderr catches a crash before the logger exists.
  const errFd = openSync(logFile, 'a');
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
      const res = await call(state, 'GET', '/status');
      const snap = res?.ok ? ((await res.json()) as Snapshot) : null;
      if (snap?.phase === 'running') {
        console.log(`running (pid ${state.pid})`);
        return 0;
      }
      if (snap?.phase === 'failed') {
        console.error(snap.lastError ?? 'the dev server failed to start');
        // A service that never came up would otherwise linger in the background.
        await stop();
        return 1;
      }
    } else if (exited) {
      console.error('the service exited during startup');
      return 1;
    }
  }
  console.error('timed out waiting for the dev server');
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
  const res = await call(state, 'GET', '/status');
  const snap = res?.ok ? ((await res.json()) as Snapshot) : null;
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

// ------------------------------------------------------------------ small commands

async function status(own: string[]): Promise<number> {
  const state = readState();
  if (!state) {
    if (!own.includes('--quiet')) console.log('not running');
    return 3;
  }
  if (own.includes('--quiet')) return 0;
  const res = await call(state, 'GET', '/status');
  const snap = res?.ok ? ((await res.json()) as Snapshot) : null;
  console.log(`running   pid ${state.pid}, up since ${new Date(state.startedAt).toLocaleString()}`);
  if (!snap) {
    console.log('state     not responding (check ./start-gizmo.sh logs)');
    return 0;
  }
  console.log(
    `state     ${snap.phase}, ${snap.restarts} restart(s), ${snap.clients} open UI tab(s)`,
  );
  if (snap.appUrl) console.log(`app       ${snap.appUrl}`);
  if (snap.lastRestart) console.log(`last      ${describeRecord(snap.lastRestart)}`);
  if (snap.lastError) console.log(`problem   ${snap.lastError}`);
  if (snap.restart) {
    const when = snap.restart.skipped
      ? 'skipped'
      : snap.restart.restartInMs === null
        ? 'waiting for changes to settle'
        : `in ${Math.ceil(snap.restart.restartInMs / 1000)}s`;
    console.log(`pending   restart ${when}: ${snap.restart.reasons.join('; ')}`);
  }
  if (snap.service) console.log(`note      ${snap.service}`);
  if (snap.relaunch?.step === 'failed') console.log(`relaunch  failed: ${snap.relaunch.error}`);
  for (const d of snap.data) {
    const what = d.status === 'unreadable' ? d.problem : `${d.decks} deck(s), ${d.cards} card(s)`;
    console.log(`data      ${d.status} ${d.path} (${what})`);
  }
  console.log(`log       ${logFile}`);
  return 0;
}

async function stop(): Promise<number> {
  const state = readState();
  if (!state) {
    console.log('not running');
    return 0;
  }
  process.kill(state.pid, 'SIGTERM');
  for (let i = 0; i < 100; i++) {
    await sleep(200);
    try {
      process.kill(state.pid, 0);
    } catch {
      console.log('stopped');
      return 0;
    }
  }
  console.error(`pid ${state.pid} did not stop within 20s; see ./start-gizmo.sh logs`);
  return 1;
}

async function control(path: '/skip', okText: string, failText: string): Promise<number> {
  const state = readState();
  if (!state) {
    console.error('not running; start it with ./start-gizmo.sh');
    return 1;
  }
  const res = await call(state, 'POST', path);
  if (res?.ok) {
    console.log(okText);
    return 0;
  }
  console.error(failText);
  return 1;
}

function logs(own: string[]): number {
  if (!existsSync(logFile)) {
    console.error(`no log yet (${logFile})`);
    return 1;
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

// ------------------------------------------------------------------ restart (with a report)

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

function duration(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60_000);
  return m < 60
    ? `${m}m ${Math.floor((ms % 60_000) / 1000)}s`
    : `${Math.floor(m / 60)}h ${m % 60}m`;
}

function describeRecord(r: RestartRecord): string {
  const at = new Date(r.startedAt).toLocaleTimeString();
  const outcome =
    r.finishedAt === null
      ? `in progress (${r.step})`
      : r.step === 'done'
        ? `ok in ${duration(r.finishedAt - r.startedAt)}`
        : `failed: ${r.error ?? 'unknown error'}`;
  return `restart #${r.id} at ${at} by ${r.trigger}, ${outcome}`;
}

/** What is running before anything is changed, so the result can be compared with it. */
const row = (label: string, text: string) => console.log(`  ${label.padEnd(12)}${text}`);

function printBefore(state: State, snap: Snapshot): void {
  console.log(
    `${bold(cyan('julia-studyfox service'))} pid ${state.pid}, up ${duration(Date.now() - state.startedAt)}, start ${snap.version}`,
  );
  row(
    'dev server',
    `${snap.phase}${snap.devServerPid ? `, pid ${snap.devServerPid}` : ''}${snap.appUrl ? `, ${snap.appUrl}` : ''}`,
  );
  if (snap.lastError) row('problem', yellow(snap.lastError));
  row(
    'restarts',
    snap.lastRestart
      ? `${snap.restarts} so far; last ${describeRecord(snap.lastRestart)}`
      : 'none yet',
  );
  row(
    'pending',
    snap.restart
      ? `${snap.restart.reasons.join('; ')}${snap.restart.install ? ' (npm install first)' : ''}`
      : dim('no changed files; restarting on request'),
  );
  row('web UI', `${snap.clients} open tab(s)`);
}

function printLogTail(file = logFile, lines = 15): void {
  const text = tail(lines, file);
  if (!text) return;
  console.error(dim(`\nlast lines of ${file}:`));
  console.error(text);
}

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
    console.error('not running; start it with ./start-gizmo.sh');
    return 1;
  }
  debugLog(`state file ${stateFile}: pid ${state.pid}, control ${state.url}`);
  const before = await snapshotOf(state);
  if (!before) {
    console.error(red(`✗ the service (pid ${state.pid}) does not answer`));
    printLogTail();
    console.error('Try ./start-gizmo.sh stop && ./start-gizmo.sh; re-run with -debug for details.');
    return 1;
  }
  printBefore(state, before);
  if (before.service)
    console.log(
      yellow(`  ${'note'.padEnd(12)}${before.service}`) +
        dim(`\n  ${''.padEnd(12)}a dev-server restart does not apply it`),
    );

  const asked = Date.now();
  const res = await call(state, 'POST', '/restart');
  if (!res?.ok) {
    console.error(red(`✗ restart request failed (HTTP ${res?.status ?? 'no answer'})`));
    printLogTail();
    return 1;
  }
  const { id } = (await res.json()) as { id: number | null };
  if (id === null) {
    console.error(red('✗ the service is shutting down; start it again with ./start-gizmo.sh'));
    return 1;
  }
  console.log(`${bold('→')} restart #${id} requested`);
  if (own.includes('--no-wait')) {
    console.log(
      dim('  not waiting (--no-wait); follow it with ./start-gizmo.sh status or logs -f'),
    );
    return 0;
  }

  const timeoutMs = Number(process.env['DAZ_RESTART_TIMEOUT_SECONDS'] ?? 180) * 1000;
  const stamp = () => dim(`${duration(Date.now() - asked).padStart(6)}  `);
  let shown = '';
  let lastProblem: string | null = null;
  let snap: Snapshot | null = before;
  let record: RestartRecord | null = null;
  while (Date.now() - asked < timeoutMs) {
    snap = alive(state.pid) ? await snapshotOf(state) : null;
    if (!snap) {
      console.error(red(`✗ the service (pid ${state.pid}) stopped answering during the restart`));
      printLogTail();
      return 1;
    }
    record = snap.lastRestart && snap.lastRestart.id >= id ? snap.lastRestart : null;
    debugLog(`+${Date.now() - asked}ms phase=${snap.phase} step=${record?.step ?? '-'}`);
    if (record && record.step !== shown) {
      shown = record.step;
      if (record.step !== 'done' && record.step !== 'failed')
        console.log(`${stamp()}${STEP_TEXT[record.step]}`);
    }
    if (snap.lastError && snap.lastError !== lastProblem && record?.step !== 'failed') {
      lastProblem = snap.lastError;
      console.log(`${stamp()}${yellow(snap.lastError)}`);
    }
    if (record?.finishedAt) break;
    await sleep(250);
  }

  if (!record?.finishedAt) {
    console.error(red(`✗ restart #${id} not finished after ${duration(timeoutMs)}`));
    printLogTail();
    console.error('Check ./start-gizmo.sh status; re-run with -debug for each step.');
    return 1;
  }
  const took = duration(record.finishedAt - record.startedAt);
  if (record.step === 'failed') {
    console.error(red(`✗ restart #${id} failed after ${took}: ${record.error ?? 'unknown error'}`));
    printLogTail();
    console.error(
      'Fix the problem shown above, then ./start-gizmo.sh restart (-debug for details).',
    );
    return 1;
  }
  console.log(`${stamp()}${STEP_TEXT.done}`);
  const url = snap?.appUrl ?? null;
  const problem = url ? await checkApp(url) : 'the dev server did not report its address';
  debugLog(`app check ${url ?? '-'}: ${problem ?? 'ok'}`);
  if (problem) {
    console.error(red(`✗ restart #${id} finished in ${took}, but ${problem}`));
    printLogTail();
    return 1;
  }
  console.log(
    green(`✓ restart #${id} done in ${took}`) +
      `: dev server pid ${snap?.devServerPid ?? '?'} serves the app at ${bold(cyan(url ?? ''))}`,
  );
  row(
    'web UI',
    snap && snap.clients > 0
      ? `${snap.clients} open tab(s) reload by themselves and show a "restarted" notice`
      : 'no tab open',
  );
  row('log', `./start-gizmo.sh logs ${dim(`(${logFile})`)}`);
  return 0;
}

/** `restart --service`: new supervisor code, new pid, same address. */
async function relaunch(): Promise<number> {
  const state = readState();
  if (!state) {
    console.error('not running; start it with ./start-gizmo.sh');
    return 1;
  }
  const before = await snapshotOf(state);
  if (!before) {
    console.error(
      red(
        `✗ the service (pid ${state.pid}) does not answer; run ./start-gizmo.sh stop && ./start-gizmo.sh`,
      ),
    );
    return 1;
  }
  printBefore(state, before);
  const asked = Date.now();
  const res = await call(state, 'POST', '/relaunch');
  if (!res?.ok) {
    console.error(
      red(
        res?.status === 409
          ? '✗ a relaunch is already running, or this service cannot relaunch itself (it predates the feature)'
          : `✗ relaunch request failed (HTTP ${res?.status ?? 'no answer'})`,
      ),
    );
    console.error('Use ./start-gizmo.sh stop && ./start-gizmo.sh instead.');
    return 1;
  }
  console.log(`${bold('→')} service relaunch requested (old pid ${state.pid})`);

  const timeoutMs = Number(process.env['DAZ_RESTART_TIMEOUT_SECONDS'] ?? 180) * 1000;
  const stamp = () => dim(`${duration(Date.now() - asked).padStart(6)}  `);
  const say = (() => {
    let last = '';
    return (text: string) => {
      if (text !== last) console.log(`${stamp()}${(last = text)}`);
    };
  })();
  while (Date.now() - asked < timeoutMs) {
    if (alive(state.pid)) {
      const snap = await snapshotOf(state);
      const step = snap?.relaunch?.step;
      debugLog(`+${Date.now() - asked}ms old service relaunch=${step ?? '-'}`);
      if (step === 'failed') {
        console.error(red(`✗ ${snap?.relaunch?.error ?? 'relaunch failed'}`));
        console.error(
          `The old service (pid ${state.pid}) keeps running. Fix the error, then try again.`,
        );
        return 1;
      }
      if (step === 'checking') say('checking that the new service code loads');
      else if (step === 'relaunching') say('stopping the old service');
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
          console.log(
            green(`✓ service relaunched in ${duration(Date.now() - asked)}`) +
              `: pid ${state.pid} → ${next.pid}, start ${snap?.version ?? next.version}, app at ${bold(cyan(result.url))}`,
          );
          row('web UI', 'open tabs reload by themselves and show a "service relaunched" notice');
          row(
            'log',
            `./start-gizmo.sh logs ${dim(`(${logFile}; relaunch output ${relaunchLog})`)}`,
          );
          return 0;
        }
        debugLog(result.problem);
      } else if (exit && exit[1] !== '0') {
        console.error(red(`✗ the new service did not start (exit ${exit[1]})`));
        printLogTail(relaunchLog, 25);
        console.error('Fix the problem, then run ./start-gizmo.sh (-debug for details).');
        return 1;
      } else say('old service stopped; starting the new one');
    }
    await sleep(300);
  }
  console.error(red(`✗ the relaunch did not finish within ${duration(timeoutMs)}`));
  printLogTail(relaunchLog, 25);
  console.error('Check ./start-gizmo.sh status; if nothing runs, start it with ./start-gizmo.sh.');
  return 1;
}

// ------------------------------------------------------------------ dispatch

const [command = 'help', ...rest] = process.argv.slice(2);
const { own, dev } = splitArgs(rest);
switch (command) {
  case 'run':
    await run(own, dev);
    break;
  case 'launch': {
    const code = await launch(own, dev);
    if (code !== 0 && tail()) console.error(`\nlast log lines:\n${tail(15)}`);
    process.exit(code);
    break;
  }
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
  case 'stop':
    process.exit(await stop());
    break;
  case 'restart':
    debugOn = own.includes('--debug');
    process.exit(own.includes('--service') ? await relaunch() : await restart(own));
    break;
  case 'selfcheck':
    process.exit(0);
    break;
  case 'skip':
    process.exit(await control('/skip', 'restart skipped', 'no restart countdown is running'));
    break;
  case 'logs':
    process.exit(logs(own));
    break;
  default:
    console.error(`unknown command: ${command}`);
    process.exit(2);
}
