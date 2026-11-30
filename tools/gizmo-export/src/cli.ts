import { pathToFileURL } from 'node:url';
import { Command, InvalidArgumentError, Option } from 'commander';
import { CONFIG_KEYS, loadConfig } from './config.ts';
import { DebugLog } from './debug.ts';
import { KillSwitchError, Throttle, throttleFromDelays } from './guard.ts';
import { colorEnabled, renderHelp } from './help.ts';
import { resolveDataPaths } from './paths.ts';
import { scrubText } from './redact.ts';
import { CliError, type CommandEnv } from './commands/shared.ts';

const collect = (value: string, previous: string[]): string[] => [...previous, value];

const STRICT_GUARD_HELP =
  'Abort non-GET and off-allowlist XHR/fetch page requests (default: observe only; the app may break)';

function nonNegativeInt(label: string): (value: string) => number {
  return (value) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0)
      throw new InvalidArgumentError(`${label} must be a whole number`);
    return n;
  };
}

interface DelayOptions {
  minDelay?: number;
  maxDelay?: number;
}

const delayOptions = (command: Command): Command =>
  command
    .option(
      '--min-delay <ms>',
      'Shortest pause between requests (default 2000, minimum 1000)',
      nonNegativeInt('--min-delay'),
    )
    .option(
      '--max-delay <ms>',
      'Longest pause between requests (default 4000)',
      nonNegativeInt('--max-delay'),
    );

const throttleOf = (o: DelayOptions) => throttleFromDelays(o.minDelay, o.maxDelay);

