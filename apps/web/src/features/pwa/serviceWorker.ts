import { useSyncExternalStore } from 'react';
import { requestPersistence } from '../../db/persist.ts';

/** The new worker that has installed and waits for the page to say it may take over. */
let waiting: ServiceWorker | null = null;
let reloadWhenReplaced = false;
const listeners = new Set<() => void>();

function setWaiting(worker: ServiceWorker | null) {
  waiting = worker;
  for (const notify of listeners) notify();
}

/**
 * Registers the offline worker (sw/sw.js, emitted by the build). Production builds only: the dev server
 * (`./start-gizmo.sh`, `npm run dev`) always serves fresh code, and tests never register one.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  const container = navigator.serviceWorker;

  container.addEventListener('controllerchange', () => {
    if (reloadWhenReplaced) window.location.reload();
  });
  // Installing to the home screen is when phones are most willing to keep the data for good.
  window.addEventListener('appinstalled', () => void requestPersistence());

  window.addEventListener('load', () => {
    container
      .register(`${base}sw.js`, { scope: base })
      .then((registration) => {
        // Only an update is announced; the very first install has nothing to replace.
        const announce = (worker: ServiceWorker | null) =>
          container.controller && setWaiting(worker);
        announce(registration.waiting);
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed') announce(installing);
          });
        });
      })
      .catch(() => undefined);
  });
}

/** Lets the waiting worker take over; the page reloads once it has. */
export function applyServiceWorkerUpdate(): void {
  reloadWhenReplaced = true;
  waiting?.postMessage({ type: 'SKIP_WAITING' });
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

export const useUpdateReady = (): boolean =>
  useSyncExternalStore(subscribe, () => waiting !== null);
