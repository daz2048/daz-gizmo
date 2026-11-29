import { z } from 'zod';
import { IdSchema, MediaIdSchema, OriginSchema, RichSchema, TimestampSchema } from './common.ts';

export const CARD_TYPES = [
  'qa',
  'multi_select',
  'fill_blanks',
  'order_items',
  'match_pairs',
  'true_false',
  'image_question',
] as const;
export type CardType = (typeof CARD_TYPES)[number];

export const QaContentSchema = z.object({
  question: RichSchema,
  answer: RichSchema.optional(),
});

export const MultiSelectContentSchema = z.object({
  question: RichSchema,
  options: z.array(z.object({ text: RichSchema, correct: z.boolean() })),
});

export const FillBlanksContentSchema = z.object({ text: RichSchema });

/** Items are stored in their correct order and shuffled at quiz time. */
export const OrderItemsContentSchema = z.object({
  prompt: RichSchema,
  items: z.array(RichSchema),
});

export const MatchPairsContentSchema = z.object({
  prompt: RichSchema.optional(),
  pairs: z.array(z.object({ left: RichSchema, right: RichSchema })),
});

export const TrueFalseContentSchema = z.object({
  statement: RichSchema,
  answer: z.boolean(),
});

/** Label boxes use normalised 0..1 coordinates relative to the image. */
export const ImageLabelSchema = z.object({
  id: IdSchema,
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  text: z.string(),
});
export const ImageQuestionContentSchema = z.object({
  mediaId: MediaIdSchema,
  caption: RichSchema.optional(),
  labels: z.array(ImageLabelSchema),
});

const cardBase = {
  id: IdSchema,
  deckId: IdSchema,
  position: z.number().int(),
  starred: z.boolean().default(false),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  origin: OriginSchema.optional(),
};

export const CardSchema = z.discriminatedUnion('type', [
  z.object({ ...cardBase, type: z.literal('qa'), content: QaContentSchema }),
  z.object({ ...cardBase, type: z.literal('multi_select'), content: MultiSelectContentSchema }),
  z.object({ ...cardBase, type: z.literal('fill_blanks'), content: FillBlanksContentSchema }),
  z.object({ ...cardBase, type: z.literal('order_items'), content: OrderItemsContentSchema }),
  z.object({ ...cardBase, type: z.literal('match_pairs'), content: MatchPairsContentSchema }),
  z.object({ ...cardBase, type: z.literal('true_false'), content: TrueFalseContentSchema }),
  z.object({ ...cardBase, type: z.literal('image_question'), content: ImageQuestionContentSchema }),
]);

export type Card = z.infer<typeof CardSchema>;
export type CardOf<T extends CardType> = Extract<Card, { type: T }>;
