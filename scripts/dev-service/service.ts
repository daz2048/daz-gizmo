import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type Dirent,
  type FSWatcher,
} from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, relative } from 'node:path';
import { scanDataFile, type DataFileInfo } from './dataScan.ts';
import type { Logger } from './logger.ts';
import type { DataNotice, Phase, RelaunchState, RestartRecord, Snapshot } from './protocol.ts';
import { classifyPath, isHashTracked, type DataKind } from './rules.ts';

export interface CommandSpec {
  cmd: string;
  args: string[];
  env?: Record<string, string>;
}

export interface ServiceOptions {
  root: string;
  stateDir: string;
  logger: Logger;
  version: string;
  /** Builds the dev-server command; `first` is true only for the very first launch (opens the browser). */
  childCommand: (ctx: { first: boolean }) => CommandSpec;
  /** Runs after the dev server stops when dependencies changed (installs, checks Node). */
  prepareCommand?: CommandSpec | null;
  /** Loads the supervisor code as it is on disk now; a failure stops a relaunch before the service is touched. */
  selfcheckCommand?: CommandSpec | null;
  /** Detached helper that stops this service and starts a new one; it outlives this process. */
  relaunchCommand?: CommandSpec | null;
  devArgs?: string[];
  port?: number;
  watch?: boolean;
  /** Length of the notice shown in the web UI before an automatic restart. */
  countdownMs?: number;
  /** Quiet time after the last change before the notice starts, so a git checkout or npm install settles. */
  settleMs?: number;
  stopTimeoutMs?: number;
  dataRescanMs?: number;
  /** Called after a clean shutdown; the CLI process exits there. Tests leave it empty. */
  onExit?: (code: number) => void;
}

interface Changed {
  reason: string;
  install: boolean;
  hash: string;
}

const STATE_FILE = 'service.json';
// eslint-disable-next-line no-control-regex -- stripping terminal colour codes from Vite output
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const MAX_DATA_NOTICES = 10;
const MAX_UNREADABLE_RETRIES = 5;
const CRASH_WINDOW_MS = 60_000;
const MAX_CRASHES = 5;
const SELFCHECK_TIMEOUT_MS = 30_000;
const RELAUNCH_LOG = 'relaunch.log';

function hashFile(path: string): string {
  try {
    return createHash('sha256').update(readFileSync(path)).digest('hex');
  } catch {
    return 'missing';
  }
}

export class Service {
  readonly opts: ServiceOptions;
  private readonly log: Logger;
  private readonly countdownMs: number;
  private readonly settleMs: number;
  private readonly stopTimeoutMs: number;

  private phase: Phase = 'starting';
  private child: ChildProcess | null = null;
  private childExpectedStop = false;
  private childReady = false;
  private childStartedAt = 0;
  private portBusyLine: string | null = null;
  private appUrl: string | null = null;
  private firstLaunch = true;
  private crashTimes: number[] = [];
  private backoffTimer: NodeJS.Timeout | null = null;
  private restarts = 0;
  private restartSeq = 0;
  private lastRestart: RestartRecord | null = null;
  private relaunchState: RelaunchState | null = null;
  private lastError: string | null = null;
  private startedAt = Date.now();

  private baseline = new Map<string, string>();
  private changed = new Map<string, Changed>();
  private dismissedKey: string | null = null;
  private settleTimer: NodeJS.Timeout | null = null;
  private countdownTimer: NodeJS.Timeout | null = null;
  private restartAt: number | null = null;
  private serviceNote: string | null = null;
  private serviceNoteHash = '';

  private knownData = new Map<string, { size: number; mtimeMs: number; hash: string }>();
  private dataNotices: DataNotice[] = [];
  private unreadableTries = new Map<string, number>();
  private dataTimer: NodeJS.Timeout | null = null;
  private dataPoll: NodeJS.Timeout | null = null;

  private server: Server | null = null;
  private clients = new Set<ServerResponse>();
  private keepAlive: NodeJS.Timeout | null = null;
  private watchers: FSWatcher[] = [];
  private shuttingDown = false;
  private restarting: Promise<void> | null = null;

