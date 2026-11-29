import { createInterface } from 'node:readline';
import { chromium, type BrowserContext, type Page, type Request, type Response } from 'playwright';
import { captureFromResponse, type CaptureSink } from './capture.ts';
import type { GizmoConfig } from './config.ts';
import { checkRoute, hostKind, type KillSwitch } from './guard.ts';
import { ensureDir, type DataPaths } from './paths.ts';
import { urlPattern } from './redact.ts';

const MAX_BODY_BYTES = 25 * 1024 * 1024;

/** Launch options as a pure function so the strict-guard difference is testable without a browser. */
export function contextLaunchOptions(
  options: { strictGuard: boolean },
  channel: string | undefined,
): { headless: false; channel?: string; serviceWorkers?: 'block' } {
  return {
    headless: false,
    ...(channel ? { channel } : {}),
    // Only --strict-guard needs this: a service worker could bypass the route guard. By default
    // the SPA must behave exactly like a normal browser session.
    ...(options.strictGuard ? { serviceWorkers: 'block' as const } : {}),
  };
}

/**
 * Headed Chromium with the persistent profile (the live Gizmo session). Set
 * DAZ_GIZMO_BROWSER_CHANNEL=chrome to use an installed Chrome instead; keep it the same
 * across commands because profiles are not portable between browsers.
 */
export async function launchContext(
  paths: DataPaths,
  options: { strictGuard: boolean },
): Promise<BrowserContext> {
  await ensureDir(paths.profileDir);
  try {
    return await chromium.launchPersistentContext(
      paths.profileDir,
      contextLaunchOptions(options, process.env['DAZ_GIZMO_BROWSER_CHANNEL']),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/Executable doesn't exist|playwright install/i.test(message)) {
      throw new Error('Chromium is not installed. Run: npx playwright install chromium', {
        cause: error,
      });
    }
    throw error;
  }
}

export interface BlockedRequest {
  method: string;
  pattern: string;
  resourceType: string;
  reason: string;
}

/**
 * Opt-in (`--strict-guard`) only: aborts non-read-only requests everywhere, and off-allowlist
 * XHR/fetch. Not installed by default, so the page runs like a normal browser session.
 */
export async function installRouteGuard(
  context: BrowserContext,
  config: Pick<GizmoConfig, 'apiHosts' | 'mediaHosts'>,
  killSwitch: KillSwitch,
  onBlocked: (blocked: BlockedRequest) => void,
): Promise<void> {
  await context.route('**/*', async (route) => {
    const request = route.request();
    const verdict = killSwitch.tripped
      ? { allowed: false, reason: 'kill switch tripped' }
      : checkRoute(
          { method: request.method(), url: request.url(), resourceType: request.resourceType() },
          config,
        );
    if (verdict.allowed) return route.continue();
    onBlocked({
      method: request.method(),
      pattern: urlPattern(request.url()),
      resourceType: request.resourceType(),
      reason: verdict.reason ?? 'blocked',
    });
    return route.abort('blockedbyclient');
  });
}

export interface CaptureOptions {
  config: Pick<GizmoConfig, 'apiHosts' | 'mediaHosts'>;
  sink: CaptureSink;
  killSwitch: KillSwitch;
  nextSeq: () => number;
  onError?: (error: unknown) => void;
}

/** Passively records JSON responses (any HTTP method) from the configured API hosts; returns a detach function. */
export function attachCapture(context: BrowserContext, options: CaptureOptions): () => void {
  const { config, sink, killSwitch, nextSeq, onError } = options;
  const handler = async (response: Response): Promise<void> => {
    try {
      const url = response.url();
      const kind = hostKind(new URL(url).hostname, config);
      if (!kind) return;
      killSwitch.checkStatus(response.status(), urlPattern(url));
      killSwitch.checkHeaders(response.headers(), urlPattern(url));
      if (kind !== 'api' || killSwitch.tripped) return;
      const contentType = response.headers()['content-type'];
      if (!/json/i.test(contentType ?? '')) return;
      const length = Number(response.headers()['content-length'] ?? 0);
      if (length > MAX_BODY_BYTES) return;
      const capture = captureFromResponse(
        {
          url,
          method: response.request().method(),
          status: response.status(),
          contentType,
          bodyText: await response.text(),
          capturedAt: Date.now(),
        },
        0,
      );
      if (capture) await sink({ ...capture, seq: nextSeq() });
    } catch (error) {
      // Bodies of redirects/aborted requests are unavailable; that is not a failure.
      if (!/No (data|resource)|Target (page|closed)|disposed/i.test(String(error)))
        onError?.(error);
    }
  };
  context.on('response', handler);
  return () => context.off('response', handler);
}

export interface ObservedRequest {
  method: string;
  host: string;
  pattern: string;
  resourceType: string;
}

/**
 * Reports method, host and URL pattern of every http(s) request the page makes. Request bodies
 * and headers are never read (they can hold tokens or personal data). Nothing is blocked.
 */
export function observeRequests(
  context: BrowserContext,
  onRequest: (observed: ObservedRequest) => void,
): void {
  context.on('request', (request: Request) => {
    let host: string;
    try {
      const url = new URL(request.url());
      if (!/^https?:$/.test(url.protocol)) return;
      host = url.hostname;
    } catch {
      return;
    }
    onRequest({
      method: request.method().toUpperCase(),
      host,
      pattern: urlPattern(request.url()),
      resourceType: request.resourceType(),
    });
  });
}

export async function checkPageForChallenge(page: Page, killSwitch: KillSwitch): Promise<void> {
  try {
    const { title, text } = await page.evaluate(() => ({
      title: document.title,
      text: (document.body?.innerText ?? '').slice(0, 1500),
    }));
    killSwitch.checkText(title, text, urlPattern(page.url()));
  } catch {
    // the page navigated away mid-check
  }
}

/** Checks every page for a captcha/challenge each time it finishes loading. */
export function watchForChallenges(context: BrowserContext, killSwitch: KillSwitch): void {
  const watch = (page: Page) => {
    page.on('domcontentloaded', () => void checkPageForChallenge(page, killSwitch));
  };
  context.pages().forEach(watch);
  context.on('page', watch);
}

/** Resolves when the user presses Enter, closes the browser, or the kill switch trips. */
export function waitForEnterOrClose(
  context: BrowserContext,
  killSwitch?: KillSwitch,
): Promise<'enter' | 'closed' | 'stopped'> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin });
    const finish = (outcome: 'enter' | 'closed' | 'stopped') => {
      resolve(outcome); // first resolution wins, so this must precede rl.close() (which fires 'close')
      rl.close();
    };
    rl.once('line', () => finish('enter'));
    rl.once('close', () => resolve('enter'));
    context.once('close', () => finish('closed'));
    killSwitch?.onTrip(() => finish('stopped'));
  });
}

export async function firstPage(context: BrowserContext): Promise<Page> {
  return context.pages()[0] ?? (await context.newPage());
}
