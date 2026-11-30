import { useCallback, useEffect, useState } from 'react';
import type { Snapshot } from '../../../../../scripts/dev-service/protocol.ts';

export type {
  DataNotice,
  RestartRecord,
  Snapshot,
} from '../../../../../scripts/dev-service/protocol.ts';

/**
 * Set by `./start-gizmo.sh` only (it passes the local control URL to Vite). Absent in production builds, in
 * tests and when Vite runs on its own, so the app makes no request at all in those cases.
 */
export const serviceUrl: string | undefined = import.meta.env.DEV
  ? (import.meta.env['VITE_DAZ_SERVICE_URL'] as string | undefined) || undefined
  : undefined;

export interface DevService {
  snapshot: Snapshot;
  /** When the snapshot arrived (ms since epoch), to count the restart notice down locally. */
  receivedAt: number;
  restartNow: () => void;
  skipRestart: () => void;
  relaunchService: () => void;
}

async function post(path: string): Promise<void> {
  if (!serviceUrl) return;
  try {
    // guard:allow-dev-service
    await fetch(`${serviceUrl}${path}`, { method: 'POST', headers: { 'X-Daz-Service': '1' } });
  } catch {
    // The service may already be restarting; the next event shows the real state.
  }
}

/** Live state of the `./start-gizmo.sh` service, or null when the app is not running under it. */
export function useDevService(): DevService | null {
  const [state, setState] = useState<{ snapshot: Snapshot; receivedAt: number } | null>(null);

  useEffect(() => {
    if (!serviceUrl) return;
    // guard:allow-dev-service
    const source = new EventSource(`${serviceUrl}/events`);
    source.addEventListener('state', (e) => {
      setState({ snapshot: JSON.parse((e as MessageEvent<string>).data), receivedAt: Date.now() });
    });
    // EventSource reconnects by itself while the service restarts.
    return () => source.close();
  }, []);

  const restartNow = useCallback(() => void post('/restart'), []);
  const skipRestart = useCallback(() => void post('/skip'), []);
  const relaunchService = useCallback(() => void post('/relaunch'), []);
  return state ? { ...state, restartNow, skipRestart, relaunchService } : null;
}
