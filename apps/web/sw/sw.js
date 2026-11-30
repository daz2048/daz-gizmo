/*
 * Service worker: lets the built app open offline.
 *
 * Everything is the app's own files (same origin): the build precaches the app shell and answers
 * later requests from the cache; the big public-deck files are cached the first time they are used.
 * It never contacts another host and never touches your cards (those live in IndexedDB).
 * vite.config.ts prepends `self.__BUILD__` (version, precache list, every emitted asset); this file is
 * otherwise served as written. A new version waits until the page asks for it (SKIP_WAITING).
 */
const { version, precache, assets } = self.__BUILD__;
const SHELL_PREFIX = 'studyfox-shell-';
const SHELL_CACHE = `${SHELL_PREFIX}${version}`;
const RUNTIME_CACHE = 'studyfox-runtime';
const scope = self.registration.scope;
const toUrl = (path) => new URL(path, scope).href;
const INDEX = toUrl('index.html');

// The only network access in this file: a same-origin GET, checked in the fetch handler below.
// guard:allow-sw-fetch
const network = (request) => fetch(request);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        cache.addAll(precache.map((path) => new Request(toUrl(path), { cache: 'reload' }))),
      ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE) await caches.delete(name);
      }
      // Runtime files are content-hashed: drop the ones this build no longer ships.
      const known = new Set(assets.map(toUrl));
      const runtime = await caches.open(RUNTIME_CACHE);
      for (const request of await runtime.keys()) {
        if (!known.has(request.url)) await runtime.delete(request);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();
});

// guard:allow-sw-fetch (the event name, not a call)
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(scope)) return;
  if (url.href === toUrl('sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(caches.match(INDEX).then((shell) => shell || network(request)));
    return;
  }
  event.respondWith(
    caches.match(request).then(
      (hit) =>
        hit ||
        network(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        }),
    ),
  );
});
