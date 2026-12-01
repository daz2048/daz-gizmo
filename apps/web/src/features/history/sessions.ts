import type { QuestionKind } from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import type { ReviewLogRow } from '../../db/types.ts';
import { dayKey, MINUTE_MS } from '../../lib/time.ts';

/**
 * Study sessions are not stored: they are derived from the review log. A pause of more than this between two
 * answers starts a new session, so history that was imported or recorded before this feature groups the same way.
 */
export const SESSION_GAP_MS = 30 * MINUTE_MS;

/** A card left on screen while you make tea should not count as an hour of study. */
export const ANSWER_CAP_MS = 5 * MINUTE_MS;

export interface SessionDeck {
  deckId: string;
  answers: number;
  correct: number;
}

export interface StudySessionRecord {
  /** The first answer's time; stable, so it can be used in an address. */
  key: string;
  start: number;
  end: number;
  /** Time spent answering, each answer capped at `ANSWER_CAP_MS`. */
  activeMs: number;
  /** Oldest first. */
  answers: ReviewLogRow[];
  correct: number;
  /** 0..1, or `null` without answers. */
  accuracy: number | null;
  /** Distinct cards in the order they were first answered. */
  cardIds: string[];
  /** Cards seen for the first time in this session. */
  newCards: number;
  /** In the order they were first studied. */
  decks: SessionDeck[];
  kinds: QuestionKind[];
  /** Cards whose last answer in the session was wrong, in the order they were first answered. */
  mistakes: string[];
}

export const cappedMs = (log: ReviewLogRow) => Math.min(log.durationMs, ANSWER_CAP_MS);

export function summariseSession(answers: ReviewLogRow[]): StudySessionRecord {
  const first = answers[0];
  const last = answers.at(-1);
  if (!first || !last) throw new Error('A session needs at least one answer');
  const decks = new Map<string, SessionDeck>();
  const latest = new Map<string, boolean>();
  const kinds = new Set<QuestionKind>();
  let correct = 0;
  let activeMs = 0;
  let newCards = 0;
  for (const log of answers) {
    if (log.correct) correct++;
    if (log.state === 0) newCards++;
    activeMs += cappedMs(log);
    kinds.add(log.questionKind);
    latest.set(log.cardId, log.correct);
    const deck = decks.get(log.deckId) ?? { deckId: log.deckId, answers: 0, correct: 0 };
    deck.answers++;
    if (log.correct) deck.correct++;
    decks.set(log.deckId, deck);
  }
  return {
    key: String(first.reviewedAt),
    start: first.reviewedAt - cappedMs(first),
    end: last.reviewedAt,
    activeMs,
    answers,
    correct,
    accuracy: correct / answers.length,
    cardIds: [...latest.keys()],
    newCards,
    decks: [...decks.values()],
    kinds: [...kinds],
    mistakes: [...latest].filter(([, ok]) => !ok).map(([id]) => id),
  };
}

const byTime = (a: ReviewLogRow, b: ReviewLogRow) =>
  a.reviewedAt - b.reviewedAt || a.id.localeCompare(b.id);

/** Splits answers into sessions wherever the pause between two answers is longer than `gapMs`. Newest first. */
export function groupSessions(
  logs: Iterable<ReviewLogRow>,
  gapMs = SESSION_GAP_MS,
): StudySessionRecord[] {
  const sorted = [...logs].sort(byTime);
  const groups: ReviewLogRow[][] = [];
  let current: ReviewLogRow[] = [];
  for (const log of sorted) {
    const previous = current.at(-1);
    if (previous && log.reviewedAt - previous.reviewedAt > gapMs) {
      groups.push(current);
      current = [];
    }
    current.push(log);
  }
  if (current.length > 0) groups.push(current);
  return groups.map(summariseSession).reverse();
}