/** Commands are imported lazily so offline ones (normalize, verify) never load Playwright. */
export function buildProgram(getEnv: () => CommandEnv): Command {
  const program = new Command('gizmo-export')
    .helpOption(false)
    .showHelpAfterError('(run with -h for help)')
    .description('Back up your own Gizmo flashcards into an ExportBundle');

  program
    .command('login')
    .helpOption(false)
    .description('Open a browser to log in by hand (2FA included)')
    .action(async () => (await import('./commands/login.ts')).runLogin(getEnv()));

  program
    .command('recon')
    .helpOption(false)
    .description('Record API payload shapes while you browse; writes docs/recon')
    .option(
      '--api-host <host>',
      'API host to record, repeatable (this run only)',
      collect,
      [] as string[],
    )
    .option(
      '--out <file>',
      'Where to write the shapes markdown (default docs/recon/network-shapes.md)',
    )
    .option('--strict-guard', STRICT_GUARD_HELP)
    .action(async (o: { apiHost: string[]; out?: string; strictGuard?: boolean }) => {
      const env = getEnv();
      const { runRecon } = await import('./commands/recon.ts');
      await runRecon(env, await loadConfig(env.paths), {
        apiHosts: o.apiHost,
        strictGuard: Boolean(o.strictGuard),
        ...(o.out ? { docsOut: o.out } : {}),
      });
    });

  const config = program
    .command('config')
    .helpOption(false)
    .description('Show or set the Gizmo-specific settings found by recon')
    .action(() => {
      process.stdout.write(renderHelp(program, 'config', { full: false, color: colorEnabled() }));
    });
  config
    .command('show')
    .helpOption(false)
    .description('Print the current config')
    .action(async () => (await import('./commands/config.ts')).runConfigShow(getEnv()));
  config
    .command('set')
    .helpOption(false)
    .description(`Set a key (${CONFIG_KEYS.join(', ')}); no value clears it`)
    .argument('<key>')
    .argument('[values...]')
    .action(async (key: string, values: string[]) =>
      (await import('./commands/config.ts')).runConfigSet(getEnv(), key, values),
    );

  delayOptions(
    program
      .command('extract')
      .helpOption(false)
      .description('Record the JSON the app fetches while it shows your decks')
      .addOption(
        new Option('--mode <mode>', 'assisted: you browse; auto: opt-in deck walker')
          .choices(['assisted', 'auto'])
          .default('assisted'),
      )
      .option('--resume <run-id>', 'Auto mode: continue a previous run')
      .option('--dry-run', 'Auto mode: list the decks that would be visited, then stop')
      .option('--limit <n>', 'Auto mode: visit at most n decks', nonNegativeInt('--limit'))
      .option('--include-public', 'Auto mode: also follow publicDeckLinkPattern from the config')
      .option('--strict-guard', STRICT_GUARD_HELP)
      .option(
        '--max-scrolls <n>',
        'Auto mode: scroll steps per page (default 60)',
        nonNegativeInt('--max-scrolls'),
        60,
      ),
  ).action(
    async (
      o: {
        mode: 'assisted' | 'auto';
        resume?: string;
        dryRun?: boolean;
        limit?: number;
        includePublic?: boolean;
        strictGuard?: boolean;
        maxScrolls: number;
      } & DelayOptions,
    ) => {
      const env = getEnv();
      const config = await loadConfig(env.paths);
      const strictGuard = Boolean(o.strictGuard);
      if (o.mode === 'assisted') {
        if (o.resume || o.dryRun || o.limit !== undefined || o.includePublic) {
          throw new CliError(
            '--resume, --dry-run, --limit and --include-public only apply to --mode auto',
          );
        }
        return (await import('./commands/extractAssisted.ts')).runExtractAssisted(env, config, {
          strictGuard,
        });
      }
      const { runExtractAuto } = await import('./commands/extractAuto.ts');
      return runExtractAuto(env, config, {
        dryRun: Boolean(o.dryRun),
        includePublic: Boolean(o.includePublic),
        strictGuard,
        maxScrolls: o.maxScrolls,
        throttle: throttleOf(o),
        scrollPause: new Throttle({ minMs: 1000, maxMs: 2000 }),
        ...(o.resume ? { resume: o.resume } : {}),
        ...(o.limit === undefined ? {} : { limit: o.limit }),
      });
    },
  );

  delayOptions(
    program
      .command('media')
      .helpOption(false)
      .description('Download images referenced by the raw responses')
      .option('--run <id|latest>', 'Raw run to scan', 'latest')
      .option('--dry-run', 'List what would be downloaded, then stop'),
  ).action(async (o: { run: string; dryRun?: boolean } & DelayOptions) => {
    const env = getEnv();
    const { runMedia } = await import('./commands/media.ts');
    await runMedia(env, await loadConfig(env.paths), {
      run: o.run,
      dryRun: Boolean(o.dryRun),
      throttle: throttleOf(o),
    });
  });

  program
    .command('normalize')
    .helpOption(false)
    .description('Turn a raw run (or a CSV) into a validated ExportBundle')
    .option('--run <id|latest>', 'Raw run to normalize (default latest)')
    .option('--csv <file>', 'Use a CSV with columns deck,front,back instead of a raw run')
    .option('--deck-column <name>', 'Header name of the deck column in the CSV', 'deck')
    .option('--mapper <name>', 'Force a mapper instead of auto-detecting')
    .option('--out <file>', 'Bundle path (default data/bundles/gizmo-export-<yyyymmdd>.json)')
    .option('--scraped-at <iso>', 'Override the scrape timestamp (default: run start / CSV mtime)')
    .action(
      async (o: {
        run?: string;
        csv?: string;
        deckColumn: string;
        mapper?: string;
        out?: string;
        scrapedAt?: string;
      }) => {
        const env = getEnv();
        const { runNormalize } = await import('./commands/normalize.ts');
        await runNormalize(env, await loadConfig(env.paths), {
          deckColumn: o.deckColumn,
          ...(o.run ? { run: o.run } : {}),
          ...(o.csv ? { csv: o.csv } : {}),
          ...(o.mapper ? { mapper: o.mapper } : {}),
          ...(o.out ? { out: o.out } : {}),
          ...(o.scrapedAt ? { scrapedAt: o.scrapedAt } : {}),
        });
      },
    );

  const snapshot = program
    .command('snapshot')
    .helpOption(false)
    .description('Create or compare dated, lossless Gizmo source snapshots')
    .action(() => {
      process.stdout.write(renderHelp(program, 'snapshot', { full: false, color: colorEnabled() }));
    });
  snapshot
    .command('create')
    .helpOption(false)
    .description('Archive deck-owned records from a raw run under imports_gizmo_ai')
    .option('--run <id|latest>', 'Raw run to archive', 'latest')
    .option('--out <dir>', 'Archive root (default imports_gizmo_ai)')
    .option('--previous <id|latest>', 'Previous snapshot to compare; defaults to the latest')
    .option('--root <id>', 'Owned root deck id, repeatable', collect, [] as string[])
    .action(async (o: { run: string; out?: string; previous?: string; root: string[] }) => {
      const { runSnapshotCreate } = await import('./commands/snapshot.ts');
      const env = getEnv();
      await runSnapshotCreate(
        env,
        {
          run: o.run,
          rootIds: o.root,
          ...(o.out ? { out: o.out } : {}),
          ...(o.previous ? { previous: o.previous } : {}),
        },
        await loadConfig(env.paths),
      );
    });
  snapshot
    .command('diff')
    .helpOption(false)
    .description('Compare two source snapshots without changing app data')
    .argument('<previous-id>')
    .argument('<current-id>')
    .option('--out <file>', 'Write the JSON diff instead of printing it')
    .option('--archive <dir>', 'Archive root (default imports_gizmo_ai)')
    .action(async (previous: string, current: string, o: { out?: string; archive?: string }) => {
      const { runSnapshotDiff } = await import('./commands/snapshot.ts');
      await runSnapshotDiff(getEnv(), {
        previous,
        current,
        ...(o.out ? { out: o.out } : {}),
        ...(o.archive ? { importsDir: o.archive } : {}),
      });
    });

  const catalog = program
    .command('catalog')
    .helpOption(false)
    .description('Generate built-in public deck bundles and Vite loaders')
    .action(() => {
      process.stdout.write(renderHelp(program, 'catalog', { full: false, color: colorEnabled() }));
    });
  catalog
    .command('build')
    .helpOption(false)
    .description('Split a verified bundle into the four root-deck catalog bundles')
    .option('--bundle <file|latest>', 'Verified source bundle', 'latest')
    .requiredOption('--snapshot <id>', 'Immutable imports_gizmo_ai snapshot id')
    .option('--root <id>', 'Root Gizmo deck id, repeatable', collect, [] as string[])
    .option('--out <dir>', 'Bundle output directory')
    .option('--web-source <file>', 'Generated TypeScript catalog module')
    .action(
      async (o: {
        bundle: string;
        snapshot: string;
        root: string[];
        out?: string;
        webSource?: string;
      }) => {
        const { runCatalogBuild } = await import('./commands/catalog.ts');
        await runCatalogBuild(getEnv(), {
          bundle: o.bundle,
          snapshot: o.snapshot,
          rootIds: o.root,
          ...(o.out ? { out: o.out } : {}),
          ...(o.webSource ? { webSource: o.webSource } : {}),
        });
      },
    );

  program
    .command('verify')
    .helpOption(false)
    .description('Check a bundle: schema, integrity, counts, media')
    .option('--bundle <file|latest>', 'Bundle to verify', 'latest')
    .option('--expected <file>', 'JSON {"Deck title": count} taken from the Gizmo UI')
    .option('--min-cards <n>', 'Fail if the bundle has fewer cards', nonNegativeInt('--min-cards'))
    .option('--strict', 'Treat warnings as failures')
    .action(
      async (o: { bundle: string; expected?: string; minCards?: number; strict?: boolean }) => {
        const { runVerify } = await import('./commands/verify.ts');
        await runVerify(getEnv(), {
          bundle: o.bundle,
          strict: Boolean(o.strict),
          ...(o.expected ? { expected: o.expected } : {}),
          ...(o.minCards === undefined ? {} : { minCards: o.minCards }),
        });
      },
    );

  return program;
}

