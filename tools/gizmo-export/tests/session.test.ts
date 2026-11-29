import { describe, expect, it } from 'vitest';
import type { RawResponse } from '../src/capture.ts';
import { openSession } from '../src/commands/session.ts';
import { BlockedLog, CliError, NonGetLog, requestSummaryLines } from '../src/commands/shared.ts';
import { DebugLog } from '../src/debug.ts';
import { KillSwitchError } from '../src/guard.ts';
import { fakeContext, jsonResponse } from './fakes.ts';

const config = { apiHosts: ['api.example.test'], mediaHosts: [] };
const env = { paths: {} as never, debug: new DebugLog(false) };

async function open(strictGuard?: boolean) {
  const fake = fakeContext();
  const launched: boolean[] = [];
  const captured: RawResponse[] = [];
  const xhrHosts: string[] = [];
  let seq = 0;
  const session = await openSession(env, config, {
    sink: (c) => void captured.push(c),
    nextSeq: () => ++seq,
    observe: (o) => xhrHosts.push(`${o.method} ${o.host}`),
    ...(strictGuard === undefined ? {} : { strictGuard }),
    launch: async (_paths, options) => {
      launched.push(options.strictGuard);
      return fake.context;
    },
  });
  return { ...fake, session, launched, captured, xhrHosts };
}

describe('openSession: observe-only by default', () => {
  it('launches without strict options and installs no route, so nothing is aborted', async () => {
    const { launched, route, session } = await open();
    expect(launched).toEqual([false]);
    expect(route).not.toHaveBeenCalled();
    expect(session.strictGuard).toBe(false);
  });

  it('records JSON from POST requests to API hosts and keeps the method', async () => {
    const { respond, captured } = await open();
    await respond(
      jsonResponse('https://api.example.test/trpc/decks.list', { result: [] }, 200, {}, 'POST'),
    );
    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({
      method: 'POST',
      pattern: 'api.example.test/trpc/decks.list',
    });
  });

  it('summarises non-GET requests by method + pattern and feeds only XHR/fetch to host discovery', async () => {
    const { emitRequest, session, xhrHosts } = await open();
    await emitRequest('POST', 'https://api.example.test/graphql?token=SECRET', 'fetch');
    await emitRequest('POST', 'https://api.example.test/graphql?token=SECRET', 'fetch');
    await emitRequest('DELETE', 'https://app.gizmo.ai/api/cards/12345', 'xhr');
    await emitRequest('GET', 'https://app.gizmo.ai/api/decks', 'fetch');
    await emitRequest('POST', 'https://app.gizmo.ai/beacon', 'ping');
    expect(session.nonGet.entries()).toEqual([
      { method: 'DELETE', pattern: 'app.gizmo.ai/api/cards/:id', count: 1 },
      { method: 'POST', pattern: 'api.example.test/graphql?token', count: 2 },
      { method: 'POST', pattern: 'app.gizmo.ai/beacon', count: 1 },
    ]);
    expect(xhrHosts).toEqual([
      'POST api.example.test',
      'POST api.example.test',
      'DELETE app.gizmo.ai',
      'GET app.gizmo.ai',
    ]);
    const text = requestSummaryLines(session).join('\n');
    expect(text).toContain('POST api.example.test/graphql?token x2');
    expect(text).toContain('None were blocked');
    expect(text).not.toContain('SECRET');
  });

  it('stays strict for navigation the tool itself performs: https, GET, allowlisted hosts', async () => {
    const { session, page } = await open();
    await session.goto('https://app.gizmo.ai/decks');
    expect(page.goto).toHaveBeenCalledTimes(1);
    for (const url of ['http://app.gizmo.ai/', 'https://evil.example.org/', 'not a url']) {
      await expect(session.goto(url)).rejects.toBeInstanceOf(CliError);
    }
    expect(page.goto).toHaveBeenCalledTimes(1);
  });

  it('still stops everything on 429/403: closes the browser and refuses further navigation', async () => {
    const { respond, session, context } = await open();
    await respond(jsonResponse('https://api.example.test/v1/decks', {}, 429, {}, 'POST'));
    expect(session.killSwitch.tripped).toBe(true);
    expect(context.close).toHaveBeenCalled();
    await expect(session.goto('https://app.gizmo.ai/')).rejects.toBeInstanceOf(KillSwitchError);
  });
});

describe('openSession: --strict-guard', () => {
  it('launches with strict options, installs the route guard and aborts non-GET requests', async () => {
    const { launched, route, request, session } = await open(true);
    expect(launched).toEqual([true]);
    expect(route).toHaveBeenCalledTimes(1);
    const post = await request('POST', 'https://api.example.test/graphql', 'fetch');
    const off = await request('GET', 'https://tracker.other.test/x', 'xhr');
    const ok = await request('GET', 'https://api.example.test/v1/decks', 'fetch');
    expect(post.abort).toHaveBeenCalled();
    expect(off.abort).toHaveBeenCalled();
    expect(ok.continue).toHaveBeenCalled();
    expect(session.blocked.entries()).toEqual([
      { method: 'GET', pattern: 'tracker.other.test/x', count: 1 },
      { method: 'POST', pattern: 'api.example.test/graphql', count: 1 },
    ]);
  });

  it('reports what it blocked', async () => {
    const { emitRequest, request, session } = await open(true);
    await emitRequest('POST', 'https://api.example.test/graphql', 'fetch');
    await request('POST', 'https://api.example.test/graphql', 'fetch');
    await request('GET', 'https://tracker.other.test/x', 'xhr');
    const text = requestSummaryLines(session).join('\n');
    expect(text).toContain('All of these were aborted by --strict-guard.');
    expect(text).toContain('GET tracker.other.test/x x1');
    expect(text).toContain('re-run without --strict-guard');
  });
});

describe('request summary', () => {
  it('says so when there were no non-GET requests, and ignores GET/HEAD', () => {
    const nonGet = new NonGetLog();
    nonGet.add({ method: 'get', pattern: 'h.test/a' });
    nonGet.add({ method: 'HEAD', pattern: 'h.test/a' });
    const lines = requestSummaryLines({ strictGuard: false, blocked: new BlockedLog(), nonGet });
    expect(lines.join('\n')).toContain('Non-GET requests the page made: none.');
  });
});
