import { APP_HOST, type GizmoConfig } from './config.ts';
import { CliError } from './errors.ts';

export type HostConfig = Pick<GizmoConfig, 'apiHosts' | 'mediaHosts'>;

export interface Verdict {
  allowed: boolean;
  reason?: string;
}

const READ_ONLY_METHODS = new Set(['GET', 'HEAD']);

function hostMatches(host: string, pattern: string): boolean {
  return pattern.startsWith('*.') ? host.endsWith(pattern.slice(1)) : host === pattern;
}

export function isApiHost(host: string, config: HostConfig): boolean {
  return config.apiHosts.some((p) => hostMatches(host.toLowerCase(), p));
}

export function hostKind(host: string, config: HostConfig): 'app' | 'api' | 'media' | undefined {
  const lower = host.toLowerCase();
  if (lower === APP_HOST) return 'app';
  if (config.apiHosts.some((p) => hostMatches(lower, p))) return 'api';
  if (config.mediaHosts.some((p) => hostMatches(lower, p))) return 'media';
  return undefined;
}

/** Always strict, for requests this tool makes itself (navigation, downloads): https GET/HEAD to allowlisted hosts. */
export function checkRequest(req: { method: string; url: string }, config: HostConfig): Verdict {
  const method = req.method.toUpperCase();
  if (!READ_ONLY_METHODS.has(method))
    return { allowed: false, reason: `method ${method} is not read-only` };
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return { allowed: false, reason: 'unparseable URL' };
  }
  if (url.protocol !== 'https:')
    return { allowed: false, reason: `protocol ${url.protocol} is not https` };
  if (!hostKind(url.hostname, config)) {
    return { allowed: false, reason: `host ${url.hostname} is not on the allowlist` };
  }
  return { allowed: true };
}

export const isAllowedRequest = (
  req: { method: string; url: string },
  config: HostConfig,
): boolean => checkRequest(req, config).allowed;

const HOST_ENFORCED_TYPES = new Set(['xhr', 'fetch', 'eventsource']);

/**
 * Decision for each request the page makes, used ONLY with the opt-in `--strict-guard` (by
 * default page requests are observed, never blocked). The method rule is global; the host
 * allowlist is enforced only for XHR/fetch so ordinary static and CDN assets keep working.
 */
export function checkRoute(
  req: { method: string; url: string; resourceType: string },
  config: HostConfig,
): Verdict {
  if (!/^https?:/i.test(req.url)) return { allowed: true };
  const method = req.method.toUpperCase();
  if (!READ_ONLY_METHODS.has(method))
    return { allowed: false, reason: `method ${method} is not read-only` };
  if (HOST_ENFORCED_TYPES.has(req.resourceType)) {
    const { hostname } = new URL(req.url);
    if (!hostKind(hostname, config)) {
      return {
        allowed: false,
        reason: `${req.resourceType} to ${hostname} is not on the allowlist`,
      };
    }
  }
  return { allowed: true };
}

export interface ThrottleOptions {
  minMs?: number;
  maxMs?: number;
  random?: () => number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/** Keeps a jittered gap (default 2-4 s) between consecutive gated actions. */
export class Throttle {
  readonly minMs: number;
  readonly maxMs: number;
  private readonly random: () => number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private last: number | undefined;

  constructor(options: ThrottleOptions = {}) {
    this.minMs = options.minMs ?? 2000;
    this.maxMs = Math.max(options.maxMs ?? 4000, this.minMs);
    this.random = options.random ?? Math.random;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  nextDelay(): number {
    return Math.round(this.minMs + this.random() * (this.maxMs - this.minMs));
  }

  /** Resolves once the gap since the previous action has elapsed; the first call is free. */
  async wait(): Promise<number> {
    let slept = 0;
    if (this.last !== undefined) {
      slept = Math.max(0, this.nextDelay() - (this.now() - this.last));
      if (slept > 0) await this.sleep(slept);
    }
    this.last = this.now();
    return slept;
  }

  /** Call after the work finished so the gap is measured from its end. */
  done(): void {
    this.last = this.now();
  }
}

export const MIN_DELAY_FLOOR_MS = 1000;

/** Builds the CLI throttle; refuses delays below the floor because the tool is deliberately slow. */
export function throttleFromDelays(minMs = 2000, maxMs?: number): Throttle {
  if (minMs < MIN_DELAY_FLOOR_MS) {
    throw new CliError(
      `--min-delay must be at least ${MIN_DELAY_FLOOR_MS} ms: this tool is deliberately slow`,
    );
  }
  const max = maxMs ?? Math.max(4000, minMs);
  if (max < minMs) throw new CliError('--max-delay must be greater than or equal to --min-delay');
  return new Throttle({ minMs, maxMs: max });
}

export class KillSwitchError extends Error {
  constructor(reason: string) {
    super(`STOPPED: ${reason}`);
    this.name = 'KillSwitchError';
  }
}

const CHALLENGE_TEXT =
  /captcha|turnstile|verify (that )?you are (a )?human|are you (a )?(human|robot)|checking your browser|just a moment|unusual traffic|attention required|access denied|too many requests|rate limit/i;

/**
 * Challenge pages are short, so body text is only inspected when it is; this keeps a deck
 * that merely mentions "CAPTCHA" in its cards from tripping the switch.
 */
export function looksLikeChallenge(title: string, bodyText: string): boolean {
  return CHALLENGE_TEXT.test(title) || (bodyText.length < 1500 && CHALLENGE_TEXT.test(bodyText));
}

/** Once tripped, every caller must stop; `assertOk` makes that impossible to forget. */
export class KillSwitch {
  private tripReason: string | undefined;
  private readonly listeners: ((reason: string) => void)[] = [];

  get tripped(): boolean {
    return this.tripReason !== undefined;
  }

  get reason(): string | undefined {
    return this.tripReason;
  }

  onTrip(listener: (reason: string) => void): void {
    this.listeners.push(listener);
  }

  trip(reason: string): void {
    if (this.tripReason !== undefined) return;
    this.tripReason = reason;
    for (const listener of this.listeners) listener(reason);
  }

  checkStatus(status: number, where = 'a request'): void {
    if (status === 429) this.trip(`HTTP 429 (rate limited) on ${where}. Wait before trying again.`);
    else if (status === 403)
      this.trip(`HTTP 403 (forbidden) on ${where}. Gizmo may be blocking automation.`);
  }

  checkHeaders(headers: Record<string, string | undefined>, where = 'a response'): void {
    if (headers['cf-mitigated']?.toLowerCase() === 'challenge') {
      this.trip(`Cloudflare challenge on ${where}. Solve it manually in a normal browser first.`);
    }
  }

  checkText(title: string, bodyText: string, where = 'the page'): void {
    if (looksLikeChallenge(title, bodyText)) {
      this.trip(
        `captcha/challenge detected on ${where}. Solve it manually in a normal browser first.`,
      );
    }
  }

  assertOk(): void {
    if (this.tripReason !== undefined) throw new KillSwitchError(this.tripReason);
  }
}

/** Words the optional auto walker must never click (prefix-matched; "ai" only as a whole word). */
export function neverClickPatterns(): RegExp {
  return /\b(delet|remov|edit|shar|archiv|upgrad|subscrib|unsubscrib|ai\b|magic|tutor|import|duplicat|generat|publish|renam|billing|purchas|pay|log ?out|sign ?out)/i;
}

export function isForbiddenClickTarget(accessibleText: string): boolean {
  return neverClickPatterns().test(accessibleText);
}
