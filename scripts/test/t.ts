/** `npm run t`: the quick loop. Scoped to what changed (or to one area or workspace); never builds. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { AreaError, areaStages, fastStages, workspaceTestStage } from './areas.ts';
import { AREAS, WORKSPACES, type Stage } from './inventory.ts';
import { ROOT } from './root.ts';
import { normalizeArgv } from './run.ts';
import { runStages, shellLine } from './runner.ts';
import { err, out, say, seconds, warn } from './ui.ts';

const DEV_PORT = 5173;

function git(args: string[]): string[] {
  const raw = execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return raw.split('\0').filter(Boolean);
}

/** Files that differ from HEAD (staged, unstaged, deleted) plus new files that are not ignored. */
export function changedFiles(): string[] {
  const tracked = git(['diff', '--name-only', '-z', 'HEAD']);
  const untracked = git(['ls-files', '-z', '--others', '--exclude-standard']);
  return [...new Set([...tracked, ...untracked])].sort();
}

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: 'localhost' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

function printHelp(full: boolean): void {
  say('Usage: npm run t -- [core|web|export|scripts] [--area <name>]... [--e2e] [options]\n');
  say(
    out.cyan('julia-studyfox quick loop: seconds, scoped, no build, no browser by default') + '\n',
  );
  say(out.bold('QUICK START'));
  say(
    '  npm run t                       # changed files: Prettier, ESLint, tsc, related unit tests',
  );
  say('  npm run t -- --area study       # one area, its dependents, plus its unit tests');
  say("  npm run t -- --area study --e2e # also that area's Playwright specs (dev server)");
  say('  npm run t -- web                # every unit test of one workspace');
  say('  npm run t -- --list             # areas and what they cover\n');
  say(out.bold('OPTIONS'));
  say('  --area <name>    Area to run (repeatable); see --list');
  say("  --e2e            With --area: include the area's Playwright specs");
  say('  --list           Print the area map and exit');
  say('  -v, --verbose    Stream output');
  say('  -d, -debug       Timings, paths and log tails on stderr');
  say('  -h, --help       This help (add --full for the full guide)');
  if (!full) {
    say(out.dim('\nRun npm run t -- -h --full for details, troubleshooting and exit status.'));
    return;
  }
  say('\n' + out.bold('DETAILS'));
  say(
    '  Changed files are everything that differs from HEAD plus new untracked files. A change in',
  );
  say(
    '  packages/core (or tsconfig.base.json) widens to every workspace. Slow tests (start, scale)',
  );
  say('  are left out of the fast loop; their areas (start, db) and npm run verify run them.');
  say('  Every stage runs even if an earlier one fails, so you see all problems at once.');
  say('\n' + out.bold('TROUBLESHOOTING'));
  say(
    `  --e2e reuses any server already on port ${DEV_PORT}, which may belong to another checkout.`,
  );
  say('  Output is PARTIAL: it is never regression evidence. Run npm run verify before finishing.');
  say('\n' + out.bold('PRIVACY'));
  say('  Logs (.smoke/logs, gitignored) hold test output from synthetic data only.');
  say('\n' + out.bold('EXIT STATUS'));
  say('  0 all stages passed (or nothing changed)\n  1 a stage failed\n  2 bad option');
}

function printAreas(): void {
  const width = Math.max(...Object.keys(AREAS).map((n) => n.length));
  for (const [name, area] of Object.entries(AREAS)) {
    const more = area.alsoRun ? `  also: ${area.alsoRun.join(', ')}` : '';
    say(`${name.padEnd(width)}  ${area.source.join(', ')}${more}`);
  }
}

async function main(): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: normalizeArgv(process.argv.slice(2)),
      options: {
        area: { type: 'string', multiple: true },
        e2e: { type: 'boolean' },
        list: { type: 'boolean' },
        verbose: { type: 'boolean', short: 'v' },
        debug: { type: 'boolean', short: 'd' },
        help: { type: 'boolean', short: 'h' },
        full: { type: 'boolean' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch (e) {
    warn(err.red(`t: ${(e as Error).message}`));
    warn('  See npm run t -- -h');
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help || values.full) {
    printHelp(values.full === true);
    return 0;
  }
  if (values.list) {
    printAreas();
    return 0;
  }

  let stages: Stage[];
  try {
    if (positionals.length > 0) {
      stages = positionals.map((name) => {
        const ws = WORKSPACES.find((w) => w.name === name);
        if (!ws)
          throw new AreaError(
            `unknown workspace "${name}". Workspaces: ${WORKSPACES.map((w) => w.name).join(', ')}`,
          );
        return workspaceTestStage(ws, 'unit');
      });
    } else if ((values.area ?? []).length > 0) {
      stages = areaStages(values.area ?? [], { e2e: values.e2e === true });
    } else {
      stages = fastStages(changedFiles(), (f) => existsSync(join(ROOT, f)));
      if (stages.length === 0) {
        say(`${out.green('PASS')} nothing changed since HEAD, nothing to run.`);
        return 0;
      }
    }
  } catch (e) {
    if (!(e instanceof AreaError)) throw e;
    warn(err.red(`t: ${e.message}`));
    return 2;
  }

  if (stages.some((s) => s.id === 'area.e2e') && (await portInUse(DEV_PORT))) {
    warn(
      err.yellow(
        `t: port ${DEV_PORT} is in use; Playwright will test whatever is serving it (maybe another checkout).`,
      ),
    );
  }

  const summary = await runStages(stages, {
    verbose: values.verbose === true,
    debug: values.debug === true,
    keepGoing: true,
    rerunHints: (stage) => [shellLine(stage), 'npm run t -- -debug'],
    debugHint: 'Re-run with npm run t -- -debug for timings, paths and log tails.',
  });
  say(
    `${summary.ok ? out.green('PASS') : out.red('FAIL')} ${stages.length} stage(s) in ${seconds(summary.durationMs)}. ` +
      out.yellow('PARTIAL: not regression evidence. Run npm run verify before finishing.'),
  );
  return summary.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
