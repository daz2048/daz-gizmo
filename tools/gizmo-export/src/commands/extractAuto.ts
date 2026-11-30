import { join } from 'node:path';
import type { Page } from 'playwright';
import { RawStore } from '../capture.ts';
import type { GizmoConfig } from '../config.ts';
import {
  loadCheckpoint,
  newCheckpoint,
  pendingDecks,
  saveCheckpoint,
  type Checkpoint,
} from '../extract/checkpoint.ts';
import { collectDeckLinks } from '../extract/links.ts';
import { scrollUntilSettled } from '../extract/scroll.ts';
import { KillSwitchError, type Throttle } from '../guard.ts';
import { newRunId } from '../paths.ts';
import { redactUrl, scrubText } from '../redact.ts';
import { requireApiHosts } from './extractAssisted.ts';
import { openSession, type Session } from './session.ts';
import { CliError, printRequestSummary, type CommandEnv } from './shared.ts';

export interface AutoOptions {
  resume?: string;
  dryRun: boolean;
  limit?: number;
  includePublic: boolean;
  /** Gap between decks (default 2-4 s). */
  throttle: Throttle;
  /** Jitter source for the pause between scroll steps (default 1-2 s). */
  scrollPause: Throttle;
  maxScrolls: number;
  /** Opt-in: abort non-GET and off-allowlist XHR/fetch requests made by the page. */
  strictGuard?: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const PATIENCE = 4;
const MAX_CONSECUTIVE_FAILURES = 3;

/** Scrolls the largest scrollable container (react-native-web lists scroll inside a div). */
async function scrollStep(page: Page): Promise<{ height: number; atBottom: boolean }> {
  return page.evaluate(() => {
    let target: Element = document.scrollingElement ?? document.documentElement;
    let best = target.scrollHeight;
    for (const el of document.querySelectorAll('*')) {
      if (el.scrollHeight <= el.clientHeight + 4 || el.scrollHeight <= best) continue;
      const overflowY = getComputedStyle(el).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') {
        target = el;
        best = el.scrollHeight;
      }
    }
    target.scrollBy({ top: Math.max(200, target.clientHeight * 0.85) });
    return {
      height: target.scrollHeight,
      atBottom: target.scrollTop + target.clientHeight >= target.scrollHeight - 4,
    };
  });
}

const settle = (page: Page) =>
  page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);

const hrefsOnPage = (page: Page): Promise<string[]> =>
  page.$$eval('a[href]', (anchors) => anchors.map((a) => (a as HTMLAnchorElement).href));

async function discoverDeckLinks(
  session: Session,
  config: GizmoConfig,
  patterns: string[],
  options: AutoOptions,
  responseCount: () => number,
): Promise<string[]> {
  const { page } = session;
  await session.goto(config.deckListUrl as string);
  await settle(page);
  const hrefs = new Set<string>();
  const collect = async () => (await hrefsOnPage(page)).forEach((h) => hrefs.add(h));
  await collect();
  // Rows may be virtualised, so collect after every step rather than once at the end.
  await scrollUntilSettled({
    step: async () => {
      const state = await scrollStep(page);
      await collect();
      return state;
    },
    responseCount,
    pause: () => sleep(options.scrollPause.nextDelay()),
    killSwitch: session.killSwitch,
    maxScrolls: options.maxScrolls,
    patience: PATIENCE,
  });
  return collectDeckLinks([...hrefs], page.url(), patterns, config);
}

function printPlan(checkpoint: Checkpoint, pending: string[]): void {
  console.log(`\n${checkpoint.decks.length} deck link(s) found, ${pending.length} to visit:`);
  pending.forEach((url, i) => console.log(`  ${String(i + 1).padStart(3)}. ${redactUrl(url)}`));
}

/**
 * Opt-in walker: opens the deck list page, then visits one deck at a time with a jittered
 * pause, scrolling like a reader while the passive capture records what the app fetches.
 * It never clicks anything; decks come only from links matching `deckLinkPattern`. Navigation
 * done by this tool is always strict (allowlisted https GET); the requests the page makes itself
 * are only observed unless `strictGuard` is set.
 */
