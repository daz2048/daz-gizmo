import { appendFileSync, existsSync, renameSync, rmSync, statSync } from 'node:fs';

export type LogLevel = 'error' | 'warn' | 'info' | 'verbose' | 'debug';

const ORDER: Record<LogLevel, number> = { error: 0, warn: 1, info: 2, verbose: 3, debug: 4 };

export const MAX_LOG_BYTES = 5 * 1024 * 1024;
export const KEPT_LOGS = 3;

/** service.log -> service.log.1 -> ... so the log never grows without bound. */
export function rotateLog(file: string, maxBytes = MAX_LOG_BYTES, keep = KEPT_LOGS): boolean {
  if (!existsSync(file) || statSync(file).size < maxBytes) return false;
  rmSync(`${file}.${keep}`, { force: true });
  for (let i = keep - 1; i >= 1; i--) {
    if (existsSync(`${file}.${i}`)) renameSync(`${file}.${i}`, `${file}.${i + 1}`);
  }
  renameSync(file, `${file}.1`);
  return true;
}

export interface LoggerOptions {
  file: string;
  /** Lines at or below this level are written to the file. */
  level: LogLevel;
  /** Also print to the terminal (foreground mode, or debug on stderr). */
  echo?: (line: string, level: LogLevel) => void;
  now?: () => Date;
}

/**
 * Timestamped one-line records. Messages describe what the service did (events, counts, file names,
 * durations); callers must never pass card content, tokens or cookies.
 */
export class Logger {
  private readonly opts: LoggerOptions;
  private bytes = 0;

  constructor(opts: LoggerOptions) {
    this.opts = opts;
  }

  enabled(level: LogLevel): boolean {
    return ORDER[level] <= ORDER[this.opts.level];
  }

  log(level: LogLevel, message: string): void {
    if (!this.enabled(level)) return;
    const stamp = (this.opts.now?.() ?? new Date()).toISOString();
    const line = `${stamp} ${level.toUpperCase().padEnd(7)} ${message}`;
    try {
      appendFileSync(this.opts.file, `${line}\n`);
      this.bytes += line.length + 1;
      if (this.bytes > MAX_LOG_BYTES) {
        this.bytes = 0;
        if (rotateLog(this.opts.file)) this.log('info', 'log rotated');
      }
    } catch {
      // A full disk must not take the service down.
    }
    this.opts.echo?.(line, level);
  }

  error = (m: string) => this.log('error', m);
  warn = (m: string) => this.log('warn', m);
  info = (m: string) => this.log('info', m);
  verbose = (m: string) => this.log('verbose', m);
  debug = (m: string) => this.log('debug', m);
}
