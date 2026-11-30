import { z } from 'zod';
import { IdSchema, MediaIdSchema, OriginSchema, TimestampSchema } from './common.ts';

export const FolderSchema = z.object({
  id: IdSchema,
  parentId: IdSchema.optional(),
  name: z.string(),
  position: z.number().int(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  origin: OriginSchema.optional(),
});
export type Folder = z.infer<typeof FolderSchema>;

export const DeckSchema = z.object({
  id: IdSchema,
  folderId: IdSchema.optional(),
  title: z.string(),
  description: z.string().optional(),
  /** Order among the folders and decks that share its parent; decks without one sort after, by title. */
  position: z.number().int().optional(),
  archivedAt: TimestampSchema.optional(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  origin: OriginSchema.optional(),
});
export type Deck = z.infer<typeof DeckSchema>;

/** Media metadata. `dataBase64` is optional so text-only bundles stay small. */
export const MediaSchema = z.object({
  id: MediaIdSchema,
  mime: z.string().min(1),
  size: z.number().int().nonnegative(),
  sourceUrl: z.string().optional(),
  dataBase64: z.string().optional(),
});
export type Media = z.infer<typeof MediaSchema>;
