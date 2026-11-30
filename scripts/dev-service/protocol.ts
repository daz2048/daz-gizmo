/** Messages between the dev service and the web UI (`GET /events`, `GET /status`). No node imports: the web app uses it too. */

export type Phase = 'starting' | 'running' | 'restarting' | 'failed' | 'stopping';

export interface DataNotice {
  id: string;
  path: string;
  kind: 'bundle' | 'backup';
  status: 'new' | 'changed' | 'unreadable';
  decks?: number;
  cards?: number;
  version?: number;
  source?: string;
  problem?: string;
  detectedAt: number;
}

export interface Snapshot {
  version: string;
  phase: Phase;
  pid: number;
  startedAt: number;
  restarts: number;
  lastError: string | null;
  /** The address Vite reported (for example http://localhost:5173) once the dev server is ready. */
  appUrl: string | null;
  clients: number;
  /** Present when something changed that needs a restart; `restartInMs` is null once skipped. */
  restart: {
    reasons: string[];
    install: boolean;
    restartInMs: number | null;
    skipped: boolean;
  } | null;
  /** Set when the supervisor scripts themselves changed (needs a manual `./start-gizmo.sh stop && ./start-gizmo.sh`). */
  service: string | null;
  data: DataNotice[];
}
