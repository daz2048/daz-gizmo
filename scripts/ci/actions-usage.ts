import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { err, out, say, warn } from '../test/ui.ts';

/** GitHub Free includes 2,000 Linux runner minutes a month for private repositories; public ones are free. */
export const FREE_MINUTES = 2000;
export const WARN_RATIO = 0.75;

export class UsageError extends Error {}

export type Fetch = (path: string) => Promise<unknown>;

interface Job {
  started_at: string | null;
  completed_at: string | null;
}

interface Run {
  id: number;
  name: string | null;
}

export interface WorkflowUsage {
  workflow: string;
  runs: number;
  jobs: number;
  /** Wall-clock job time, as the runner saw it. */
  runnerMinutes: number;
  /** What a private repository would be charged: each job is rounded up to the next whole minute. */
  billedIfPrivate: number;
}

export interface Report {
  repo: string;
  month: string;
  isPrivate: boolean;
  workflows: WorkflowUsage[];
  runnerMinutes: number;
  billedIfPrivate: number;
  billed: number;
  /** Month-end estimate at the current pace; only for the month in progress. */
  projected: number | null;
  limit: number;
  apiCalls: number;
}

export function monthRange(month: string): { from: string; to: string; days: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  const year = Number(match?.[1]);
  const index = Number(match?.[2]) - 1;
  if (!match || index < 0 || index > 11) {
    throw new UsageError(`--month must be YYYY-MM, got "${month}"`);
  }
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(days).padStart(2, '0')}`, days };
}

export function jobMinutes(job: Job): number {
  if (!job.started_at || !job.completed_at) return 0;
  const ms = Date.parse(job.completed_at) - Date.parse(job.started_at);
  return Number.isFinite(ms) && ms > 0 ? ms / 60_000 : 0;
}

export async function collectUsage(
  fetch: Fetch,
  repo: string,
  month: string,
  limit: number,
  now = new Date(),
): Promise<Report> {
  const { from, to, days } = monthRange(month);
  let apiCalls = 0;
  const get = async <T>(path: string): Promise<T> => {
    apiCalls++;
    return (await fetch(path)) as T;
  };

  const { private: isPrivate } = await get<{ private: boolean }>(`repos/${repo}`);
  const runs: Run[] = [];
  for (let page = 1; ; page++) {
    const body = await get<{ total_count: number; workflow_runs: Run[] }>(
      `repos/${repo}/actions/runs?created=${from}..${to}&per_page=100&page=${page}`,
    );
    runs.push(...body.workflow_runs);
    if (body.workflow_runs.length < 100 || runs.length >= body.total_count) break;
  }

  const byWorkflow = new Map<string, WorkflowUsage>();
  for (const run of runs) {
    const name = run.name ?? 'unnamed';
    const usage = byWorkflow.get(name) ?? {
      workflow: name,
      runs: 0,
      jobs: 0,
      runnerMinutes: 0,
      billedIfPrivate: 0,
    };
    usage.runs++;
    const { jobs } = await get<{ jobs: Job[] }>(
      `repos/${repo}/actions/runs/${run.id}/jobs?filter=all&per_page=100`,
    );
    for (const job of jobs) {
      const minutes = jobMinutes(job);
      usage.jobs++;
      usage.runnerMinutes += minutes;
      usage.billedIfPrivate += Math.ceil(minutes);
    }
    byWorkflow.set(name, usage);
  }

  const workflows = [...byWorkflow.values()].sort((a, b) => b.billedIfPrivate - a.billedIfPrivate);
  const runnerMinutes = workflows.reduce((sum, w) => sum + w.runnerMinutes, 0);
  const billedIfPrivate = workflows.reduce((sum, w) => sum + w.billedIfPrivate, 0);
  const current = now.toISOString().slice(0, 7) === month;
  const daysElapsed = now.getUTCDate() - 1 + (now.getTime() % 86_400_000) / 86_400_000;
  return {
    repo,
    month,
    isPrivate,
    workflows,
    runnerMinutes,
    billedIfPrivate,
    billed: isPrivate ? billedIfPrivate : 0,
    // At least one day, so an early-morning run does not extrapolate a few minutes into thousands.
    projected: current ? Math.round((billedIfPrivate / Math.max(daysElapsed, 1)) * days) : null,
    limit,
    apiCalls,
  };
}

/** The report lines and whether the private allowance is at risk. */
export function formatReport(r: Report): { lines: string[]; atRisk: boolean } {
  const width = Math.max(8, ...r.workflows.map((w) => w.workflow.length));
  const row = (name: string, runs: string, jobs: string, runner: string, billed: string) =>
    `${name.padEnd(width)} ${runs.padStart(5)} ${jobs.padStart(5)} ${runner.padStart(11)} ${billed.padStart(11)}`;
  const lines = [
    `${out.cyan(`GitHub Actions minutes for ${r.repo}, ${r.month}`)}  ` +
      (r.isPrivate
        ? out.yellow('private: counts against the Free allowance')
        : out.green('public: standard runners are free')),
    '',
    row('WORKFLOW', 'RUNS', 'JOBS', 'RUNNER MIN', 'IF PRIVATE'),
  ];
  for (const w of r.workflows) {
    lines.push(
      row(
        w.workflow,
        String(w.runs),
        String(w.jobs),
        w.runnerMinutes.toFixed(1),
        String(w.billedIfPrivate),
      ),
    );
  }
  const sum = (key: 'runs' | 'jobs') => String(r.workflows.reduce((s, w) => s + w[key], 0));
  lines.push(
    out.bold(
      row('Total', sum('runs'), sum('jobs'), r.runnerMinutes.toFixed(1), String(r.billedIfPrivate)),
    ),
  );
  lines.push('');

  const share = (minutes: number) => `${Math.round((minutes / r.limit) * 100)}% of ${r.limit}`;
  lines.push(
    `Billed this month: ${r.billed} min ${r.isPrivate ? `(${share(r.billed)})` : '(public repository)'}`,
  );
  if (r.projected !== null) {
    lines.push(
      `At this pace, if private: about ${r.projected} min by month end (${share(r.projected)}).`,
    );
  }
  const atRisk = r.isPrivate && Math.max(r.billed, r.projected ?? 0) >= r.limit * WARN_RATIO;
  if (atRisk) {
    lines.push(
      out.yellow(
        `Warning: at or above ${WARN_RATIO * 100}% of the allowance. Keep the Pages deploy and cut the rest: ` +
          'keep PRs in draft while iterating, push less often, or run CI by hand ' +
          '(docs/09-github-pages.md#github-actions-minutes).',
      ),
    );
  }
  lines.push(
    out.dim(
      'This repository only. The allowance is shared by all your private repositories: see Settings → Billing.',
    ),
  );
  return { lines, atRisk };
}

function printHelp(full: boolean): void {
  say('Usage: npm run actions:usage -- [options]\n');
  say(out.cyan('julia-studyfox actions:usage: GitHub Actions minutes used this month') + '\n');
  say(out.bold('QUICK START'));
  say('  npm run actions:usage                      # this repository, this month');
  say('  npm run actions:usage -- --month 2026-11   # a past month');
  say('  npm run actions:usage -- --limit 3000      # warn against a different allowance\n');
  say(out.bold('OPTIONS'));
  say('  --month <YYYY-MM>     Month to total (UTC; default: this month)');
  say('  --repo <owner/name>   Repository (default: the one gh resolves here)');
  say(`  --limit <minutes>     Monthly allowance to compare with (default: ${FREE_MINUTES})`);
  say('  -d, -debug            Timings, API call count and the repository on stderr');
  say('  -h, --help            This help (add --full for the full guide)');
  if (!full) {
    say(
      out.dim(
        '\nRun npm run actions:usage -- -h --full for details, troubleshooting and exit status.',
      ),
    );
    return;
  }
  say('\n' + out.bold('DETAILS'));
  say('  Reads workflow runs and their jobs with gh api (GET only) and totals them per workflow.');
  say('  RUNNER MIN is wall-clock job time. IF PRIVATE rounds each job up to a whole minute, as');
  say('  GitHub bills private repositories. Public repositories pay nothing for standard runners.');
  say(
    `  It warns at ${WARN_RATIO * 100}% of the limit, by usage so far or by the month-end projection.`,
  );
  say('  Figures assume standard Linux runners, the only ones these workflows use.');
  say('\n' + out.bold('TROUBLESHOOTING'));
  say(
    '  "could not run gh": install the GitHub CLI and run gh auth login, then re-run with -debug.',
  );
  say('  Usage across all your repositories: Settings → Billing (or the billing usage API, which');
  say('  needs gh auth refresh -s user).');
  say('\n' + out.bold('PRIVACY'));
  say('  Read-only. Prints workflow names and minutes; never tokens, logs or commit contents.');
  say('\n' + out.bold('EXIT STATUS'));
  say('  0 report printed (also when it warns)\n  1 gh or the GitHub API failed\n  2 bad option');
}

const execFileAsync = promisify(execFile);

async function gh(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('gh', args, {
    env: { ...process.env, GH_PAGER: 'cat', NO_COLOR: '1' },
    maxBuffer: 32 * 1024 * 1024,
  });
  return stdout;
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: process.argv.slice(2).map((a) => (a === '-debug' ? '--debug' : a)),
      options: {
        month: { type: 'string' },
        repo: { type: 'string' },
        limit: { type: 'string' },
        debug: { type: 'boolean', short: 'd' },
        help: { type: 'boolean', short: 'h' },
        full: { type: 'boolean' },
      },
      strict: true,
    }));
  } catch (e) {
    warn(err.red(`actions:usage: ${(e as Error).message}`));
    warn('  See npm run actions:usage -- -h');
    return 2;
  }
  if (values.help || values.full) {
    printHelp(values.full === true);
    return 0;
  }

  const debug = values.debug === true;
  const month = values.month ?? new Date().toISOString().slice(0, 7);
  const limit = values.limit === undefined ? FREE_MINUTES : Number(values.limit);
  try {
    monthRange(month);
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new UsageError('--limit must be a positive whole number');
    }
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    warn(err.red(`actions:usage: ${e.message}`));
    return 2;
  }

  const started = Date.now();
  try {
    const repo =
      values.repo ??
      (await gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'])).trim();
    if (debug) warn(`[debug] repo=${repo} month=${month} limit=${limit}`);
    const report = await collectUsage(
      async (path) => JSON.parse(await gh(['api', path])) as unknown,
      repo,
      month,
      limit,
    );
    for (const line of formatReport(report).lines) say(line);
    if (debug) {
      warn(
        `[debug] ${report.apiCalls} API calls in ${((Date.now() - started) / 1000).toFixed(1)}s`,
      );
    }
    return 0;
  } catch (e) {
    warn(err.red('actions:usage: could not run gh or read the GitHub API.'));
    if (debug) {
      const failure = e as { message?: string; stderr?: string };
      warn(`[debug] ${failure.message ?? String(e)}`);
      if (failure.stderr) {
        warn(`[debug] gh stderr: ${failure.stderr.trim().split('\n').slice(-5).join(' | ')}`);
      }
    } else {
      warn('  Re-run with npm run actions:usage -- -debug for details.');
    }
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