  constructor(opts: ServiceOptions) {
    this.opts = opts;
    this.log = opts.logger;
    this.countdownMs = opts.countdownMs ?? 60_000;
    this.settleMs = opts.settleMs ?? 3_000;
    this.stopTimeoutMs = opts.stopTimeoutMs ?? 10_000;
  }

  /** Control endpoint URL, available after `start()`. */
  get url(): string {
    const address = this.server?.address() as AddressInfo | null;
    return address ? `http://127.0.0.1:${address.port}` : '';
  }

  async start(): Promise<void> {
    const { root } = this.opts;
    this.log.info(
      `service ${this.opts.version} starting: pid ${process.pid}, node ${process.version}, root ${root}`,
    );
    this.log.debug(
      `state dir ${this.opts.stateDir}, countdown ${this.countdownMs}ms, settle ${this.settleMs}ms`,
    );
    mkdirSync(this.opts.stateDir, { recursive: true });
    for (const dir of ['data/bundles', 'data/backups'])
      mkdirSync(join(root, dir), { recursive: true });

    this.buildBaseline();
    this.rescanData(false);
    await this.listen();
    if (this.opts.watch !== false) this.startWatching();
    this.dataPoll = setInterval(() => this.rescanData(true), this.opts.dataRescanMs ?? 30_000);
    this.keepAlive = setInterval(() => this.writeAll(': ping\n\n'), 15_000);
    this.startChild();
  }

  snapshot(): Snapshot {
    const skipped = this.changed.size > 0 && this.dismissedKey === this.changeKey();
    return {
      version: this.opts.version,
      phase: this.phase,
      pid: process.pid,
      startedAt: this.startedAt,
      restarts: this.restarts,
      lastError: this.lastError,
      appUrl: this.childReady ? this.appUrl : null,
      clients: this.clients.size,
      restart:
        this.changed.size === 0
          ? null
          : {
              reasons: [...this.changed.values()].map((c) => c.reason),
              install: [...this.changed.values()].some((c) => c.install),
              restartInMs:
                this.restartAt === null ? null : Math.max(0, this.restartAt - Date.now()),
              skipped,
            },
      devServerPid: this.child?.pid ?? null,
      lastRestart: this.lastRestart,
      service: this.serviceNote,
      serviceKey: this.serviceNote ? this.serviceNoteHash : null,
      relaunch: this.relaunchState,
      data: this.dataNotices,
    };
  }

  // ---------------------------------------------------------------- file events

  /** Entry point for watcher events and tests; `rel` is relative to the repository root. */
  handlePath(rel: string): void {
    const c = classifyPath(rel);
    switch (c.kind) {
      case 'ignore':
        this.log.debug(`ignored change: ${rel}`);
        return;
      case 'hmr':
        this.log.verbose(`app source changed (hot reload by Vite): ${rel}`);
        if (this.phase === 'failed') this.scheduleRecovery(rel);
        return;
      case 'data':
        this.log.verbose(`data file event: ${rel}`);
        this.scheduleDataRescan();
        return;
      case 'service':
        this.handleServiceFile(rel, c.reason ?? rel);
        return;
      case 'restart':
        this.handleRestartFile(rel, c.reason ?? rel, c.install === true);
        return;
    }
  }

