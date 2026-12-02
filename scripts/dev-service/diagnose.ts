/** Explains a failed start from the service log, so the start script knows whether retrying can help. No node imports. */

export type FailureKind = 'port' | 'deps' | 'not-app' | 'startup' | 'crash' | 'unknown';

export interface Diagnosis {
  kind: FailureKind;
  /** One sentence for the user. */
  summary: string;
  /** What to do about it. */
  hint: string;
  /** Log lines from the last start, errors first. */
  lines: string[];
}

const START_LINE = /\bservice \S+ starting: pid \d+/;
const PORT = /already in use|EADDRINUSE|Found another Vite dev process/i;
const DEPS =
  /Cannot find (module|package)|ERR_MODULE_NOT_FOUND|vite: (command )?not found|command not found: vite|npm (ERR!|error) (missing|code E)/i;
const CRASH = /crashed|uncaught exception|unhandled rejection/i;
const NOT_APP = /answered HTTP \d+|does not identify as the julia-studyfox app/i;
const NOT_READY =
  /did not report its address|dev server is (starting|restarting|stopping)|timed out waiting for the dev server/i;
const INTERESTING =
  /\b(ERROR|WARN)\b|error|ERR!|fail|cannot|not found|denied|EADDRINUSE|already in use|exception|✘/i;

/** Lines written since the service last started (the whole text when no start line is found). */
export function lastRun(log: string): string[] {
  const lines = log.trimEnd().split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (START_LINE.test(lines[i] ?? '')) return lines.slice(i);
  }
  return lines;
}

/** Up to `max` lines that look like problems, in log order; the last lines when nothing does. */
export function interestingLines(lines: string[], max = 12): string[] {
  const picked = lines.filter((l) => INTERESTING.test(l));
  return picked.length > 0 ? picked.slice(-max) : lines.slice(-Math.min(max, 8));
}

/**
 * Bare words given to Vite are read as the folder to serve (`vite start` serves ./start, so every page is a 404).
 * Values that follow an option (`--port 5174`, `--open /study`) are fine.
 */
export function strayArgs(viteArgs: string[]): string[] {
  return viteArgs.filter((a, i) => {
    if (a.startsWith('-')) return false;
    const prev = viteArgs[i - 1];
    return !(prev?.startsWith('-') && !prev.includes('='));
  });
}

export function diagnose(problem: string, log: string, viteArgs: string[]): Diagnosis {
  const run = lastRun(log);
  const text = run.join('\n');
  const lines = interestingLines(run);
  const stray = strayArgs(viteArgs);
  if (stray.length > 0 && NOT_APP.test(problem)) {
    return {
      kind: 'not-app',
      summary: `Vite was given ${stray.map((a) => `"${a}"`).join(', ')}, which it reads as the folder to serve, so the app is not there (${problem}).`,
      hint: 'Leave it out: commands are status, stop, restart, skip and logs; Vite options start with - or go after --.',
      lines,
    };
  }
  if (PORT.test(text)) {
    return {
      kind: 'port',
      summary: 'The port, or this project’s Vite lock, belongs to another process.',
      hint: 'Another free port is tried; to keep your data, stop the other process (lsof -iTCP:5173) and re-run.',
      lines,
    };
  }
  if (DEPS.test(text)) {
    return {
      kind: 'deps',
      summary: 'The dev server could not find a package: dependencies look missing or broken.',
      hint: 'Run ./start-gizmo.sh --install (or delete node_modules and re-run).',
      lines,
    };
  }
  if (NOT_READY.test(problem)) {
    return {
      kind: 'startup',
      summary: `Vite did not publish a usable app address before the start check ended (${problem}).`,
      hint: 'Check for a pending restart or invalid Vite option in the log, then stop and start once more with -debug.',
      lines,
    };
  }
  if (NOT_APP.test(problem)) {
    return {
      kind: 'not-app',
      summary: `The reported port answers, but not with this checkout's Studyfox page (${problem}).`,
      hint: 'Inspect the port owner. If it is this checkout, check Vite options and VITE_BASE; otherwise stop that process before retrying.',
      lines,
    };
  }
  if (CRASH.test(text) || CRASH.test(problem)) {
    return {
      kind: 'crash',
      summary: `The dev server crashed (${problem}).`,
      hint: 'Fix the first error below, then re-run ./start-gizmo.sh.',
      lines,
    };
  }
  return {
    kind: 'unknown',
    summary: problem || 'The app did not start.',
    hint: 'Use the Fresh start commands below; ./start-gizmo.sh -debug adds timings, state and the port owner.',
    lines,
  };
}
