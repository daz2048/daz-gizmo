import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { VERIFY_STAGES, type Stage } from './inventory.ts';
import { runStages, shellLine } from './runner.ts';
import { err, out, say, seconds, warn } from './ui.ts';

export function matchesGlob(id: string, glob: string): boolean {
  const pattern = glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp(`^${pattern}$`).test(id);
}

export class UsageError extends Error {}

export interface Selection {
  stages: Stage[];
  partial: boolean;
}

/** Applies `--only` and `--from`; either one makes the run partial. */
export function selectStages(all: Stage[], only: string[], from: string | undefined): Selection {
  let stages = all;
  if (from !== undefined) {
    const index = all.findIndex((s) => s.id === from);
    if (index === -1) throw new UsageError(`unknown stage "${from}" (see --list)`);
    stages = all.slice(index);
  }
  if (only.length > 0) {
    for (const glob of only) {
      if (!all.some((s) => matchesGlob(s.id, glob))) {
        throw new UsageError(`no stage matches "${glob}" (see --list)`);
      }
    }
    stages = stages.filter((s) => only.some((g) => matchesGlob(s.id, g)));
  }
  return { stages, partial: stages.length !== all.length };
}

function printHelp(full: boolean): void {
  say('Usage: npm run verify -- [options]\n');
  say(out.cyan('julia-studyfox verify: every quality gate, from one inventory') + '\n');
  say(out.bold('QUICK START'));
  say('  npm run verify                       # all stages, fail-fast, one line per stage');
  say('  npm run verify -- --list             # stage IDs, tiers and estimates; runs nothing');
  say("  npm run verify -- --only 'unit.*'    # filtered run, labelled PARTIAL");
  say('  npm run verify -- --from build.app   # resume after a failure, labelled PARTIAL');
  say('  npm run verify -- --keep-going       # run every stage, list all failures at the end\n');
  say(out.bold('OPTIONS'));
  say('  --list           List stages and exit');
  say('  --only <glob>    Run stages whose ID matches (repeatable, * wildcard)');
  say('  --from <id>      Start at this stage');
  say('  --keep-going     Do not stop at the first failure');
  say('  -v, --verbose    Stream stage output');
  say('  -d, -debug       Timings, paths and log tails on stderr');
  say('  -h, --help       This help (add --full for the full guide)');
  if (!full) {
    say(out.dim('\nRun npm run verify -- -h --full for details, troubleshooting and exit status.'));
    return;
  }
  say('\n' + out.bold('DETAILS'));
  say('  Stages come from scripts/test/inventory.ts. Success prints one line per stage; a failure');
  say('  prints the last 60 log lines, the log path and rerun commands. Logs live in');
  say('  .smoke/logs/<time>/<stage-id>.log (newest 10 runs kept, gitignored) with a stages.jsonl.');
  say('  Quick loops: npm run t (changed files) and npm run t -- --area <name>.');
  say('\n' + out.bold('TROUBLESHOOTING'));
  say('  "Node 26 is required": run nvm use (or ./start-gizmo.sh once), then re-run.');
  say('  A filtered or resumed run is PARTIAL and is not regression evidence.');
  say('\n' + out.bold('PRIVACY'));
  say('  Logs hold test and tool output from synthetic data only; the live Gizmo steps never run.');
  say('\n' + out.bold('EXIT STATUS'));
  say('  0 all selected stages passed\n  1 a stage failed\n  2 bad option');
}

function printList(): void {
  const width = Math.max(...VERIFY_STAGES.map((s) => s.id.length));
  for (const s of VERIFY_STAGES) {
    say(
      `${s.id.padEnd(width)}  ${s.tier.padEnd(8)} ${String(s.estimateSec).padStart(4)}s  ` +
        `${s.ci.join(',').padEnd(11)} ${s.title}`,
    );
  }
  const total = VERIFY_STAGES.reduce((sum, s) => sum + s.estimateSec, 0);
  say(out.dim(`\n${VERIFY_STAGES.length} stages, about ${Math.round(total)}s (estimates).`));
}

export function normalizeArgv(argv: string[]): string[] {
  return argv.map((a) => (a === '-debug' ? '--debug' : a));
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: normalizeArgv(process.argv.slice(2)),
      options: {
        list: { type: 'boolean' },
        only: { type: 'string', multiple: true },
        from: { type: 'string' },
        'keep-going': { type: 'boolean' },
        verbose: { type: 'boolean', short: 'v' },
        debug: { type: 'boolean', short: 'd' },
        help: { type: 'boolean', short: 'h' },
        full: { type: 'boolean' },
      },
      strict: true,
    }));
  } catch (e) {
    warn(err.red(`verify: ${(e as Error).message}`));
    warn('  See npm run verify -- -h');
    return 2;
  }

  if (values.help || values.full) {
    printHelp(values.full === true);
    return 0;
  }
  if (values.list) {
    printList();
    return 0;
  }

  let selection: Selection;
  try {
    selection = selectStages(VERIFY_STAGES, values.only ?? [], values.from);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    warn(err.red(`verify: ${e.message}`));
    return 2;
  }

  const summary = await runStages(selection.stages, {
    verbose: values.verbose === true,
    debug: values.debug === true,
    keepGoing: values['keep-going'] === true,
    rerunHints: (stage) => [
      shellLine(stage),
      `npm run verify -- --only ${stage.id}`,
      `npm run verify -- --from ${stage.id}`,
    ],
    debugHint: 'Re-run with npm run verify -- -debug for timings, paths and log tails.',
  });

  if (!summary.ok) return 1;
  say(
    selection.partial
      ? `${out.yellow('PARTIAL')} ${selection.stages.length} of ${VERIFY_STAGES.length} stages passed in ${seconds(summary.durationMs)}: not regression evidence. Run npm run verify.`
      : `${out.green('All checks passed.')} ${VERIFY_STAGES.length} stages in ${seconds(summary.durationMs)}.`,
  );
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