  private buildBaseline(): void {
    const { root } = this.opts;
    const candidates: string[] = [];
    const addDir = (dir: string, recursive = false) => {
      let entries: Dirent[];
      try {
        entries = readdirSync(join(root, dir), { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const rel = dir ? `${dir}/${e.name}` : e.name;
        if (e.isFile()) candidates.push(rel);
        else if (e.isDirectory() && recursive) addDir(rel, true);
      }
    };
    addDir('');
    for (const group of ['apps', 'packages', 'tools']) {
      for (const e of this.safeDirs(group)) addDir(`${group}/${e}`);
    }
    addDir('scripts/dev-service', true);
    for (const rel of candidates) {
      if (isHashTracked(rel)) this.baseline.set(rel, hashFile(join(root, rel)));
    }
    this.log.debug(`baseline: ${this.baseline.size} tracked files`);
    this.log.verbose(`tracked for restart: ${[...this.baseline.keys()].join(', ')}`);
  }

  private safeDirs(dir: string): string[] {
    try {
      return readdirSync(join(this.opts.root, dir), { withFileTypes: true })
        .filter((e) => e.isDirectory() && e.name !== 'node_modules')
        .map((e) => e.name);
    } catch {
      return [];
    }
  }

  private handleRestartFile(rel: string, reason: string, install: boolean): void {
    const hash = hashFile(join(this.opts.root, rel));
    const base = this.baseline.get(rel) ?? 'missing';
    if (hash === base) {
      if (this.changed.delete(rel))
        this.log.info(`change reverted, no restart needed for it: ${rel}`);
      else this.log.verbose(`touched but content unchanged: ${rel}`);
      this.afterChangedUpdate();
      return;
    }
    this.log.info(`restart-worthy change: ${reason}`);
    this.log.debug(`${rel}: hash ${base.slice(0, 8)} -> ${hash.slice(0, 8)}`);
    this.changed.set(rel, { reason, install, hash });
    this.afterChangedUpdate();
  }

  private handleServiceFile(rel: string, reason: string): void {
    const hash = hashFile(join(this.opts.root, rel));
    if (this.baseline.get(rel) === hash) return;
    const key = `${rel}:${hash}`;
    if (this.serviceNoteHash === key) return;
    this.serviceNoteHash = key;
    this.serviceNote = `${reason}. Relaunch the service to use it (./start-gizmo.sh restart --service).`;
    this.log.warn(
      `${reason}; the running service keeps its old code until it is relaunched (./start-gizmo.sh restart --service)`,
    );
    this.broadcast();
  }

  private changeKey(): string {
    return [...this.changed.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([p, c]) => `${p}:${c.hash}`)
      .join('|');
  }

  private afterChangedUpdate(): void {
    this.clearTimers();
    if (this.changed.size === 0) {
      this.dismissedKey = null;
      this.log.info('no pending restart');
      this.broadcast();
      return;
    }
    if (this.dismissedKey === this.changeKey()) {
      this.log.verbose('pending change was already skipped; waiting for new changes');
      this.broadcast();
      return;
    }
    this.dismissedKey = null;
    this.settleTimer = setTimeout(() => this.startCountdown(), this.settleMs);
    this.broadcast();
  }

  private startCountdown(): void {
    this.settleTimer = null;
    if (this.phase === 'restarting' || this.phase === 'stopping') return;
    const reasons = [...this.changed.values()].map((c) => c.reason).join('; ');
    if (this.clients.size === 0) {
      this.log.info(`no web UI is open to show a notice; restarting now (${reasons})`);
      void this.restart('no-ui');
      return;
    }
    this.restartAt = Date.now() + this.countdownMs;
    this.log.info(
      `restart in ${Math.round(this.countdownMs / 1000)}s (${this.clients.size} UI client(s) notified): ${reasons}`,
    );
    this.countdownTimer = setTimeout(() => {
      void this.restart('countdown');
    }, this.countdownMs);
    this.broadcast();
  }

  private clearTimers(): void {
    for (const t of [this.settleTimer, this.countdownTimer]) if (t) clearTimeout(t);
    this.settleTimer = null;
    this.countdownTimer = null;
    this.restartAt = null;
  }

  private scheduleRecovery(rel: string): void {
    if (this.settleTimer || this.restarting) return;
    this.log.info(`dev server is down and ${rel} changed; trying to start it again`);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      void this.restart('recovery');
    }, this.settleMs);
  }

  // ---------------------------------------------------------------- commands

  /** Cancels the running countdown; the change stays listed until it is applied or reverted. */
  skip(source: string): boolean {
    if (this.changed.size === 0 || this.restartAt === null) return false;
    this.clearTimers();
    this.dismissedKey = this.changeKey();
    this.log.info(`restart skipped by ${source}; changes stay pending: ${this.describeChanged()}`);
    this.broadcast();
    return true;
  }