/** `-debug` (single dash) is accepted as well as `--debug`; both are removed before parsing. */
export function splitDebugFlag(args: string[]): { debug: boolean; args: string[] } {
  const isDebug = (a: string) => a === '-debug' || a === '--debug';
  return { debug: args.some(isDebug), args: args.filter((a) => !isDebug(a)) };
}

/** Returns help text when the arguments ask for it (or name no command). */
export function helpFor(program: Command, args: string[], color: boolean): string | undefined {
  const asked = args.includes('-h') || args.includes('--help');
  if (!asked && args.length > 0) return undefined;
  const name = args.find((a) => program.commands.some((c) => c.name() === a));
  return renderHelp(program, name, { full: args.includes('--full'), color });
}

export async function main(argv: string[]): Promise<void> {
  const { debug: debugOn, args } = splitDebugFlag(argv);
  const debug = new DebugLog(debugOn);
  const program = buildProgram(() => ({ paths: resolveDataPaths(), debug }));

  const help = helpFor(program, args, colorEnabled());
  if (help !== undefined) {
    process.stdout.write(help);
    return;
  }
  try {
    await program.parseAsync(args, { from: 'user' });
  } catch (error) {
    process.exitCode = reportFailure(error, debugOn, debug);
  }
}

function reportFailure(error: unknown, debugOn: boolean, debug: DebugLog): number {
  if (error instanceof KillSwitchError) {
    console.error(scrubText(error.message));
    return 2;
  }
  const message = scrubText(error instanceof Error ? error.message : String(error));
  if (error instanceof CliError) {
    console.error(message);
    return error.exitCode;
  }
  console.error(`Failed: ${message}`);
  if (debugOn) {
    if (error instanceof Error && error.stack) console.error(scrubText(error.stack));
    debug.tail().forEach((line) => console.error(line));
  } else {
    console.error('Re-run with -debug for timings, paths and a log tail.');
  }
  return 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
