// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync(resolve(import.meta.dirname, '../sw/sw.js'), 'utf8');
const SCOPE = 'https://app.test/base/';
const BUILD = {
  version: 'v2',
  precache: ['index.html', 'assets/app.js'],
  assets: ['index.html', 'assets/app.js', 'assets/catalogue.js'],
};

type Handler = (event: Record<string, unknown>) => void;

/** Runs the real sw.js against an in-memory Cache Storage and a scripted network. */
function boot(network: (url: string) => Response = () => new Response('net')) {
  const stores = new Map<string, Map<string, Response>>();
  const store = (name: string) => stores.get(name) ?? stores.set(name, new Map()).get(name)!;
  const urlOf = (r: string | { url: string }) => (typeof r === 'string' ? r : r.url);
  const fetched: string[] = [];
  const fetchStub = vi.fn((r: { url: string }) => {
    fetched.push(r.url);
    return Promise.resolve(network(r.url));
  });
  const caches = {
    open: (name: string) =>
      Promise.resolve({
        addAll: async (requests: { url: string }[]) => {
          for (const r of requests) store(name).set(r.url, await fetchStub(r));
        },
        put: (r: { url: string }, res: Response) =>
          Promise.resolve(void store(name).set(r.url, res)),
        keys: () => Promise.resolve([...store(name).keys()].map((url) => new Request(url))),
        delete: (r: { url: string }) => Promise.resolve(store(name).delete(r.url)),
      }),
    keys: () => Promise.resolve([...stores.keys()]),
    delete: (name: string) => Promise.resolve(stores.delete(name)),
    match: (r: string | { url: string }) => {
      for (const s of stores.values()) {
        const hit = s.get(urlOf(r));
        if (hit) return Promise.resolve(hit.clone());
      }
      return Promise.resolve(undefined);
    },
  };
  const handlers = new Map<string, Handler>();
  const self = {
    registration: { scope: SCOPE },
    location: { origin: 'https://app.test' },
    clients: { claim: vi.fn(() => Promise.resolve()) },
    skipWaiting: vi.fn(() => Promise.resolve()),
    addEventListener: (type: string, fn: Handler) => handlers.set(type, fn),
    __BUILD__: BUILD,
  };
  runInNewContext(SOURCE, { self, caches, fetch: fetchStub, URL, Request, Promise });

  const waitUntil = async (type: string) => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(type)?.({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  };
  const request = (
    path: string,
    init: { method?: string; mode?: string; origin?: string } = {},
  ) => ({
    method: init.method ?? 'GET',
    mode: init.mode ?? 'cors',
    url: new URL(path, init.origin ?? SCOPE).href,
    headers: new Headers(),
  });
  /** The response the worker gave, or null when it left the request to the browser. */
  const fetchEvent = async (req: ReturnType<typeof request>) => {
    let given: Promise<Response> | null = null;
    handlers.get('fetch')?.({ request: req, respondWith: (p: Promise<Response>) => (given = p) });
    return given ? await (given as Promise<Response>) : null;
  };
  return { stores, store, self, handlers, fetched, waitUntil, request, fetchEvent };
}

describe('service worker', () => {
  it('precaches the shell on install, bypassing the HTTP cache', async () => {
    const sw = boot();
    await sw.waitUntil('install');
    expect([...sw.store('studyfox-shell-v2').keys()]).toEqual([
      `${SCOPE}index.html`,
      `${SCOPE}assets/app.js`,
    ]);
  });

  it('drops old shell caches and files this build no longer ships, then takes over', async () => {
    const sw = boot();
    sw.store('studyfox-shell-v1').set('x', new Response('old'));
    sw.store('studyfox-runtime').set(`${SCOPE}assets/catalogue.js`, new Response('keep'));
    sw.store('studyfox-runtime').set(`${SCOPE}assets/gone.js`, new Response('drop'));
    sw.store('something-else').set('y', new Response('not ours'));
    await sw.waitUntil('activate');
    expect([...sw.stores.keys()].sort()).toEqual(['something-else', 'studyfox-runtime']);
    expect([...sw.store('studyfox-runtime').keys()]).toEqual([`${SCOPE}assets/catalogue.js`]);
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });

  it('opens any page of the app offline from the cached shell', async () => {
    const sw = boot();
    sw.store('studyfox-shell-v2').set(`${SCOPE}index.html`, new Response('shell'));
    const res = await sw.fetchEvent(sw.request('decks/abc', { mode: 'navigate' }));
    expect(await res?.text()).toBe('shell');
    expect(sw.fetched).toEqual([]);
  });

  it('serves a cached file without the network and caches a new one for next time', async () => {
    const sw = boot((url) => new Response(`from ${url}`));
    sw.store('studyfox-shell-v2').set(`${SCOPE}assets/app.js`, new Response('cached'));
    expect(await (await sw.fetchEvent(sw.request('assets/app.js')))?.text()).toBe('cached');
    expect(sw.fetched).toEqual([]);

    await sw.fetchEvent(sw.request('assets/catalogue.js'));
    expect(sw.fetched).toEqual([`${SCOPE}assets/catalogue.js`]);
    await Promise.resolve();
    expect([...sw.store('studyfox-runtime').keys()]).toEqual([`${SCOPE}assets/catalogue.js`]);
  });

  it('does not cache a failed response', async () => {
    const sw = boot(() => new Response('nope', { status: 404 }));
    await sw.fetchEvent(sw.request('assets/missing.js'));
    await Promise.resolve();
    expect(sw.stores.has('studyfox-runtime')).toBe(false);
  });

  it('leaves other origins, other paths, writes, ranges and its own script alone', async () => {
    const sw = boot();
    expect(await sw.fetchEvent(sw.request('/x.js', { origin: 'https://cdn.test' }))).toBeNull();
    expect(
      await sw.fetchEvent(sw.request('/elsewhere/x.js', { origin: 'https://app.test' })),
    ).toBeNull();
    expect(await sw.fetchEvent(sw.request('assets/app.js', { method: 'POST' }))).toBeNull();
    expect(await sw.fetchEvent(sw.request('sw.js'))).toBeNull();
    const ranged = sw.request('assets/app.js');
    ranged.headers.set('range', 'bytes=0-9');
    expect(await sw.fetchEvent(ranged)).toBeNull();
    expect(sw.fetched).toEqual([]);
  });

  it('waits for the page before replacing the running version', () => {
    const sw = boot();
    sw.handlers.get('message')?.({ data: { type: 'other' } });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    sw.handlers.get('message')?.({ data: { type: 'SKIP_WAITING' } });
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });
});