  restart(trigger: string): Promise<void> {
    if (this.shuttingDown) return Promise.resolve();
    this.restarting ??= this.doRestart(trigger).finally(() => {
      this.restarting = null;
    });
    return this.restarting;
  }

  private describeChanged(): string {
    return [...this.changed.values()].map((c) => c.reason).join('; ') || 'none';
  }

  /**
   * Replaces the whole service with the code now on disk. The new code must load first (self-check), so a
   * broken edit leaves this service running; then a detached helper stops this process and starts a new one.
   */
  async relaunch(source: string): Promise<boolean> {
    const spec = this.opts.relaunchCommand;
    if (!spec || this.shuttingDown) return false;
    const fail = (error: string) => {
      this.relaunchState = { step: 'failed', error, at: Date.now() };
      this.log.error(`service relaunch stopped, this service keeps running: ${error}`);
      this.broadcast();
      return false;
    };
    this.log.info(`service relaunch requested by ${source}; checking that the new code loads`);
    this.relaunchState = { step: 'checking', error: null, at: Date.now() };
    this.broadcast();
    if (this.opts.selfcheckCommand) {
      const problem = await this.runSelfcheck(this.opts.selfcheckCommand);
      if (problem) return fail(`the new service code does not load: ${problem}`);
    }
    const logPath = join(this.opts.stateDir, RELAUNCH_LOG);
    let out: number;
    try {
      out = openSync(logPath, 'w');
    } catch (e) {
      return fail(`cannot write ${logPath}: ${e instanceof Error ? e.message : String(e)}`);
    }
    try {
      const helper = spawn(spec.cmd, spec.args, {
        cwd: this.opts.root,
        env: { ...process.env, ...spec.env },
        detached: true,
        stdio: ['ignore', out, out],
      });
      helper.once('error', (e) => fail(`relaunch helper could not start: ${e.message}`));
      helper.unref();
      this.log.info(
        `relaunch helper pid ${helper.pid ?? '?'} will stop this service and start a new one (output: ${logPath})`,
      );
    } finally {
      closeSync(out);
    }
    this.relaunchState = { step: 'relaunching', error: null, at: Date.now() };
    this.broadcast();
    return true;
  }

