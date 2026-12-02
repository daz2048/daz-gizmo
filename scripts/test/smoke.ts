import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { EVIDENCE_PATH, worktreeFingerprint, writeEvidence } from './evidence.ts';
import { SMOKE_STAGES } from './inventory.ts';
import { normalizeArgv, selectStages, UsageError } from './run.ts';
import { runStages, shellLine } from './runner.ts';
import { err, out, say, seconds, warn } from './ui.ts';

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('Could not allocate a port');
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

function readEvidence(): Record<string, unknown> | undefined {
  try {
    return JSON.parse(readFileSync(EVIDENCE_PATH, 'utf8')) as Record<string, unknown>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

function help(): void {
  say('Usage: npm run smoke -- [options]\n');
  say(out.cyan('julia-studyfox smoke: full production-build regression evidence') + '\n');
  say('  npm run smoke                    # verify + production e2e + start smoke');
  say('  npm run smoke:check              # is the last full run valid for this worktree?');
  say('  npm run smoke -- --list          # stages, tiers and estimates');
  say("  npm run smoke -- --only 'browser.*' # diagnostic PARTIAL run");
  say('\nOnly an unfiltered, green run creates usable smoke evidence.');
}

async function checkEvidence(): Promise<number> {
  const evidence = readEvidence();
  if (
    evidence?.['status'] === 'success' &&
    evidence['partial'] === false &&
    evidence['fingerprint'] === worktreeFingerprint()
  ) {
    say(`${out.green('VALID')} smoke evidence matches this worktree.`);
    return 0;
  }
  warn(err.red('smoke:check: no valid full smoke evidence for this worktree'));
  return 1;
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: normalizeArgv(process.argv.slice(2)),
      options: {
        check: { type: 'boolean' },
        list: { type: 'boolean' },
        only: { type: 'string', multiple: true },
        from: { type: 'string' },
        'keep-going': { type: 'boolean' },
        verbose: { type: 'boolean', short: 'v' },
        debug: { type: 'boolean', short: 'd' },
        help: { type: 'boolean', short: 'h' },
      },
      strict: true,
    }));
  } catch (error) {
    warn(err.red(`smoke: ${(error as Error).message}`));
    return 2;
  }

  if (values.help) {
    help();
    return 0;
  }
  if (values.check) return checkEvidence();
  if (values.list) {
    const width = Math.max(...SMOKE_STAGES.map((stage) => stage.id.length));
    for (const stage of SMOKE_STAGES) {
      say(`${stage.id.padEnd(width)}  ${stage.tier.padEnd(8)}  ${stage.title}`);
    }
    return 0;
  }

  if (process.env['E2E_PORT'] === undefined) process.env['E2E_PORT'] = String(await freePort());

  let selection;
  try {
    selection = selectStages(SMOKE_STAGES, values.only ?? [], values.from);
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    warn(err.red(`smoke: ${error.message}`));
    return 2;
  }

  const initialFingerprint = worktreeFingerprint();
  const summary = await runStages(selection.stages, {
    verbose: values.verbose === true,
    debug: values.debug === true,
    keepGoing: values['keep-going'] === true,
    rerunHints: (stage) => [
      shellLine(stage),
      `npm run smoke -- --only ${stage.id}`,
      `npm run smoke -- --from ${stage.id}`,
    ],
    debugHint: 'Re-run with npm run smoke -- -debug for timings, paths and log tails.',
  });
  if (!selection.partial) {
    const finalFingerprint = worktreeFingerprint();
    const unchanged = initialFingerprint === finalFingerprint;
    if (!unchanged) {
      warn(err.red('smoke: the worktree changed while stages were running; evidence is invalid'));
    }
    writeEvidence({
      status: summary.ok && unchanged ? 'success' : 'failed',
      profile: 'full',
      partial: false,
      fingerprint: finalFingerprint,
      stages: summary.results.length,
      createdAt: new Date().toISOString(),
    });
    if (!unchanged) return 1;
  }
  say(
    `${summary.ok ? out.green('PASS') : out.red('FAIL')} ${selection.stages.length} of ` +
      `${SMOKE_STAGES.length} smoke stages in ${seconds(summary.durationMs)}.` +
      (selection.partial ? ` ${out.yellow('PARTIAL: no smoke evidence written.')}` : ''),
  );
  return summary.ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main();
}