export async function runExtractAuto(
  env: CommandEnv,
  config: GizmoConfig,
  options: AutoOptions,
): Promise<void> {
  requireApiHosts(config);
  if (!config.deckListUrl || !config.deckLinkPattern) {
    throw new CliError(
      [
        'Auto mode needs deckListUrl and deckLinkPattern in the config (discover them with recon):',
        '  npm run cli -w @julia-studyfox/gizmo-export -- config set deckListUrl <your My Decks page URL>',
        '  npm run cli -w @julia-studyfox/gizmo-export -- config set deckLinkPattern <regex matching deck links>',
        'Or use the default assisted mode, which needs neither.',
      ].join('\n'),
    );
  }
  const patterns = [config.deckLinkPattern];
  if (options.includePublic) {
    if (config.publicDeckLinkPattern) patterns.push(config.publicDeckLinkPattern);
    else
      console.log(
        '--include-public: no publicDeckLinkPattern in config, so only your own decks are used.',
      );
  }

  const runId = options.resume ?? newRunId();
  const dir = join(env.paths.rawDir, runId);
  let checkpoint = options.resume ? await loadCheckpoint(dir) : undefined;
  if (options.resume && !checkpoint)
    throw new CliError(`No checkpoint found for run ${runId} in ${dir}`);

  if (options.dryRun && checkpoint) {
    printPlan(checkpoint, pendingDecks(checkpoint, options.limit));
    return;
  }

  const store = options.dryRun ? undefined : await RawStore.open(dir, runId, 'auto');
  let responses = 0;
  const session = await openSession(env, config, {
    sink: async (capture) => {
      responses += 1;
      await store?.write(capture);
    },
    nextSeq: () => store?.allocateSeq() ?? 0,
    strictGuard: Boolean(options.strictGuard),
  });

  try {
    if (!checkpoint) {
      const links = await discoverDeckLinks(session, config, patterns, options, () => responses);
      checkpoint = newCheckpoint(runId, links, Date.now());
      if (!options.dryRun) await saveCheckpoint(dir, checkpoint);
    }
    const pending = pendingDecks(checkpoint, options.limit);
    printPlan(checkpoint, pending);
    if (options.dryRun) {
      console.log('\nDry run: nothing beyond the list page was opened.');
      return;
    }

    let consecutiveFailures = 0;
    for (const [i, url] of pending.entries()) {
      session.killSwitch.assertOk();
      await options.throttle.wait();
      const before = responses;
      try {
        await session.goto(url);
        await settle(session.page);
        const scrolled = await scrollUntilSettled({
          step: () => scrollStep(session.page),
          responseCount: () => responses,
          pause: () => sleep(options.scrollPause.nextDelay()),
          killSwitch: session.killSwitch,
          maxScrolls: options.maxScrolls,
          patience: PATIENCE,
        });
        const captured = responses - before;
        checkpoint.completed.push(url);
        checkpoint.failed = checkpoint.failed.filter((f) => f.url !== url);
        checkpoint.notes[url] = {
          responses: captured,
          rounds: scrolled.rounds,
          settled: scrolled.settled,
        };
        consecutiveFailures = 0;
        console.log(
          `  [${i + 1}/${pending.length}] ${redactUrl(url)} -> ${captured} responses, ${scrolled.rounds} scroll rounds`,
        );
        if (captured === 0)
          console.log('      warning: nothing captured (cached page, or wrong apiHosts?)');
        if (!scrolled.settled) {
          console.log(
            '      warning: hit the scroll limit, so this deck may be incomplete; check it in the UI',
          );
        }
      } catch (error) {
        if (error instanceof KillSwitchError) throw error;
        const message = scrubText(error instanceof Error ? error.message : String(error));
        checkpoint.failed.push({ url, error: message });
        console.log(
          `  [${i + 1}/${pending.length}] FAILED ${redactUrl(url)}: ${message.split('\n')[0]}`,
        );
        if (++consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          throw new CliError(
            `${MAX_CONSECUTIVE_FAILURES} decks in a row failed; stopping. Re-run with --resume ${runId}.`,
          );
        }
      } finally {
        options.throttle.done();
        await saveCheckpoint(dir, checkpoint);
      }
    }
    console.log(
      `\nDone: ${checkpoint.completed.length}/${checkpoint.decks.length} decks, ${store?.count ?? 0} responses in ${dir}`,
    );
    if (checkpoint.failed.length)
      console.log(`${checkpoint.failed.length} deck(s) failed; re-run with --resume ${runId}.`);
    else console.log('Next: npm run export:media, then npm run export:normalize.');
  } catch (error) {
    if (error instanceof KillSwitchError) process.exitCode = 2;
    else throw error;
  } finally {
    await session.close();
    await store?.finish(session.killSwitch.reason);
    printRequestSummary(session);
    if (store && checkpoint && checkpoint.completed.length < checkpoint.decks.length) {
      console.log(`Resume later with: --resume ${runId}`);
    }
  }
}
