import type { AppliedAnswer } from './answer.ts';
import type { QueueItem } from './queue.ts';

export interface SessionState {
  queue: QueueItem[];
  /** Index of the card being asked; equals `queue.length` when the session is finished. */
  index: number;
  answers: AppliedAnswer[];
}

export const startSession = (items: QueueItem[]): SessionState => ({
  queue: items,
  index: 0,
  answers: [],
});

export const currentItem = (s: SessionState): QueueItem | undefined => s.queue[s.index];

export const isFinished = (s: SessionState): boolean => s.index >= s.queue.length;

export const remaining = (s: SessionState): number => Math.max(0, s.queue.length - s.index);

/** Moves on after an answer; a card that is due again within minutes goes to the end of the queue. */
export function recordAnswer(s: SessionState, applied: AppliedAnswer): SessionState {
  const queue = applied.requeue
    ? [...s.queue, { card: applied.card, schedule: applied.schedule }]
    : s.queue;
  return { queue, index: s.index + 1, answers: [...s.answers, applied] };
}

/** Steps back to the previous question. Answers are undone last-in, first-out. */
export function undoLast(s: SessionState): { state: SessionState; undone: AppliedAnswer } | null {
  const undone = s.answers.at(-1);
  if (!undone) return null;
  const queue = undone.requeue ? s.queue.slice(0, -1) : s.queue;
  return {
    undone,
    state: { queue, index: s.index - 1, answers: s.answers.slice(0, -1) },
  };
}

export interface SessionSummary {
  answered: number;
  correct: number;
  /** 0..1, or `null` before any answer. */
  accuracy: number | null;
  uniqueCards: number;
  /** Earliest next review among the cards studied. */
  nextDue: number | null;
}

export function summarise(s: SessionState): SessionSummary {
  const answered = s.answers.length;
  const correct = s.answers.filter((a) => a.log.correct).length;
  const latest = new Map<string, number>();
  for (const a of s.answers) latest.set(a.card.id, a.schedule.due);
  return {
    answered,
    correct,
    accuracy: answered === 0 ? null : correct / answered,
    uniqueCards: latest.size,
    nextDue: latest.size === 0 ? null : Math.min(...latest.values()),
  };
}
