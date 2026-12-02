import { z } from 'zod';
import { cardMarkdown } from '../content/face.ts';
import { extractMediaIds } from '../content/media.ts';
import { CardSchema } from './card.ts';
import { IdSchema, MediaIdSchema, TimestampSchema } from './common.ts';
import { DeckSchema, FolderSchema, MediaSchema } from './deck.ts';
import { ReviewLogSchema, ScheduleSchema } from './schedule.ts';

export const BUNDLE_SCHEMA_ID = 'daz-gizmo/bundle';
/**
 * 2: `ReviewLog.questionKind` gained true_false, multi_select, order_items and match_pairs.
 * 3: optional `settings` section, so a restore can bring back the study preferences.
 * 4: `deletions`, so deleted decks and cards stay deleted across a restore and keep their review history.
 * 5: `mascots` (uploaded home-page mascots, bytes in `media`) and `settings.appearance.mascot`.
 * 6: optional `Deck.position`, so decks and folders share one order inside their parent.
 * 7: `gemLedger` (gem grants, purchases and uses) and optional `ReviewLog.hinted`.
 * 8: optional `settings.profile.name`, the name the app greets you by.
 * Older bundles are upgraded on parse; their data is unchanged.
 */
export const BUNDLE_VERSION = 8;

/**
 * One change to the gem wallet. Earned gems are derived from review logs and never stored; only
 * grants, purchases, uses and chest results are. `gems` and `qty` are signed deltas.
 */
export const GemLedgerEntrySchema = z.object({
  id: z.string().min(1).max(200),
  at: TimestampSchema,
  kind: z.enum(['grant', 'purchase', 'use', 'chest']),
  gems: z.number().int(),
  /** `freeze`, `repair`, `hint` or a cosmetic id such as `palette:sunset`; unknown items are ignored. */
  item: z.string().min(1).max(100).optional(),
  qty: z.number().int().optional(),
  /** The streak day (`YYYY-MM-DD`) a freeze or repair protects. */
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** The card a hint was used on. */
  cardId: IdSchema.optional(),
});
export type GemLedgerEntry = z.infer<typeof GemLedgerEntrySchema>;

/**
 * A deck or card the user deleted. Imports skip items that match it (by Gizmo id or by id) unless asked
 * to bring them back, and review logs may still point at a deleted card so the history survives.
 */
export const DeletionSchema = z.object({
  kind: z.enum(['deck', 'card']),
  id: IdSchema,
  gizmoId: z.string().min(1).optional(),
  deletedAt: TimestampSchema,
});
export type Deletion = z.infer<typeof DeletionSchema>;

/** Only preferences the user explicitly saved. Values are validated by the app when applied. */
export const StudyPrefsSchema = z.object({
  newPerDay: z.number().optional(),
  questionMode: z.string().optional(),
  desiredRetention: z.number().optional(),
});
/** `mascot` is `builtin:<slug>` or `upload:<sha256>`; the app falls back to its default if it is unknown. */
export const AppearancePrefsSchema = z.object({ mascot: z.string().min(1).max(200).optional() });
/** The name the app shows; the app cleans it and shortens it for display when applied. */
export const ProfilePrefsSchema = z.object({ name: z.string().min(1).max(400).optional() });
export const BundleSettingsSchema = z.object({
  study: StudyPrefsSchema.optional(),
  appearance: AppearancePrefsSchema.optional(),
  profile: ProfilePrefsSchema.optional(),
});
export type BundleSettings = z.infer<typeof BundleSettingsSchema>;

/** A mascot image the user uploaded; its bytes are the `media` entry with the same id. */
export const MascotSchema = z.object({
  id: MediaIdSchema,
  name: z.string().min(1).max(60),
  mime: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  animated: z.boolean(),
  addedAt: TimestampSchema,
});
export type Mascot = z.infer<typeof MascotSchema>;

/**
 * The contract between the Gizmo exporter and the app, and also the app's own backup format,
 * so scrape-import and backup-restore share one code path.
 */
export const ExportBundleSchema = z.object({
  schema: z.literal(BUNDLE_SCHEMA_ID),
  version: z.literal(BUNDLE_VERSION),
  exportedAt: TimestampSchema,
  source: z.enum(['gizmo', 'app-backup']),
  folders: z.array(FolderSchema).default([]),
  decks: z.array(DeckSchema).default([]),
  cards: z.array(CardSchema).default([]),
  media: z.array(MediaSchema).default([]),
  schedule: z.array(ScheduleSchema).default([]),
  reviewLogs: z.array(ReviewLogSchema).default([]),
  deletions: z.array(DeletionSchema).default([]),
  mascots: z.array(MascotSchema).default([]),
  gemLedger: z.array(GemLedgerEntrySchema).default([]),
  settings: BundleSettingsSchema.optional(),
});
export type ExportBundle = z.infer<typeof ExportBundleSchema>;

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

