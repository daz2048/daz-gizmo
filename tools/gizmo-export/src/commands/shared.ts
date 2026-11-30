import type { BlockedRequest, ObservedRequest } from '../browser.ts';
import type { DebugLog } from '../debug.ts';
import type { DataPaths } from '../paths.ts';

export { CliError } from '../errors.ts';

export interface CommandEnv {
  paths: DataPaths;
  debug: DebugLog;
}

export const SET_API_HOSTS_HINT =
  'npm run cli -w @julia-studyfox/gizmo-export -- config set apiHosts <host> [<host>...]';

export interface CountedRequest {
  method: string;
  pattern: string;
  count: number;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function tally(counts: Map<string, number>): CountedRequest[] {
  return [...counts.entries()]
    .map(([key, count]) => {
      const space = key.indexOf(' ');
      return { method: key.slice(0, space), pattern: key.slice(space + 1), count };
    })
    .sort((a, b) => compareText(`${a.method} ${a.pattern}`, `${b.method} ${b.pattern}`));
}

/** Requests aborted by `--strict-guard`. Only methods and URL patterns are kept. */
export class BlockedLog {
  private readonly counts = new Map<string, number>();

  add(blocked: BlockedRequest): void {
    const key = `${blocked.method} ${blocked.pattern}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
  }

  entries(): CountedRequest[] {
    return tally(this.counts);
  }
}

const READ_ONLY = new Set(['GET', 'HEAD']);

/** Non-GET/HEAD requests the page made, by method + URL pattern. Bodies are never inspected. */
export class NonGetLog {
  private readonly counts = new Map<string, number>();

  add(observed: Pick<ObservedRequest, 'method' | 'pattern'>): void {
    const method = observed.method.toUpperCase();
    if (READ_ONLY.has(method)) return;
    const key = `${method} ${observed.pattern}`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
  }

  entries(): CountedRequest[] {
    return tally(this.counts);
  }
}

export interface RequestSummary {
  strictGuard: boolean;
  blocked: BlockedLog;
  nonGet: NonGetLog;
}

/** End-of-run report so the user can see whether the SPA used POST/PUT/... for reads or writes. */
export function requestSummaryLines(summary: RequestSummary): string[] {
  const lines = [''];
  const nonGet = summary.nonGet.entries();
  if (nonGet.length === 0) {
    lines.push('Non-GET requests the page made: none.');
  } else {
    lines.push(
      'Non-GET requests the page made (method + URL pattern only; request bodies are never read or logged):',
    );
    for (const e of nonGet) lines.push(`  ${e.method} ${e.pattern} x${e.count}`);
    lines.push(
      summary.strictGuard
        ? 'All of these were aborted by --strict-guard.'
        : "None were blocked: the app ran as a normal browser session. A POST can be a read (GraphQL/tRPC) or a write; any write is the app's own behaviour, not this tool's.",
    );
  }
  if (summary.strictGuard) {
    const offList = summary.blocked.entries().filter((e) => READ_ONLY.has(e.method));
    if (offList.length > 0) {
      lines.push('Also aborted by --strict-guard (XHR/fetch to hosts that are not allowlisted):');
      for (const e of offList) lines.push(`  ${e.method} ${e.pattern} x${e.count}`);
    }
    lines.push('If the app misbehaved, re-run without --strict-guard.');
  }
  return lines;
}

export function printRequestSummary(summary: RequestSummary): void {
  requestSummaryLines(summary).forEach((line) => console.log(line));
}

/** Counter that rewrites one line on a TTY and prints sparse lines otherwise. */
export function liveCounter(label: string): (count: number, extra?: string) => void {
  return (count, extra = '') => {
    const text = `  ${label}: ${count}${extra ? `  (${extra})` : ''}`;
    if (process.stdout.isTTY) process.stdout.write(`\r${text}   `);
    else if (count % 25 === 0) console.log(text);
  };
}
