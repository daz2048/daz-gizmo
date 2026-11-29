import { describe, expect, it } from 'vitest';
import {
  KillSwitch,
  KillSwitchError,
  Throttle,
  checkRequest,
  checkRoute,
  isAllowedRequest,
  isForbiddenClickTarget,
  looksLikeChallenge,
  throttleFromDelays,
} from '../src/guard.ts';

const config = {
  apiHosts: ['api.example.test', '*.cdn-api.test'],
  mediaHosts: ['img.example.test'],
};

describe('isAllowedRequest', () => {
  const allow = (method: string, url: string) => isAllowedRequest({ method, url }, config);

  it('allows GET/HEAD to the app host, configured api hosts and media hosts', () => {
    expect(allow('GET', 'https://app.gizmo.ai/decks')).toBe(true);
    expect(allow('head', 'https://app.gizmo.ai/')).toBe(true);
    expect(allow('GET', 'https://api.example.test/v1/decks')).toBe(true);
    expect(allow('GET', 'https://eu.cdn-api.test/x')).toBe(true);
    expect(allow('GET', 'https://img.example.test/a.png')).toBe(true);
  });

  it('denies every method that can mutate, even on allowed hosts', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'TRACE']) {
      expect(allow(method, 'https://app.gizmo.ai/decks')).toBe(false);
      expect(allow(method, 'https://api.example.test/v1/decks')).toBe(false);
    }
  });

  it('denies unknown hosts, look-alikes, non-https and junk', () => {
    expect(allow('GET', 'https://evil.example.org/')).toBe(false);
    expect(allow('GET', 'https://app.gizmo.ai.evil.test/')).toBe(false);
    expect(allow('GET', 'https://evilcdn-api.test/')).toBe(false);
    expect(allow('GET', 'http://app.gizmo.ai/')).toBe(false);
    expect(allow('GET', 'not a url')).toBe(false);
  });

  it('explains why a request is refused', () => {
    expect(checkRequest({ method: 'POST', url: 'https://app.gizmo.ai/' }, config).reason).toMatch(
      /POST/,
    );
    expect(checkRequest({ method: 'GET', url: 'https://x.test/' }, config).reason).toMatch(
      /allowlist/,
    );
  });
});

describe('checkRoute (page requests; only used with --strict-guard)', () => {
  const route = (method: string, url: string, resourceType: string) =>
    checkRoute({ method, url, resourceType }, config).allowed;

  it('enforces the method rule for every resource type', () => {
    expect(route('POST', 'https://cdn.static.test/x.js', 'script')).toBe(false);
    expect(route('POST', 'https://api.example.test/v1', 'fetch')).toBe(false);
    expect(route('GET', 'https://cdn.static.test/x.js', 'script')).toBe(true);
  });

  it('enforces the host allowlist only for xhr/fetch', () => {
    expect(route('GET', 'https://other.test/data', 'fetch')).toBe(false);
    expect(route('GET', 'https://other.test/data', 'xhr')).toBe(false);
    expect(route('GET', 'https://other.test/font.woff2', 'font')).toBe(true);
    expect(route('GET', 'https://other.test/pic.png', 'image')).toBe(true);
    expect(route('GET', 'https://api.example.test/v1', 'fetch')).toBe(true);
  });

  it('ignores non-http schemes', () => {
    expect(route('GET', 'data:text/plain,hi', 'other')).toBe(true);
  });
});

describe('Throttle', () => {
  function harness(randoms: number[]) {
    let clock = 1_000;
    const sleeps: number[] = [];
    const queue = [...randoms];
    const throttle = new Throttle({
      random: () => queue.shift() ?? 0.5,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
    });
    return { throttle, sleeps, advance: (ms: number) => (clock += ms) };
  }

  it('first call is free; later calls wait a jittered 2-4 s', async () => {
    const { throttle, sleeps } = harness([0, 1, 0.5]);
    expect(await throttle.wait()).toBe(0);
    await throttle.wait();
    await throttle.wait();
    await throttle.wait();
    expect(sleeps).toEqual([2000, 4000, 3000]);
  });

  it('counts time already elapsed and stays within the bounds', async () => {
    const { throttle, sleeps, advance } = harness([0.5, 0.5, 0.5]);
    await throttle.wait();
    advance(1500);
    await throttle.wait();
    advance(10_000);
    await throttle.wait();
    expect(sleeps).toEqual([1500]);
    for (let i = 0; i < 50; i++) {
      const delay = new Throttle().nextDelay();
      expect(delay).toBeGreaterThanOrEqual(2000);
      expect(delay).toBeLessThanOrEqual(4000);
    }
  });

  it('done() measures the gap from the end of the work', async () => {
    const { throttle, sleeps, advance } = harness([0, 0]);
    await throttle.wait();
    advance(5000);
    throttle.done();
    advance(500);
    await throttle.wait();
    expect(sleeps).toEqual([1500]);
  });

  it('the CLI refuses delays below one second', () => {
    expect(() => throttleFromDelays(500)).toThrow(/at least 1000/);
    expect(() => throttleFromDelays(3000, 2000)).toThrow(/max-delay/);
    expect(throttleFromDelays(1000, 1500).maxMs).toBe(1500);
  });
});

describe('KillSwitch', () => {
  it.each([429, 403])('trips on HTTP %i and then refuses to continue', (status) => {
    const ks = new KillSwitch();
    const seen: string[] = [];
    ks.onTrip((reason) => seen.push(reason));
    ks.checkStatus(200);
    ks.checkStatus(404);
    ks.assertOk();
    ks.checkStatus(status, 'api.example.test/v1/decks');
    expect(ks.tripped).toBe(true);
    expect(ks.reason).toContain(String(status));
    expect(() => ks.assertOk()).toThrow(KillSwitchError);
    expect(seen).toHaveLength(1);
    ks.checkStatus(status); // already tripped: no second notification
    expect(seen).toHaveLength(1);
  });

  it('trips on a Cloudflare challenge header and on captcha pages', () => {
    const a = new KillSwitch();
    a.checkHeaders({ 'cf-mitigated': 'challenge' });
    expect(a.tripped).toBe(true);

    const b = new KillSwitch();
    b.checkText('Just a moment...', '');
    expect(b.tripped).toBe(true);

    const c = new KillSwitch();
    c.checkText('Gizmo', 'Please verify you are human to continue');
    expect(c.tripped).toBe(true);
  });

  it('does not trip on ordinary pages, even long ones that mention captchas', () => {
    expect(looksLikeChallenge('My decks', 'Biology\nHistory')).toBe(false);
    const longDeck = `${'What is a CAPTCHA? '.repeat(200)}`;
    expect(looksLikeChallenge('Security basics', longDeck)).toBe(false);
    const ks = new KillSwitch();
    ks.checkHeaders({ 'content-type': 'application/json' });
    ks.checkStatus(500);
    expect(ks.tripped).toBe(false);
  });
});

describe('never-click patterns', () => {
  it.each([
    'Delete deck',
    'Remove card',
    'Edit',
    'Share',
    'Archive',
    'Upgrade to Pro',
    'Subscribe',
    'Ask AI',
    'AI Tutor',
    'Magic import',
    'Import cards',
    'Log out',
  ])('refuses "%s"', (text) => {
    expect(isForbiddenClickTarget(text)).toBe(true);
  });

  it.each(['Biology', 'Spain', 'Main menu', 'Again', 'Open deck', 'Cards', 'Credits'])(
    'allows "%s"',
    (text) => {
      expect(isForbiddenClickTarget(text)).toBe(false);
    },
  );
});
