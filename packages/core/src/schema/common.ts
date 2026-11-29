import { z } from 'zod';

export const IdSchema = z.string().min(1);
export const TimestampSchema = z.number().int().nonnegative();

/** Sha-256 hex digest used as the content-addressed media id. */
export const MediaIdSchema = z.string().regex(/^[a-f0-9]{64}$/, 'expected sha-256 hex');

/** Where an item came from, so re-imports can upsert instead of duplicating. */
export const OriginSchema = z.object({
  source: z.literal('gizmo'),
  gizmoId: z.string().min(1),
  scrapedAt: TimestampSchema.optional(),
});
export type Origin = z.infer<typeof OriginSchema>;

/**
 * Rich text: Markdown with `==highlight==` spans (the quizzable words),
 * `$..$` / `$$..$$` LaTeX and images as `![alt](media:<sha256>)`.
 */
export const RichSchema = z.object({ md: z.string() });
export type Rich = z.infer<typeof RichSchema>;

export const rich = (md: string): Rich => ({ md });