/** The same session with only the answers `keep` accepts; `null` when none are left. The key stays the same. */
export function narrowSession(
  session: StudySessionRecord,
  keep: (log: ReviewLogRow) => boolean,
): StudySessionRecord | null {
  const answers = session.answers.filter(keep);
  if (answers.length === session.answers.length) return session;
  if (answers.length === 0) return null;
  return { ...summariseSession(answers), key: session.key };
}

export interface SessionDay {
  day: string;
  sessions: StudySessionRecord[];
}

/** Groups sessions (newest first) by the calendar day they started on. */
export function groupByDay(sessions: StudySessionRecord[], timeZone?: string): SessionDay[] {
  const out: SessionDay[] = [];
  for (const session of sessions) {
    const day = dayKey(session.start, timeZone);
    const last = out.at(-1);
    if (last?.day === day) last.sessions.push(session);
    else out.push({ day, sessions: [session] });
  }
  return out;
}

export interface Totals {
  sessions: number;
  answers: number;
  correct: number;
  accuracy: number | null;
  activeMs: number;
}

export function totals(sessions: StudySessionRecord[]): Totals {
  let answers = 0;
  let correct = 0;
  let activeMs = 0;
  for (const s of sessions) {
    answers += s.answers.length;
    correct += s.correct;
    activeMs += s.activeMs;
  }
  return {
    sessions: sessions.length,
    answers,
    correct,
    accuracy: answers === 0 ? null : correct / answers,
    activeMs,
  };
}

/** Distinct cards to restudy across sessions (newest first), in the order you first met them. */
export function mistakesOf(sessions: StudySessionRecord[]): string[] {
  const out = new Set<string>();
  for (const s of [...sessions].reverse()) for (const id of s.mistakes) out.add(id);
  return [...out];
}

const between = (db: AppDb, lower: number, upper: number, includeUpper: boolean) =>
  db.reviewLogs.where('reviewedAt').between(lower, upper, true, includeUpper).toArray();

/**
 * Answers in `[from, to)`, plus the answers just outside that belong to the same sessions, so a session cut by
 * the window's edge is still complete. Each step only reads the `gapMs` beyond the current edge.
 */
export async function loadLogsForSessions(
  db: AppDb,
  from: number,
  to: number,
  gapMs = SESSION_GAP_MS,
): Promise<ReviewLogRow[]> {
  let logs = await between(db, from, to, false);
  let lower = from;
  for (let first = logs[0]; first && first.reviewedAt - gapMs < lower; first = logs[0]) {
    const before = await between(db, first.reviewedAt - gapMs, lower, false);
    if (before.length === 0) break;
    lower = first.reviewedAt - gapMs;
    logs = [...before, ...logs];
  }
  let upper = to;
  for (let last = logs.at(-1); last && last.reviewedAt + gapMs >= upper; last = logs.at(-1)) {
    const after = await between(db, upper, last.reviewedAt + gapMs, true);
    if (after.length === 0) break;
    upper = last.reviewedAt + gapMs + 1;
    logs = [...logs, ...after];
  }
  return logs;
}

/** Sessions with at least one answer in `[from, to)`, complete at both edges. Newest first. */
export async function loadSessions(
  db: AppDb,
  from: number,
  to: number,
  gapMs = SESSION_GAP_MS,
): Promise<StudySessionRecord[]> {
  return groupSessions(await loadLogsForSessions(db, from, to, gapMs), gapMs);
}

/** The session that contains the answer given at `at`, or `null` if there was none. */
export async function loadSessionAt(
  db: AppDb,
  at: number,
  gapMs = SESSION_GAP_MS,
): Promise<StudySessionRecord | null> {
  const sessions = await loadSessions(db, at, at + 1, gapMs);
  return sessions.find((s) => s.answers.some((a) => a.reviewedAt === at)) ?? null;
}

/** Time of the newest answer before `before`, to know whether there is older history to show. */
export async function latestAnswerBefore(db: AppDb, before: number): Promise<number | null> {
  const log = await db.reviewLogs.where('reviewedAt').below(before).last();
  return log?.reviewedAt ?? null;
}
