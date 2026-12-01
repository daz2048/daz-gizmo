import { z } from 'zod';
import { IdSchema, TimestampSchema } from './common.ts';

/** FSRS card state: 0 New, 1 Learning, 2 Review, 3 Relearning. */
export const CardStateSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
export type CardState = z.infer<typeof CardStateSchema>;

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export const RatingSchema = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type RatingValue = z.infer<typeof RatingSchema>;

/**
 * Flat, JSON/IndexedDB-friendly scheduling state for one card. Times are epoch ms;
 * the scheduler wrapper converts to the FSRS library's own types at the boundary.
 */
export const ScheduleSchema = z.object({
  cardId: IdSchema,
  due: TimestampSchema,
  state: CardStateSchema,
  stability: z.number(),
  stabilityFast: z.number().default(0),
  difficulty: z.number(),
  scheduledDays: z.number(),
  learningStep: z.number().int(),
  reps: z.number().int(),
  lapses: z.number().int(),
  lastReview: TimestampSchema.nullable(),
});
export type Schedule = z.infer<typeof ScheduleSchema>;

export const QUESTION_KINDS = [
  'flashcard',
  'typing',
  'multiple_choice',
  'true_false',
  'multi_select',
  'order_items',
  'match_pairs',
] as const;
export const QuestionKindSchema = z.enum(QUESTION_KINDS);
export type QuestionKind = z.infer<typeof QuestionKindSchema>;

export const ReviewLogSchema = z.object({
  id: IdSchema,
  cardId: IdSchema,
  deckId: IdSchema,
  rating: RatingSchema,
  /** Card state before this review. */
  state: CardStateSchema,
  reviewedAt: TimestampSchema,
  /** Scheduling result after this review. */
  due: TimestampSchema,
  scheduledDays: z.number(),
  stability: z.number(),
  difficulty: z.number(),
  questionKind: QuestionKindSchema,
  correct: z.boolean(),
  durationMs: z.number().int().nonnegative(),
  /** Set when a hint was used before answering; such an answer earns no gem. */
  hinted: z.boolean().optional(),
});
export type ReviewLog = z.infer<typeof ReviewLogSchema>;
