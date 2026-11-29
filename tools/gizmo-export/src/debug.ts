import { scrubText } from './redact.ts';

const TAIL_LINES = 30;

/**
 * `-debug` diagnostics on stderr: timings, paths, counts. Messages are scrubbed of URL
 * secrets, and callers must never pass card text or credentials.
 */
export class DebugLog {
  private readonly started = Date.now();
  private readonly ring: string[] = [];

  constructor(
    readonly enabled: boolean,
    private readonly write: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
  ) {}

  log(message: string): void {
    const line = `[debug +${Date.now() - this.started}ms] ${scrubText(message)}`;
    this.ring.push(line);
    if (this.ring.length > TAIL_LINES) this.ring.shift();
    if (this.enabled) this.write(line);
  }

  async time<T>(label: string, work: () => Promise<T>): Promise<T> {
    const start = Date.now();
    try {
      return await work();
    } finally {
      this.log(`${label} took ${Date.now() - start}ms`);
    }
  }

  tail(): string[] {
    return [...this.ring];
  }
}
