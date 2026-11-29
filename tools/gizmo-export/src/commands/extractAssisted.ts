import { join } from 'node:path';
import { waitForEnterOrClose } from '../browser.ts';
import { RawStore } from '../capture.ts';
import { APP_HOST, type GizmoConfig } from '../config.ts';
import { newRunId } from '../paths.ts';
import { openSession } from './session.ts';
import {
  CliError,
  SET_API_HOSTS_HINT,
  liveCounter,
  printRequestSummary,
  type CommandEnv,
} from './shared.ts';

export function requireApiHosts(config: GizmoConfig): void {
  if (config.apiHosts.length === 0) {
    throw new CliError(
      `No API hosts configured, so there is nothing to record.\nRun "recon" first, then: ${SET_API_HOSTS_HINT}`,
    );
  }
}

/**
 * Default mode: needs no selectors. The user browses; the tool only OBSERVES (nothing is aborted
 * unless `strictGuard`) and records the JSON the app fetches, whatever HTTP method it used.
 */
export async function runExtractAssisted(
  env: CommandEnv,
  config: GizmoConfig,
  options: { strictGuard?: boolean } = {},
): Promise<void> {
  requireApiHosts(config);
  const runId = newRunId();
  const dir = join(env.paths.rawDir, runId);
  const store = await RawStore.open(dir, runId, 'assisted');
  env.debug.log(`run dir: ${dir}`);
  const counter = liveCounter('responses recorded');

  const session = await openSession(env, config, {
    sink: async (capture) => {
      await store.write(capture);
      counter(store.count, `${Object.keys(store.endpoints()).length} endpoints`);
    },
    nextSeq: () => store.allocateSeq(),
    strictGuard: Boolean(options.strictGuard),
  });

  console.log(`Run ${runId}. Recording JSON from: ${config.apiHosts.join(', ')}`);
  console.log(
    options.strictGuard
      ? '--strict-guard: non-GET and off-allowlist XHR/fetch requests are aborted; the app may not fully work.'
      : 'Observe-only: the app runs like a normal browser session; nothing is blocked.',
  );
  console.log(
    'In the browser: open each of YOUR decks and scroll until all its cards have loaded.',
  );
  console.log(
    'Nothing is clicked for you. Press Enter here (or close the browser) when finished.\n',
  );
  await session.goto(config.deckListUrl ?? `https://${APP_HOST}`).catch((error: unknown) => {
    if (!session.killSwitch.tripped) throw error;
  });

  await waitForEnterOrClose(session.context, session.killSwitch);
  await session.close();
  await store.finish(session.killSwitch.reason);
  if (process.stdout.isTTY) process.stdout.write('\n');

  console.log(`\nSaved ${store.count} responses to ${dir}`);
  for (const [pattern, n] of Object.entries(store.endpoints()).sort()) {
    console.log(`  ${pattern}  x${n}`);
  }
  printRequestSummary(session);
  if (session.killSwitch.tripped) {
    process.exitCode = 2;
    return;
  }
  if (store.count === 0)
    console.log('Nothing was recorded. Are the API hosts right? Try "config show".');
  else console.log('Next: npm run export:media, then npm run export:normalize.');
}
