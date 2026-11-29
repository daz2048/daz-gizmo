import type { CardState, RatingValue, Schedule } from '../schema/schedule.ts';
import { DefaultScheduler } from 'ts-fsrs';

export interface SchedulerOptions {
  /** Target recall probability, default 0.9. */
  desiredRetention?: number;
  /** Maximum interval in days, default 36500. */
  maximumInterval?: number;
  enableFuzz?: boolean;
}

export interface ReviewOutcome {
  schedule: Schedule;
  /** Card state before the review. */
  stateBefore: CardState;
}

export interface IntervalPreview {
  due: number;
  scheduledDays: number;
}

export interface CardScheduler {
  newSchedule(cardId: string, now: number): Schedule;
  review(schedule: Schedule, rating: RatingValue, now: number): ReviewOutcome;
  /** Result of each rating, so the UI can show "Again 1m / Good 4d". */
  preview(schedule: Schedule, now: number): Record<RatingValue, IntervalPreview>;
  /** Estimated recall probability 0..1 at `now`. */
  retrievability(schedule: Schedule, now: number): number;
}

const STATUS = ['new', 'learning', 'review', 'relearning'] as const;
const DAY_MS = 86_400_000;

// ts-fsrs v6's generic card types disagree with each other (e.g. stabilityFast), so the
// boundary is deliberately loose and covered by tests instead.
function toFsrsCard(s: Schedule): never {
  return {
    cardId: s.cardId,
    stability: s.stability,
    // FSRS-7 rejects a reviewed card whose fast stability is 0 (e.g. data imported without it).
    stabilityFast: s.stabilityFast > 0 ? s.stabilityFast : s.stability,
    difficulty: s.difficulty,
    state: s.state,
    scheduleStatus: STATUS[s.state],
    dueAt: new Date(s.due),
    lastReviewAt: s.lastReview === null ? null : new Date(s.lastReview),
    reps: s.reps,
    lapses: s.lapses,
    scheduledDays: s.scheduledDays,
    learningStep: s.learningStep,
  } as never;
}

function fromFsrsCard(cardId: string, c: unknown): Schedule {
  const x = c as Record<string, unknown>;
  const last = x.lastReviewAt as Date | null;
  return {
    cardId,
    due: (x.dueAt as Date).getTime(),
    state: x.state as CardState,
    stability: x.stability as number,
    stabilityFast: (x.stabilityFast as number | undefined) ?? 0,
    difficulty: x.difficulty as number,
    scheduledDays: x.scheduledDays as number,
    learningStep: x.learningStep as number,
    reps: x.reps as number,
    lapses: x.lapses as number,
    lastReview: last ? last.getTime() : null,
  };
}

/** Thin wrapper over ts-fsrs so the algorithm stays swappable and the stored shape stays stable. */
export async function createScheduler(options: SchedulerOptions = {}): Promise<CardScheduler> {
  const fsrs = await DefaultScheduler({
    desiredRetention: options.desiredRetention ?? 0.9,
    maximumInterval: options.maximumInterval ?? 36_500,
    enableFuzz: options.enableFuzz ?? false,
  });

  return {
    newSchedule(cardId, now) {
      return fromFsrsCard(cardId, fsrs.newCard({ now: new Date(now) }));
    },

    review(schedule, rating, now) {
      const result = fsrs.review({
        card: toFsrsCard(schedule),
        grade: rating,
        now: new Date(now),
      });
      return {
        schedule: fromFsrsCard(schedule.cardId, result.card),
        stateBefore: schedule.state,
      };
    },

    preview(schedule, now) {
      const out = {} as Record<RatingValue, IntervalPreview>;
      for (const item of fsrs.preview({ card: toFsrsCard(schedule), now: new Date(now) })) {
        const next = fromFsrsCard(schedule.cardId, item.card);
        out[item.grade as RatingValue] = { due: next.due, scheduledDays: next.scheduledDays };
      }
      return out;
    },

    retrievability(schedule, now) {
      if (schedule.lastReview === null) return 0;
      const elapsedDays = Math.max(0, (now - schedule.lastReview) / DAY_MS);
      return fsrs.model.forgettingCurve(toFsrsCard(schedule), elapsedDays);
    },
  };
}