  /** Null when the command exits 0 within the timeout, otherwise the reason with its last output lines. */
  private runSelfcheck(spec: CommandSpec): Promise<string | null> {
    return new Promise((resolve) => {
      const p = spawn(spec.cmd, spec.args, {
        cwd: this.opts.root,
        env: { ...process.env, ...spec.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      for (const s of [p.stdout, p.stderr]) s?.on('data', (c: Buffer) => (output += c.toString()));
      const timer = setTimeout(() => p.kill('SIGKILL'), SELFCHECK_TIMEOUT_MS);
      p.once('error', (e) => {
        clearTimeout(timer);
        resolve(e.message);
      });
      p.once('exit', (code, signal) => {
        clearTimeout(timer);
        if (code === 0) return resolve(null);
        const last = output.replace(ANSI, '').trim().split('\n').slice(-3).join(' | ');
        resolve(`exit ${code ?? signal}${last ? `: ${last}` : ''}`);
      });
    });
  }

  private async doRestart(trigger: string): Promise<void> {
    const began = Date.now();
    const needsInstall = [...this.changed.values()].some((c) => c.install);
    const record: RestartRecord = {
      id: ++this.restartSeq,
      trigger,
      reasons: [...this.changed.values()].map((c) => c.reason),
      install: needsInstall && !!this.opts.prepareCommand,
      step: 'stopping',
      startedAt: began,
      finishedAt: null,
      error: null,
    };
    this.lastRestart = record;
    this.log.info(
      `restart #${record.id} begins (trigger: ${trigger}; changes: ${this.describeChanged()})`,
    );
    this.clearTimers();
    if (this.backoffTimer) clearTimeout(this.backoffTimer);
    this.backoffTimer = null;
    this.setPhase('restarting');
    await this.stopChild();
    this.log.verbose(`dev server stopped after ${Date.now() - began}ms`);

    if (needsInstall && this.opts.prepareCommand) {
      this.setStep('installing');
      const ok = await this.runPrepare(this.opts.prepareCommand);
      if (!ok) {
        this.lastError = 'dependency install failed; see the log, fix it, then restart';
        this.log.error(this.lastError);
        this.setPhase('failed');
        return;
      }
    }
    this.setStep('starting');
    for (const rel of this.changed.keys()) {
      this.baseline.set(rel, hashFile(join(this.opts.root, rel)));
    }
    this.changed.clear();
    this.dismissedKey = null;
    this.crashTimes = [];
    this.lastError = null;
    this.restarts++;
    this.startChild();
    this.log.info(`dev server launched ${Date.now() - began}ms into restart #${record.id}`);
  }

  private setStep(step: RestartRecord['step']): void {
    const r = this.lastRestart;
    if (!r || r.finishedAt !== null) return;
    r.step = step;
    if (step === 'done' || step === 'failed') {
      r.finishedAt = Date.now();
      r.error = step === 'failed' ? (this.lastError ?? 'the dev server did not start') : null;
      const took = `${((r.finishedAt - r.startedAt) / 1000).toFixed(1)}s`;
      if (step === 'done')
        this.log.info(
          `restart #${r.id} done in ${took}: dev server pid ${this.child?.pid ?? '?'}, ${this.appUrl ?? 'address not reported'}`,
        );
      else this.log.error(`restart #${r.id} failed after ${took}: ${r.error}`);
    }
    this.broadcast();
  }

  private runPrepare(spec: CommandSpec): Promise<boolean> {
    const began = Date.now();
    this.log.info(`preparing: ${spec.cmd} ${spec.args.join(' ')}`);
    return new Promise((resolve) => {
      const p = spawn(spec.cmd, spec.args, {
        cwd: this.opts.root,
        env: { ...process.env, ...spec.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.pipeLines(p, 'prepare');
      p.once('error', (e) => {
        this.log.error(`prepare could not start: ${e.message}`);
        resolve(false);
      });
      p.once('exit', (code) => {
        this.log.info(`prepare exited ${code} after ${Date.now() - began}ms`);
        resolve(code === 0);
      });
    });
  }

  // ---------------------------------------------------------------- dev server child

  private pipeLines(p: ChildProcess, tag: string): void {
    for (const stream of [p.stdout, p.stderr]) {
      if (!stream) continue;
      let buffer = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk: string) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) this.onChildLine(tag, line.replace(ANSI, ''));
      });
      stream.on('end', () => {
        if (buffer) this.onChildLine(tag, buffer.replace(ANSI, ''));
      });
    }
  }

  private onChildLine(tag: string, line: string): void {
    if (!line.trim()) return;
    this.log.info(`[${tag}] ${line}`);
    if (tag === 'vite' && /already in use|Found another Vite dev process/i.test(line))
      this.portBusyLine = line.trim();
    const local = tag === 'vite' ? /Local:\s+(https?:\/\/\S+)/.exec(line) : null;
    if (local?.[1]) this.appUrl = local[1].replace(/\/$/, '');
    if (tag === 'vite' && !this.childReady && /Local:|ready in/.test(line)) {
      this.childReady = true;
      this.log.info(
        `dev server ready ${Math.round((Date.now() - this.childStartedAt) / 100) / 10}s after launch`,
      );
      if (this.phase === 'starting' || this.phase === 'restarting') this.setPhase('running');
    }
  }

  private startChild(): void {
    if (this.shuttingDown) return;
    const spec = this.opts.childCommand({ first: this.firstLaunch });
    this.firstLaunch = false;
    const env = { ...process.env, ...spec.env, VITE_DAZ_SERVICE_URL: this.url };
    this.log.info(`starting dev server: ${spec.cmd} ${spec.args.join(' ')}`);
    this.log.debug(
      `dev server env additions: ${Object.keys(spec.env ?? {}).join(', ') || 'none'}; service url ${this.url}`,
    );
    this.childReady = false;
    this.portBusyLine = null;
    this.appUrl = null;
    this.childStartedAt = Date.now();
    this.childExpectedStop = false;
    this.setPhase('starting');
    // Own process group: stopping kills npm, the shell and Vite together.
    const p = spawn(spec.cmd, spec.args, {
      cwd: this.opts.root,
      env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = p;
    this.pipeLines(p, 'vite');
    p.once('error', (e) => {
      this.log.error(`dev server could not start: ${e.message}`);
    });
    p.once('exit', (code, signal) => this.onChildExit(p, code, signal));
    this.log.verbose(`dev server pid ${p.pid ?? 'unknown'}`);
  }

  private onChildExit(p: ChildProcess, code: number | null, signal: NodeJS.Signals | null): void {
    if (this.child !== p) return;
    this.child = null;
    this.log.info(`dev server exited (code ${code ?? 'none'}, signal ${signal ?? 'none'})`);
    if (this.childExpectedStop || this.shuttingDown) return;
    if (code === 0 && signal === null) {
      this.log.info('dev server ended cleanly; stopping the service');
      void this.shutdown(0, 'dev server exited cleanly');
      return;
    }
    if (this.portBusyLine) {
      // Retrying cannot help: another process owns the fixed port or this project's dev lock.
      this.lastError = `${this.portBusyLine} Stop that process, then run ./start-gizmo.sh restart`;
      this.log.error(this.lastError);
      this.setPhase('failed');
      return;
    }
    const now = Date.now();
    this.crashTimes = [...this.crashTimes.filter((t) => now - t < CRASH_WINDOW_MS), now];
    if (this.crashTimes.length >= MAX_CRASHES) {
      this.lastError = `dev server crashed ${MAX_CRASHES} times in a minute; fix the error in the log, then save a file or run ./start-gizmo.sh restart`;
      this.log.error(this.lastError);
      this.setPhase('failed');
      return;
    }
    const delay = Math.min(30_000, 1000 * 2 ** (this.crashTimes.length - 1));
    this.lastError = `dev server crashed (code ${code ?? signal}); retrying in ${delay / 1000}s`;
    this.log.warn(this.lastError);
    this.setPhase('starting');
    this.backoffTimer = setTimeout(() => {
      this.backoffTimer = null;
      this.startChild();
    }, delay);
  }

  private stopChild(): Promise<void> {
    const p = this.child;
    if (!p || p.pid === undefined) return Promise.resolve();
    this.childExpectedStop = true;
    return new Promise((resolve) => {
      const kill = (signal: NodeJS.Signals) => {
        try {
          process.kill(-(p.pid as number), signal);
        } catch {
          // already gone
        }
      };
      const force = setTimeout(() => {
        this.log.warn(`dev server ignored SIGTERM for ${this.stopTimeoutMs}ms; sending SIGKILL`);
        kill('SIGKILL');
      }, this.stopTimeoutMs);
      p.once('exit', () => {
        clearTimeout(force);
        resolve();
      });
      kill('SIGTERM');
    });
  }

  // ---------------------------------------------------------------- data files (cards)

  private scheduleDataRescan(): void {
    if (this.dataTimer) clearTimeout(this.dataTimer);
    this.dataTimer = setTimeout(() => {
      this.dataTimer = null;
      this.rescanData(true);
    }, 1000);
  }

  /** Compares data/bundles and data/backups with what was seen before; `notify` is false for the first pass. */
  rescanData(notify: boolean): void {
    const seen = new Set<string>();
    let retry = false;
    for (const dir of ['bundles', 'backups']) {
      let names: string[];
      try {
        names = readdirSync(join(this.opts.root, 'data', dir));
      } catch {
        continue;
      }
      for (const name of names) {
        const rel = `data/${dir}/${name}`;
        const c = classifyPath(rel);
        if (c.kind !== 'data' || !c.dataKind) continue;
        seen.add(rel);
        const abs = join(this.opts.root, rel);
        let stats;
        try {
          stats = statSync(abs);
        } catch {
          continue;
        }
        const known = this.knownData.get(rel);
        if (known && known.size === stats.size && known.mtimeMs === stats.mtimeMs) continue;
        const info = scanDataFile(abs, name);
        if (!info.readable && notify) {
          const tries = (this.unreadableTries.get(rel) ?? 0) + 1;
          this.unreadableTries.set(rel, tries);
          if (tries < MAX_UNREADABLE_RETRIES) {
            this.log.verbose(`${rel} not readable yet (${info.problem}); retry ${tries}`);
            retry = true;
            continue;
          }
        }
        this.unreadableTries.delete(rel);
        this.knownData.set(rel, { size: info.size, mtimeMs: info.mtimeMs, hash: info.hash });
        if (!notify) {
          this.log.verbose(`data baseline: ${rel} ${this.describeData(info)}`);
          continue;
        }
        if (known && known.hash === info.hash) continue;
        this.noticeData(rel, c.dataKind, known ? 'changed' : 'new', info);
      }
    }
    for (const rel of [...this.knownData.keys()]) {
      if (!seen.has(rel)) {
        this.knownData.delete(rel);
        this.log.info(`data file removed: ${rel}`);
      }
    }
    if (retry) {
      if (this.dataTimer) clearTimeout(this.dataTimer);
      this.dataTimer = setTimeout(() => {
        this.dataTimer = null;
        this.rescanData(true);
      }, 2000);
    }
  }

  private describeData(info: DataFileInfo): string {
    return info.readable
      ? `${info.decks} deck(s), ${info.cards} card(s), bundle v${info.version ?? '?'}, ${info.source ?? 'unknown source'}, hash ${info.hash}`
      : `unreadable: ${info.problem}, hash ${info.hash}`;
  }

  private noticeData(
    rel: string,
    kind: DataKind,
    status: DataNotice['status'],
    info: DataFileInfo,
  ): void {
    const notice: DataNotice = {
      id: `${rel}:${info.hash}`,
      path: rel,
      kind,
      status: info.readable ? status : 'unreadable',
      decks: info.decks,
      cards: info.cards,
      version: info.version,
      source: info.source,
      problem: info.problem,
      detectedAt: Date.now(),
    };
    this.log.info(`data ${notice.status}: ${rel} (${this.describeData(info)})`);
    this.dataNotices = [notice, ...this.dataNotices.filter((n) => n.path !== rel)].slice(
      0,
      MAX_DATA_NOTICES,
    );
    this.broadcast();
  }

  // ---------------------------------------------------------------- watching

  private startWatching(): void {
    const { root } = this.opts;
    const targets = new Set<string>(['', 'data/bundles', 'data/backups', 'scripts/dev-service']);
    for (const group of ['apps', 'packages', 'tools']) {
      targets.add(group);
      for (const d of this.safeDirs(group)) targets.add(`${group}/${d}`);
    }
    for (const dir of targets) {
      const abs = join(root, dir);
      if (!existsSync(abs)) continue;
      try {
        const w = watch(abs, { recursive: dir === 'scripts/dev-service' }, (_event, filename) => {
          if (!filename) return;
          this.handlePath(relative(root, join(abs, filename.toString())));
        });
        w.on('error', (e) => this.log.warn(`watcher for ${dir || '.'} failed: ${e.message}`));
        this.watchers.push(w);
      } catch (e) {
        this.log.warn(`cannot watch ${dir || '.'}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    this.log.info(
      `watching ${this.watchers.length} locations for restart-worthy changes and new card files`,
    );
    this.log.verbose(`watched: ${[...targets].map((t) => t || '.').join(', ')}`);
  }

  // ---------------------------------------------------------------- web UI channel

  private setPhase(phase: Phase): void {
    if (this.phase === phase) return;
    this.log.debug(`phase ${this.phase} -> ${phase}`);
    this.phase = phase;
    if (phase === 'running') this.setStep('done');
    else if (phase === 'failed') this.setStep('failed');
    this.broadcast();
  }

  private writeAll(chunk: string): void {
    for (const res of this.clients) res.write(chunk);
  }

  private broadcast(): void {
    if (this.clients.size > 0) {
      this.writeAll(`event: state\ndata: ${JSON.stringify(this.snapshot())}\n\n`);
    }
  }

  private listen(): Promise<void> {
    this.server = createServer((req, res) => this.handleHttp(req, res));
    return new Promise((resolve, reject) => {
      const server = this.server as Server;
      server.once('error', reject);
      server.listen(this.opts.port ?? 0, '127.0.0.1', () => {
        server.off('error', reject);
        this.log.info(`control endpoint ${this.url} (local only)`);
        this.writeStateFile();
        resolve();
      });
    });
  }

  private writeStateFile(): void {
    const file = join(this.opts.stateDir, STATE_FILE);
    const tmp = `${file}.tmp`;
    writeFileSync(
      tmp,
      JSON.stringify({
        pid: process.pid,
        url: this.url,
        startedAt: this.startedAt,
        version: this.opts.version,
        devArgs: this.opts.devArgs ?? [],
      }),
    );
    renameSync(tmp, file);
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const host = req.headers.host ?? '';
    const origin = req.headers.origin;
    const url = new URL(req.url ?? '/', 'http://x');
    this.log.debug(`http ${req.method} ${url.pathname} origin=${origin ?? '-'} host=${host}`);
    // Only loopback hosts and local pages may talk to this endpoint (blocks DNS rebinding and other websites).
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || (origin && !ORIGIN.test(origin))) {
      this.log.warn(
        `rejected request ${req.method} ${url.pathname} (host ${host}, origin ${origin ?? '-'})`,
      );
      res.writeHead(403).end();
      return;
    }
    const cors: Record<string, string> = origin
      ? {
          'Access-Control-Allow-Origin': origin,
          'Access-Control-Allow-Headers': 'X-Daz-Service',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          Vary: 'Origin',
        }
      : {};
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors).end();
      return;
    }
    if (req.method === 'GET' && url.pathname === '/status') {
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify(this.snapshot()));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/events') {
      res.writeHead(200, {
        ...cors,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      this.clients.add(res);
      this.log.verbose(`web UI connected (${this.clients.size} open)`);
      res.write(`event: state\ndata: ${JSON.stringify(this.snapshot())}\n\n`);
      req.on('close', () => {
        this.clients.delete(res);
        this.log.verbose(`web UI disconnected (${this.clients.size} open)`);
      });
      return;
    }
    if (req.method === 'POST' && req.headers['x-daz-service'] === '1') {
      const source = origin ? 'web UI' : 'command line';
      if (url.pathname === '/restart') {
        this.log.info(`restart requested by ${source}`);
        void this.restart(source);
        res.writeHead(202, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: this.lastRestart?.id ?? null }));
        return;
      }
      if (url.pathname === '/relaunch') {
        const busy = this.relaunchState && this.relaunchState.step !== 'failed';
        if (busy || this.shuttingDown || !this.opts.relaunchCommand) {
          res.writeHead(409, cors).end();
          return;
        }
        res.writeHead(202, cors).end();
        void this.relaunch(source);
        return;
      }
      if (url.pathname === '/skip') {
        const skipped = this.skip(source);
        res.writeHead(skipped ? 200 : 409, cors).end();
        return;
      }
    }
    res.writeHead(404, cors).end();
  }

  // ---------------------------------------------------------------- shutdown

  async shutdown(code: number, why: string): Promise<void> {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    this.log.info(`stopping service (${why})`);
    this.setPhase('stopping');
    this.clearTimers();
    for (const t of [this.backoffTimer, this.dataTimer]) if (t) clearTimeout(t);
    for (const t of [this.dataPoll, this.keepAlive]) if (t) clearInterval(t);
    for (const w of this.watchers) w.close();
    await this.stopChild();
    for (const res of this.clients) res.end();
    this.clients.clear();
    await new Promise<void>((resolve) => {
      if (!this.server) return resolve();
      this.server.close(() => resolve());
      this.server.closeAllConnections();
    });
    rmSync(join(this.opts.stateDir, STATE_FILE), { force: true });
    this.log.info('service stopped');
    this.opts.onExit?.(code);
  }
}
