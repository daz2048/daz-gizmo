import type { BrowserContext, Page } from 'playwright';
import {
  attachCapture,
  firstPage,
  installRouteGuard,
  launchContext,
  observeRequests,
  watchForChallenges,
  type ObservedRequest,
} from '../browser.ts';
import type { CaptureSink } from '../capture.ts';
import type { GizmoConfig } from '../config.ts';
import { KillSwitch, checkRequest } from '../guard.ts';
import type { DataPaths } from '../paths.ts';
import { urlPattern } from '../redact.ts';
import { BlockedLog, CliError, NonGetLog, type CommandEnv } from './shared.ts';

export interface Session {
  context: BrowserContext;
  page: Page;
  killSwitch: KillSwitch;
  strictGuard: boolean;
  /** Requests aborted by --strict-guard (always empty otherwise). */
  blocked: BlockedLog;
  /** Non-GET requests the page made (observed, not blocked unless --strict-guard). */
  nonGet: NonGetLog;
  /** Navigation by this tool: allowlisted https GET only, and never after the kill switch trips. */
  goto(url: string): Promise<void>;
  close(): Promise<void>;
}

export interface SessionOptions {
  sink: CaptureSink;
  nextSeq: () => number;
  /** Called for XHR/fetch requests only; used for API host discovery. */
  observe?: (observed: ObservedRequest) => void;
  /** Opt-in: abort non-GET and off-allowlist XHR/fetch requests made by the page. */
  strictGuard?: boolean;
  /** Test seam; defaults to the real persistent Chromium. */
  launch?: (paths: DataPaths, options: { strictGuard: boolean }) => Promise<BrowserContext>;
}

/**
 * Opens the persistent browser with the kill switch and passive capture attached. By default the
 * page is only OBSERVED: no request is aborted, so the SPA behaves like a normal session.
 */
export async function openSession(
  env: CommandEnv,
  config: GizmoConfig,
  options: SessionOptions,
): Promise<Session> {
  const strictGuard = options.strictGuard ?? false;
  const killSwitch = new KillSwitch();
  const blocked = new BlockedLog();
  const nonGet = new NonGetLog();
  const launch = options.launch ?? launchContext;
  const context = await env.debug.time('launch browser', () => launch(env.paths, { strictGuard }));
  killSwitch.onTrip((reason) => {
    console.error(`\n*** ${reason}\n*** Stopping: nothing more will be requested.`);
    void context.close().catch(() => undefined);
  });
  if (strictGuard) {
    await installRouteGuard(context, config, killSwitch, (b) => {
      blocked.add(b);
      env.debug.log(`blocked ${b.method} ${b.resourceType} ${b.pattern}: ${b.reason}`);
    });
  }
  watchForChallenges(context, killSwitch);
  attachCapture(context, {
    config,
    sink: options.sink,
    killSwitch,
    nextSeq: options.nextSeq,
    onError: (error) =>
      env.debug.log(`capture error: ${error instanceof Error ? error.message : String(error)}`),
  });
  observeRequests(context, (observed) => {
    nonGet.add(observed);
    if (observed.resourceType === 'xhr' || observed.resourceType === 'fetch') {
      options.observe?.(observed);
    }
  });
  const page = await firstPage(context);
  return {
    context,
    page,
    killSwitch,
    strictGuard,
    blocked,
    nonGet,
    async goto(url) {
      killSwitch.assertOk();
      const verdict = checkRequest({ method: 'GET', url }, config);
      if (!verdict.allowed)
        throw new CliError(`Refusing to open ${urlPattern(url)}: ${verdict.reason}`);
      const response = await env.debug.time(`goto ${urlPattern(url)}`, () =>
        page.goto(url, { waitUntil: 'domcontentloaded' }),
      );
      if (response) killSwitch.checkStatus(response.status(), urlPattern(url));
      killSwitch.assertOk();
    },
    close: () => context.close().catch(() => undefined),
  };
}
