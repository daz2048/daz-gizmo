import { describe, expect, it } from 'vitest';
import type { RawResponse } from '../src/capture.ts';
import {
  attachCapture,
  contextLaunchOptions,
  installRouteGuard,
  observeRequests,
  type BlockedRequest,
  type ObservedRequest,
} from '../src/browser.ts';
import { KillSwitch } from '../src/guard.ts';
import { fakeContext, jsonResponse } from './fakes.ts';

const config = { apiHosts: ['api.example.test'], mediaHosts: ['cdn.example.test'] };

describe('contextLaunchOptions', () => {
  it('only blocks service workers under --strict-guard, so the SPA runs normally otherwise', () => {
    expect(contextLaunchOptions({ strictGuard: false }, undefined)).toEqual({ headless: false });
    expect(contextLaunchOptions({ strictGuard: true }, undefined)).toEqual({
      headless: false,
      serviceWorkers: 'block',
    });
    expect(contextLaunchOptions({ strictGuard: false }, 'chrome')).toEqual({
      headless: false,
      channel: 'chrome',
    });
  });
});

describe('installRouteGuard (strict mode only)', () => {
  async function setup() {
    const fake = fakeContext();
    const killSwitch = new KillSwitch();
    const blocked: BlockedRequest[] = [];
    await installRouteGuard(fake.context, config, killSwitch, (b) => blocked.push(b));
    return { ...fake, killSwitch, blocked };
  }

  it('lets read-only requests and static assets through', async () => {
    const { request } = await setup();
    expect((await request('GET', 'https://app.gizmo.ai/', 'document')).continue).toHaveBeenCalled();
    expect(
      (await request('GET', 'https://static.other.test/x.js', 'script')).abort,
    ).not.toHaveBeenCalled();
    expect(
      (await request('GET', 'https://api.example.test/v1/decks', 'fetch')).continue,
    ).toHaveBeenCalled();
  });

  it('aborts mutating requests and off-allowlist XHR/fetch, recording a redacted pattern', async () => {
    const { request, blocked } = await setup();
    const post = await request(
      'POST',
      'https://api.example.test/v1/decks/12345/cards?token=SECRET',
      'fetch',
    );
    expect(post.abort).toHaveBeenCalledWith('blockedbyclient');
    expect(post.continue).not.toHaveBeenCalled();
    const off = await request('GET', 'https://tracker.other.test/collect', 'xhr');
    expect(off.abort).toHaveBeenCalled();
    expect(blocked.map((b) => [b.method, b.pattern])).toEqual([
      ['POST', 'api.example.test/v1/decks/:id/cards?token'],
      ['GET', 'tracker.other.test/collect'],
    ]);
    expect(JSON.stringify(blocked)).not.toContain('SECRET');
  });

  it('aborts everything once the kill switch has tripped', async () => {
    const { request, killSwitch } = await setup();
    killSwitch.trip('test');
    const route = await request('GET', 'https://app.gizmo.ai/', 'document');
    expect(route.abort).toHaveBeenCalled();
    expect(route.continue).not.toHaveBeenCalled();
  });
});

describe('observeRequests', () => {
  it('reports method, host and URL pattern for every http(s) request, never touching bodies', async () => {
    const fake = fakeContext();
    const seen: ObservedRequest[] = [];
    observeRequests(fake.context, (o) => seen.push(o));
    // The fake request throws if anything beyond method/url/resourceType is accessed.
    await fake.emitRequest('post', 'https://api.example.test/graphql?token=SECRET', 'fetch');
    await fake.emitRequest('GET', 'https://cdn.example.test/a.png', 'image');
    await fake.emitRequest('GET', 'data:text/plain,hi', 'other');
    await fake.emitRequest('PUT', 'not a url', 'xhr');
    expect(seen).toEqual([
      {
        method: 'POST',
        host: 'api.example.test',
        pattern: 'api.example.test/graphql?token',
        resourceType: 'fetch',
      },
      {
        method: 'GET',
        host: 'cdn.example.test',
        pattern: 'cdn.example.test/a.png',
        resourceType: 'image',
      },
    ]);
    expect(JSON.stringify(seen)).not.toContain('SECRET');
  });
});

describe('attachCapture', () => {
  function setup() {
    const fake = fakeContext();
    const killSwitch = new KillSwitch();
    const captured: RawResponse[] = [];
    let seq = 0;
    const detach = attachCapture(fake.context, {
      config,
      killSwitch,
      sink: (c) => void captured.push(c),
      nextSeq: () => ++seq,
    });
    return { ...fake, killSwitch, captured, detach };
  }

  it('hands redacted JSON from api hosts to the sink with a sequence number', async () => {
    const { respond, captured } = setup();
    await respond(
      jsonResponse('https://api.example.test/v1/decks?limit=5&token=SECRET', {
        title: 'Deck',
        accessToken: 'abc',
      }),
    );
    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({
      seq: 1,
      method: 'GET',
      status: 200,
      pattern: 'api.example.test/v1/decks?limit&token',
      url: 'https://api.example.test/v1/decks?limit=5&token=[REDACTED]',
      body: { title: 'Deck', accessToken: '[REDACTED]' },
    });
    expect(typeof captured[0]?.capturedAt).toBe('number');
    expect(JSON.stringify(captured)).not.toContain('SECRET');
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'records JSON responses to %s too (reads over POST/GraphQL/tRPC) with the method',
    async (method) => {
      const { respond, captured } = setup();
      await respond(
        jsonResponse('https://api.example.test/graphql', { data: { decks: [] } }, 200, {}, method),
      );
      expect(captured).toHaveLength(1);
      expect(captured[0]).toMatchObject({
        method,
        pattern: 'api.example.test/graphql',
        body: { data: { decks: [] } },
      });
    },
  );

  it('ignores non-api hosts, non-JSON responses and detached listeners', async () => {
    const { respond, captured, detach, listenerCount } = setup();
    await respond(jsonResponse('https://other.test/x', { a: 1 }));
    await respond(jsonResponse('https://cdn.example.test/data.json', { a: 1 }));
    await respond({
      ...jsonResponse('https://api.example.test/x', {}),
      headers: () => ({ 'content-type': 'image/png' }),
    });
    expect(captured).toEqual([]);
    detach();
    expect(listenerCount('response')).toBe(0);
  });

  it.each([429, 403])(
    'trips the kill switch on HTTP %i from an allowed host and records nothing',
    async (status) => {
      const { respond, captured, killSwitch } = setup();
      await respond(jsonResponse('https://api.example.test/v1/decks', { error: 'x' }, status));
      expect(killSwitch.tripped).toBe(true);
      expect(captured).toEqual([]);
    },
  );

  it('trips on a Cloudflare challenge header, and stops capturing after a trip', async () => {
    const { respond, captured, killSwitch } = setup();
    await respond(jsonResponse('https://app.gizmo.ai/', {}, 200, { 'cf-mitigated': 'challenge' }));
    expect(killSwitch.tripped).toBe(true);
    await respond(jsonResponse('https://api.example.test/v1/decks', { a: 1 }));
    expect(captured).toEqual([]);
  });

  it('ignores errors from third-party hosts it does not guard', async () => {
    const { respond, killSwitch } = setup();
    await respond(jsonResponse('https://unrelated.example.org/x', {}, 403));
    expect(killSwitch.tripped).toBe(false);
  });
});
