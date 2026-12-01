import type {
  CardScheduler,
  IntervalPreview,
  QuestionKind,
  RatingValue,
} from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import type { CardRow, ReviewLogRow, ScheduleRow } from '../../db/types.ts';
import { newId } from '../../lib/ids.ts';
import { MINUTE_MS } from '../../lib/time.ts';

/** Cards that come due this soon are asked again before the session ends. */
export const REQUEUE_WINDOW_MS = 10 * MINUTE_MS;

export interface AnswerInput {
  card: CardRow;
  schedule: ScheduleRow | undefined;
  rating: RatingValue;
  questionKind: QuestionKind;
  correct: boolean;
  durationMs: number;
  now: number;
  /** A hint was used on this question. */
  hinted?: boolean;
}

export interface AppliedAnswer {
  card: CardRow;
  /** What to restore on undo; `undefined` means the card had no schedule yet. */
  previous: ScheduleRow | undefined;
  schedule: ScheduleRow;
  log: ReviewLogRow;
  requeue: boolean;
}

/**
 * The schedule to hand to the algorithm. A missing or never-reviewed row counts as a new card.
 */
export function usableSchedule(
  scheduler: CardScheduler,
  cardId: string,
  schedule: ScheduleRow | undefined,
  now: number,
): ScheduleRow {
  if (!schedule || schedule.state === 0 || schedule.stability <= 0)
    return scheduler.newSchedule(cardId, now);
  return schedule;
}

export function previewIntervals(
  scheduler: CardScheduler,
  schedule: ScheduleRow | undefined,
  now: number,
  cardId = schedule?.cardId ?? '',
): Record<RatingValue, IntervalPreview> {
  return scheduler.preview(usableSchedule(scheduler, cardId, schedule, now), now);
}

/** Pure: works out the new schedule and review log for one answer. */
export function applyAnswer(scheduler: CardScheduler, input: AnswerInput): AppliedAnswer {
  const { card, now } = input;
  const before = usableSchedule(scheduler, card.id, input.schedule, now);
  const { schedule, stateBefore } = scheduler.review(before, input.rating, now);
  return {
    card,
    previous: input.schedule,
    schedule,
    requeue: schedule.due - now <= REQUEUE_WINDOW_MS,
    log: {
      id: newId(now),
      cardId: card.id,
      deckId: card.deckId,
      rating: input.rating,
      state: stateBefore,
      reviewedAt: now,
      due: schedule.due,
      scheduledDays: schedule.scheduledDays,
      stability: schedule.stability,
      difficulty: schedule.difficulty,
      questionKind: input.questionKind,
      correct: input.correct,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      ...(input.hinted ? { hinted: true } : {}),
    },
  };
}

/** The schedule and its review log are written together or not at all. */
export async function commitAnswer(db: AppDb, applied: AppliedAnswer): Promise<void> {
  await db.transaction('rw', db.schedule, db.reviewLogs, async () => {
    await db.schedule.put(applied.schedule);
    await db.reviewLogs.add(applied.log);
  });
}

export async function undoAnswer(db: AppDb, applied: AppliedAnswer): Promise<void> {
  await db.transaction('rw', db.schedule, db.reviewLogs, async () => {
    if (applied.previous) await db.schedule.put(applied.previous);
    else await db.schedule.delete(applied.card.id);
    await db.reviewLogs.delete(applied.log.id);
  });
}
