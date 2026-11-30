import type { Snapshot } from './useDevService.ts';

/** How long the "restarted" notice stays once the dev server is back (or the page reloaded). */
export const RESTARTED_VISIBLE_MS = 15_000;
const SEEN_KEY = 'julia-studyfox.serviceSeen';
const NOTE_KEY = 'julia-studyfox.serviceNote';
export const NOTE_SNOOZE_MS = 60 * 60 * 1000;

export interface RestartedNotice {
  kind: 'restart' | 'relaunch';
  previousPid: number;
  /** When the tab first saw the app running again; the notice hides `RESTARTED_VISIBLE_MS` later. */
  visibleSince: number | null;
  dismissed: boolean;
}

/** What this tab last saw from the service. Kept in sessionStorage because Vite reloads the page after a restart. */
export interface SeenService {
  pid: number;
  restarts: number;
  notice: RestartedNotice | null;
}

/** Compares a new snapshot with what the tab saw before; the first snapshot only sets the baseline. */
export function trackService(prev: SeenService | null, s: Snapshot, now: number): SeenService {
  if (!prev) return { pid: s.pid, restarts: s.restarts, notice: null };
  let notice = prev.notice;
  if (s.pid !== prev.pid) {
    notice = { kind: 'relaunch', previousPid: prev.pid, visibleSince: null, dismissed: false };
  } else if (s.restarts > prev.restarts) {
    notice = { kind: 'restart', previousPid: prev.pid, visibleSince: null, dismissed: false };
  }
  if (notice && notice.visibleSince === null && s.phase === 'running') {
    notice = { ...notice, visibleSince: now };
  }
  return { pid: s.pid, restarts: s.restarts, notice };
}

export function noticeVisible(n: RestartedNotice | null, now: number): n is RestartedNotice {
  return (
    !!n && !n.dismissed && n.visibleSince !== null && now - n.visibleSince < RESTARTED_VISIBLE_MS
  );
}

export function loadSeen(now: number): SeenService | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? 'null') as SeenService | null;
    if (!raw || typeof raw.pid !== 'number' || typeof raw.restarts !== 'number') return null;
    // A reload during the notice gives it its full time again, so it is not gone before it is read.
    const n = raw.notice;
    return noticeVisible(n, now) ? { ...raw, notice: { ...n, visibleSince: now } } : raw;
  } catch {
    return null;
  }
}

export function saveSeen(seen: SeenService): void {
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Private mode: the notice may just not survive a reload.
  }
}

/** Snooze or dismissal of the "service scripts changed" note, for one version of the changed scripts. */
export interface NoteChoice {
  key: string;
  /** Hidden until this time; null means dismissed until the scripts change again. */
  until: number | null;
}

export function loadNoteChoice(): NoteChoice | null {
  try {
    const raw = JSON.parse(localStorage.getItem(NOTE_KEY) ?? 'null') as NoteChoice | null;
    return raw && typeof raw.key === 'string' ? raw : null;
  } catch {
    return null;
  }
}

export function saveNoteChoice(choice: NoteChoice): void {
  try {
    localStorage.setItem(NOTE_KEY, JSON.stringify(choice));
  } catch {
    // Private mode: the note just comes back after a reload.
  }
}

export function noteHidden(key: string | null, choice: NoteChoice | null, now: number): boolean {
  if (!key || !choice || choice.key !== key) return false;
  return choice.until === null || now < choice.until;
}