/** Upgrades older bundle versions to the current one; anything else is left for the schema to reject. */
function migrateBundle(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('version' in input)) return input;
  let bundle: { version: unknown } = input;
  // Each step so far only added something the schema accepts, so upgrading changes nothing else.
  if (bundle.version === 1) bundle = { ...bundle, version: 2 };
  if (bundle.version === 2) bundle = { ...bundle, version: 3 };
  if (bundle.version === 3) bundle = { ...bundle, version: 4 };
  if (bundle.version === 4) bundle = { ...bundle, version: 5 };
  if (bundle.version === 5) bundle = { ...bundle, version: 6 };
  if (bundle.version === 6) bundle = { ...bundle, version: 7 };
  if (bundle.version === 7) bundle = { ...bundle, version: 8 };
  return bundle;
}

export function parseBundle(input: unknown): ParseResult<ExportBundle> {
  const result = ExportBundleSchema.safeParse(migrateBundle(input));
  if (result.success) return { ok: true, value: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}

export function emptyBundle(source: ExportBundle['source'], exportedAt: number): ExportBundle {
  return {
    schema: BUNDLE_SCHEMA_ID,
    version: BUNDLE_VERSION,
    exportedAt,
    source,
    folders: [],
    decks: [],
    cards: [],
    media: [],
    schedule: [],
    reviewLogs: [],
    deletions: [],
    mascots: [],
    gemLedger: [],
  };
}

export interface IntegrityReport {
  errors: string[];
  warnings: string[];
}

function duplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) (seen.has(id) ? dup : seen).add(id);
  return [...dup];
}

/** Referential checks that a plain schema parse cannot express. */
export function checkBundleIntegrity(bundle: ExportBundle): IntegrityReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const collections: [string, string[]][] = [
    ['folder', bundle.folders.map((f) => f.id)],
    ['deck', bundle.decks.map((d) => d.id)],
    ['card', bundle.cards.map((c) => c.id)],
    ['media', bundle.media.map((m) => m.id)],
    ['schedule', bundle.schedule.map((s) => s.cardId)],
    ['reviewLog', bundle.reviewLogs.map((r) => r.id)],
    ['deletion', bundle.deletions.map((d) => `${d.kind}:${d.id}`)],
    ['mascot', bundle.mascots.map((m) => m.id)],
    ['gemLedger', bundle.gemLedger.map((g) => g.id)],
  ];
  for (const [name, ids] of collections) {
    for (const id of duplicates(ids)) errors.push(`duplicate ${name} id: ${id}`);
  }

  const folderIds = new Set(bundle.folders.map((f) => f.id));
  const deckIds = new Set(bundle.decks.map((d) => d.id));
  const cardIds = new Set(bundle.cards.map((c) => c.id));
  const mediaIds = new Set(bundle.media.map((m) => m.id));
  const deletedCardIds = new Set(
    bundle.deletions.filter((d) => d.kind === 'card').map((d) => d.id),
  );

  for (const f of bundle.folders) {
    if (f.parentId && !folderIds.has(f.parentId))
      errors.push(`folder ${f.id}: missing parent ${f.parentId}`);
  }
  for (const d of bundle.decks) {
    if (d.folderId && !folderIds.has(d.folderId))
      errors.push(`deck ${d.id}: missing folder ${d.folderId}`);
  }
  for (const c of bundle.cards) {
    if (!deckIds.has(c.deckId)) errors.push(`card ${c.id}: missing deck ${c.deckId}`);
    const wanted = new Set(cardMarkdown(c).flatMap(extractMediaIds));
    if (c.type === 'image_question') wanted.add(c.content.mediaId);
    for (const id of wanted) {
      if (!mediaIds.has(id)) warnings.push(`card ${c.id}: media ${id} not listed in bundle`);
    }
  }
  for (const s of bundle.schedule) {
    if (!cardIds.has(s.cardId)) errors.push(`schedule for unknown card ${s.cardId}`);
  }
  for (const r of bundle.reviewLogs) {
    // A deleted card keeps its review history, so its logs are valid without the card.
    if (!cardIds.has(r.cardId) && !deletedCardIds.has(r.cardId))
      errors.push(`reviewLog ${r.id}: unknown card ${r.cardId}`);
  }
  for (const d of bundle.deletions) {
    const live = d.kind === 'card' ? cardIds : deckIds;
    if (live.has(d.id)) errors.push(`${d.kind} ${d.id} is listed and also marked deleted`);
  }
  for (const m of bundle.mascots) {
    if (!mediaIds.has(m.id)) errors.push(`mascot ${m.id}: media not listed in bundle`);
  }
  for (const d of bundle.decks) {
    if (!bundle.cards.some((c) => c.deckId === d.id))
      warnings.push(`deck ${d.id} ("${d.title}") has no cards`);
  }
  return { errors, warnings };
}
