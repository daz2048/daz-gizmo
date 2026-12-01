import { z } from 'zod';
import type { ParseResult } from './bundle.ts';
import { MediaIdSchema, TimestampSchema } from './common.ts';

export const BACKUP_MANIFEST_SCHEMA_ID = 'julia-studyfox/backup-manifest';
export const BACKUP_MANIFEST_VERSION = 1;

/** Why a set was written: `manual` sets are never pruned; `pre-restore` and `pre-delete` are safety copies. */
export const BackupReasonSchema = z.enum(['auto', 'manual', 'pre-restore', 'pre-delete']);
export type BackupReason = z.infer<typeof BackupReasonSchema>;

const Sha256Schema = z.string().regex(/^[a-f0-9]{64}$/, 'expected sha-256 hex');
const CountSchema = z.number().int().nonnegative();
/** A bare file name, never a path, so a manifest cannot point outside its own folder. */
const FileNameSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^/\\]+$/, 'expected a file name without folders')
  .refine((name) => name !== '.' && name !== '..', 'expected a file name');

export const BackupCountsSchema = z.object({
  folders: CountSchema,
  decks: CountSchema,
  cards: CountSchema,
  schedule: CountSchema,
  reviewLogs: CountSchema,
  media: CountSchema,
  deletions: CountSchema,
});
export type BackupCounts = z.infer<typeof BackupCountsSchema>;

/**
 * The sidecar written next to a backup bundle, last, once the bundle was read back and checked: a
 * set without a valid manifest does not exist. It holds no card text, no URLs and no tokens.
 * Kept out of `ExportBundle`, so the bundle contract did not change.
 */
export const BackupManifestSchema = z.object({
  schema: z.literal(BACKUP_MANIFEST_SCHEMA_ID),
  version: z.literal(BACKUP_MANIFEST_VERSION),
  /** Random per browser profile, so two profiles sharing a folder never prune each other's sets. */
  installId: z.string().min(1).max(100),
  createdAt: TimestampSchema,
  reason: BackupReasonSchema,
  appVersion: z.string().min(1).max(50),
  bundle: z.object({
    file: FileNameSchema,
    bytes: CountSchema,
    sha256: Sha256Schema,
    bundleVersion: z.number().int().positive(),
  }),
  /** sha-256 of the bundle without `exportedAt`: equal means nothing changed. */
  contentHash: Sha256Schema,
  counts: BackupCountsSchema,
  /** Images referenced by the bundle and found next to it (written from S4 of backlog item B12). */
  media: z
    .object({ referenced: CountSchema, inFolder: CountSchema, missing: z.array(MediaIdSchema) })
    .optional(),
  /** Evidence, not a claim: a manifest is only written after every check passed. */
  verified: z.object({
    at: TimestampSchema,
    readBack: z.literal(true),
    parsed: z.literal(true),
    integrity: z.literal(true),
  }),
});
export type BackupManifest = z.infer<typeof BackupManifestSchema>;

export function parseBackupManifest(input: unknown): ParseResult<BackupManifest> {
  const result = BackupManifestSchema.safeParse(input);
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}
