/**
 * Command line for the julia-studyfox dev service. `./start-gizmo.sh` calls this; it is not meant to be run directly.
 *
 *   run      supervise the Vite dev server in this process (what the background service executes)
 *   launch   start `run` detached from the terminal and wait until the app answers
 *   status | health [--wait N] | probe <url> | stop | restart | skip | logs
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Logger, rotateLog, type LogLevel } from './logger.ts';
import type { Snapshot } from './protocol.ts';
import { Service, type CommandSpec } from './service.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const stateDir = process.env['DAZ_SERVICE_DIR'] ?? join(root, 'data/.run/service');
const logFile = join(stateDir, 'service.log');
const stateFile = join(stateDir, 'service.json');
const version = process.env['DAZ_START_VERSION'] ?? 'dev';
const selfPath = fileURLToPath(import.meta.url);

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

function tail(lines = 20): string {
  try {
    return readFileSync(logFile, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');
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

async function control(
  path: '/restart' | '/skip',
  okText: string,
  failText: string,
): Promise<number> {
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
    process.exit(
      await control(
        '/restart',
        'restarting the dev server',
        'restart request failed (see ./start-gizmo.sh logs)',
      ),
    );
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
