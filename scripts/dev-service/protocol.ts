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

/** Where a dev-server restart is: stopping → (installing) → starting → done, or failed. */
export type RestartStep = 'stopping' | 'installing' | 'starting' | 'done' | 'failed';

/** The most recent dev-server restart, so the CLI and the web UI can say what happened. */
export interface RestartRecord {
  /** Increases with every restart attempt; `POST /restart` answers with it. */
  id: number;
  /** command line, web UI, countdown, no-ui or recovery. */
  trigger: string;
  reasons: string[];
  install: boolean;
  step: RestartStep;
  startedAt: number;
  finishedAt: number | null;
  error: string | null;
}

/** A relaunch of the whole service (new supervisor code), started from the web UI or `restart --service`. */
export interface RelaunchState {
  step: 'checking' | 'relaunching' | 'failed';
  error: string | null;
  at: number;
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
  /** Process id of the dev server (npm, the shell and Vite share its process group). */
  devServerPid: number | null;
  lastRestart: RestartRecord | null;
  /** Set when the supervisor scripts themselves changed; they apply only after a service relaunch. */
  service: string | null;
  /** Identifies the changed script version, so the web UI can snooze or dismiss that note. */
  serviceKey: string | null;
  relaunch: RelaunchState | null;
  data: DataNotice[];
}
