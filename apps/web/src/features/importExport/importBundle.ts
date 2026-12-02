import {
  BackupError,
  BUNDLE_SCHEMA_ID,
  BUNDLE_VERSION,
  checkBundleIntegrity,
  contentHash,
  parseBundle,
  type ExportBundle,
  type Origin,
} from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import { withContentHash } from '../../db/repositories/cards.ts';
import type {
  CardRow,
  DeckRow,
  DeletionRow,
  EntityCounts,
  FolderRow,
  ImportCounts,
  ImportRunRow,
  MediaRow,
  ReviewLogRow,
  ScheduleRow,
} from '../../db/types.ts';
import { i18n } from '../../i18n/index.ts';
import { base64ToBytes, isArrayBuffer, sha256Hex } from '../../lib/binary.ts';
import { newId } from '../../lib/ids.ts';
import { mascotChoiceExists, setMascotChoice } from '../mascots/store.ts';
import { setProfileName } from '../profile/name.ts';
import { applyStudySettings } from '../settings/studySettings.ts';
import { backupErrorMessage, MAX_BUNDLE_BYTES } from './backup.ts';

export type ImportMode = 'merge' | 'replace';

export interface ImportOptions {
  /** `merge` (default) adds what is new; `replace` wipes the content tables first. */
  mode?: ImportMode;
  /** In merge mode, replace local items that match a bundle item instead of leaving them alone. */
  overwrite?: boolean;
  /** In merge mode, bring back decks and cards deleted here instead of leaving them out. */
  restoreDeleted?: boolean;
  now?: number;
  /** Provenance hash of the source file; derived from the bundle when omitted. */
  bundleHash?: string;
  /** What to record as the run's source (`csv`, `anki-apkg`, ...); the bundle's own source when omitted. */
  runSource?: string;
}

/** Bundle items left out because they were deleted here (cards include those of a deleted deck). */
export interface NotRestored {
  decks: number;
  cards: number;
}

export interface ImportPreview {
  counts: ImportCounts;
  notRestored: NotRestored;
}

export interface ImportResult {
  runId: string;
  counts: ImportCounts;
  notRestored: NotRestored;
  warnings: string[];
  /** True when a replace also restored the study settings carried by the bundle. */
  settingsRestored: boolean;
}

/** Whether the bundle carries study settings (only a replace, i.e. a restore, applies them). */
export const hasStudySettings = (bundle: ExportBundle): boolean =>
  Object.values(bundle.settings?.study ?? {}).some((v) => v !== undefined);

export type PreparedBundle =
  | { ok: true; bundle: ExportBundle; warnings: string[]; bundleHash: string }
  | { ok: false; errors: string[] };

const emptyEntity = (): EntityCounts => ({ added: 0, updated: 0, skipped: 0 });

export const emptyCounts = (): ImportCounts => ({
  folders: emptyEntity(),
  decks: emptyEntity(),
  cards: emptyEntity(),
  schedule: emptyEntity(),
  reviewLogs: emptyEntity(),
  media: emptyEntity(),
});

/** Validates a parsed JSON value; refuses on schema or referential errors, passes warnings on. */
export function validateBundle(input: unknown, bundleHash?: string): PreparedBundle {
  const parsed = parseBundle(input);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const report = checkBundleIntegrity(parsed.value);
  if (report.errors.length > 0) return { ok: false, errors: report.errors };
  return {
    ok: true,
    bundle: parsed.value,
    warnings: report.warnings,
    bundleHash: bundleHash ?? bundleFingerprint(parsed.value),
  };
}

/** A bundle from a later app version: refused by name rather than as a schema error. */
const isNewerBundle = (json: unknown): boolean => {
  if (typeof json !== 'object' || json === null) return false;
  const { schema, version } = json as { schema?: unknown; version?: unknown };
  return schema === BUNDLE_SCHEMA_ID && typeof version === 'number' && version > BUNDLE_VERSION;
};

export async function readBundleFile(file: Blob): Promise<PreparedBundle> {
  const refuse = (error: unknown): PreparedBundle => ({
    ok: false,
    errors: [backupErrorMessage(error)],
  });
  // Checked before reading, so an oversized file is never loaded into memory.
  if (file.size > MAX_BUNDLE_BYTES) return refuse(new BackupError('size', `${file.size} bytes`));
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, errors: [i18n.t('importExport:errors.unreadable')] };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, errors: [i18n.t('importExport:errors.notJson')] };
  }
  if (isNewerBundle(json)) return refuse(new BackupError('incompatible', 'newer bundle version'));
  let hash: string;
  try {
    hash = await sha256Hex(text);
  } catch (e) {
    return refuse(e);
  }
  return validateBundle(json, hash);
}

function bundleFingerprint(bundle: ExportBundle): string {
  const lean = { ...bundle, media: bundle.media.map((m) => ({ ...m, dataBase64: undefined })) };
  return contentHash(lean);
}

interface Keyed {
  id: string;
  origin?: Origin | undefined;
}

interface Resolution<T extends Keyed> {
  item: T;
  localId: string;
  existing: T | undefined;
  /** The local deletion this unmatched item corresponds to; it keeps the deleted item's id. */
  deleted: DeletionRow | undefined;
  /** A second bundle item pointing at an origin already handled in this run. */
  repeat: boolean;
}

type DeletedLookup = (item: Keyed) => DeletionRow | undefined;

/** Finds the local deletion a bundle item stands for: by Gizmo id, else by id unless the Gizmo ids disagree. */
function deletedLookup(rows: readonly DeletionRow[], kind: DeletionRow['kind']): DeletedLookup {
  const ofKind = rows.filter((d) => d.kind === kind);
  const byGizmo = new Map(ofKind.flatMap((d) => (d.gizmoId ? [[d.gizmoId, d] as const] : [])));
  const byId = new Map(ofKind.map((d) => [d.id, d]));
  return (item) => {
    const gizmoId = item.origin?.gizmoId;
    const match = gizmoId ? byGizmo.get(gizmoId) : undefined;
    if (match) return match;
    const sameId = byId.get(item.id);
    return sameId?.gizmoId && gizmoId && sameId.gizmoId !== gizmoId ? undefined : sameId;
  };
}

/**
 * Matches bundle items to local ones: first by `origin.gizmoId`, then by id. Unmatched items keep
 * their bundle id unless it is taken by a different item, in which case they get a fresh one; an
 * item that was deleted here takes the deleted id back, so its kept review history lines up.
 */
function resolveAll<T extends Keyed>(
  items: readonly T[],
  byId: ReadonlyMap<string, T>,
  byOrigin: ReadonlyMap<string, T>,
  findDeleted: DeletedLookup = () => undefined,
): Resolution<T>[] {
  const assignedByOrigin = new Map<string, string>();
  const usedIds = new Set<string>();
  return items.map((item) => {
    const gizmoId = item.origin?.gizmoId;
    const claimed = gizmoId ? assignedByOrigin.get(gizmoId) : undefined;
    if (claimed)
      return { item, localId: claimed, existing: undefined, deleted: undefined, repeat: true };

    let existing = gizmoId ? byOrigin.get(gizmoId) : undefined;
    if (!existing) {
      const sameId = byId.get(item.id);
      const clash = sameId?.origin && item.origin && sameId.origin.gizmoId !== item.origin.gizmoId;
      if (sameId && !clash) existing = sameId;
    }
    const deleted = existing ? undefined : findDeleted(item);
    let localId = existing?.id ?? deleted?.id ?? item.id;
    if (!existing && (byId.has(localId) || usedIds.has(localId))) localId = newId();
    usedIds.add(localId);
    if (gizmoId) assignedByOrigin.set(gizmoId, localId);
    return { item, localId, existing, deleted, repeat: false };
  });
}

/**
 * Splits resolutions into those to write and counts the rest. `leftOut` decides which new items stay
 * out because they were deleted here; those are counted in `notRestored`, not as unchanged.
 */
function tally<T extends Keyed>(
  resolutions: Resolution<T>[],
  counts: EntityCounts,
  overwrite: boolean,
  leftOut: (r: Resolution<T>) => boolean = () => false,
  onLeftOut: () => void = () => undefined,
): Resolution<T>[] {
  const write: Resolution<T>[] = [];
  for (const r of resolutions) {
    if (r.repeat) counts.skipped++;
    else if (!r.existing && leftOut(r)) onLeftOut();
    else if (!r.existing) {
      counts.added++;
      write.push(r);
    } else if (overwrite) {
      counts.updated++;
      write.push(r);
    } else counts.skipped++;
  }
  return write;
}

function indexByOrigin<T extends Keyed>(rows: readonly T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const row of rows) if (row.origin) out.set(row.origin.gizmoId, row);
  return out;
}

function indexById<T extends Keyed>(rows: readonly (T | undefined)[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const row of rows) if (row) out.set(row.id, row);
  return out;
}

export interface ImportPlan {
  counts: ImportCounts;
  notRestored: NotRestored;
  wipe: boolean;
  folders: FolderRow[];
  decks: DeckRow[];
  cards: CardRow[];
  schedule: ScheduleRow[];
  reviewLogs: ReviewLogRow[];
  media: MediaRow[];
  /** Deletions to record: the bundle's own, minus any that contradict a live local item. */
  deletions: DeletionRow[];
  /** Local deletions of items this run brings back. */
  forgetDeletions: [DeletionRow['kind'], string][];
  /** Media ids that stay when a replace wipes the media table (their bytes are kept). */
  keepMediaIds: string[];
}

/** Reads the database and works out what an import would do, without writing anything. */
export async function planImport(
  db: AppDb,
  bundle: ExportBundle,
  mediaWithData: ReadonlySet<string>,
  opts: ImportOptions = {},
): Promise<ImportPlan> {
  const replace = opts.mode === 'replace';
  const overwrite = !replace && (opts.overwrite ?? false);
  const restore = !replace && (opts.restoreDeleted ?? false);
  const counts = emptyCounts();
  const notRestored: NotRestored = { decks: 0, cards: 0 };

  const [localFolders, localDecks, localDeletions] = replace
    ? [[], [], []]
    : await Promise.all([db.folders.toArray(), db.decks.toArray(), db.deletions.toArray()]);
  const gizmoCardIds = bundle.cards.flatMap((c) => (c.origin ? [c.origin.gizmoId] : []));
  const [cardsById, cardsByOrigin] = replace
    ? [[], []]
    : await Promise.all([
        db.cards.bulkGet(bundle.cards.map((c) => c.id)),
        db.cards.where('origin.gizmoId').anyOf(gizmoCardIds).toArray(),
      ]);

  const folderRes = resolveAll(
    bundle.folders,
    indexById(localFolders),
    indexByOrigin(localFolders),
  );
  const deckRes = resolveAll(
    bundle.decks,
    indexById(localDecks),
    indexByOrigin(localDecks),
    deletedLookup(localDeletions, 'deck'),
  );
  const cardRes = resolveAll(
    bundle.cards,
    indexById(cardsById),
    indexByOrigin(cardsByOrigin),
    deletedLookup(localDeletions, 'card'),
  );

  const folderMap = new Map(folderRes.map((r) => [r.item.id, r.localId]));
  const deckMap = new Map(deckRes.map((r) => [r.item.id, r.localId]));
  const cardMap = new Map(cardRes.map((r) => [r.item.id, r.localId]));
  const deletedDecks = new Set(
    restore ? [] : deckRes.filter((r) => r.deleted && !r.existing).map((r) => r.item.id),
  );

  const folders: FolderRow[] = tally(folderRes, counts.folders, overwrite).map(
    ({ item, localId }) => {
      const { parentId, ...rest } = item;
      const mapped = parentId ? folderMap.get(parentId) : undefined;
      return { ...rest, id: localId, ...(mapped ? { parentId: mapped } : {}) };
    },
  );
  const decks: DeckRow[] = tally(
    deckRes,
    counts.decks,
    overwrite,
    (r) => deletedDecks.has(r.item.id),
    () => notRestored.decks++,
  ).map(({ item, localId }) => {
    const { folderId, ...rest } = item;
    const mapped = folderId ? folderMap.get(folderId) : undefined;
    return { ...rest, id: localId, ...(mapped ? { folderId: mapped } : {}) };
  });

  // Gizmo's order is structure the app never edits, so a merge keeps it current on items it skips.
  if (!overwrite) {
    for (const { item, existing, repeat } of folderRes) {
      if (!repeat && existing && item.origin && existing.position !== item.position)
        folders.push({ ...existing, position: item.position });
    }
    for (const { item, existing, repeat } of deckRes) {
      if (!repeat && existing && item.origin && item.position !== undefined)
        if (existing.position !== item.position)
          decks.push({ ...existing, position: item.position });
    }
  }

  // Cards stay out when they or their deck were deleted here. Their bundle history is kept only when
  // it can attach to a deleted card's id; anything else would point at a card that does not exist.
  const leftOutCard = (r: Resolution<(typeof bundle.cards)[number]>) =>
    !restore && (r.deleted !== undefined || deletedDecks.has(r.item.deckId));
  const writtenCards = tally(
    cardRes,
    counts.cards,
    overwrite,
    leftOutCard,
    () => notRestored.cards++,
  );
  const orphanCards = new Set(
    cardRes.filter((r) => !r.existing && leftOutCard(r) && !r.deleted).map((r) => r.item.id),
  );
  const cards: CardRow[] = writtenCards.map(({ item, localId, existing }) =>
    withContentHash({
      ...item,
      id: localId,
      // An overwrite must not move a card that lives on locally into a deck that was deleted here.
      deckId:
        existing && deletedDecks.has(item.deckId)
          ? existing.deckId
          : (deckMap.get(item.deckId) ?? item.deckId),
    }),
  );

  // Schedules follow their card: only cards this run writes bring their schedule along.
  const replacedCards = new Map(writtenCards.map((r) => [r.item.id, r.existing !== undefined]));
  const schedule: ScheduleRow[] = [];
  for (const s of bundle.schedule) {
    const replaced = replacedCards.get(s.cardId);
    if (replaced === undefined) {
      counts.schedule.skipped++;
      continue;
    }
    counts.schedule[replaced ? 'updated' : 'added']++;
    schedule.push({ ...s, cardId: cardMap.get(s.cardId) ?? s.cardId });
  }

  const reviewLogs = await planReviewLogs(
    db,
    bundle,
    deckMap,
    cardMap,
    orphanCards,
    replace,
    overwrite,
    counts,
  );
  const media = await planMedia(db, bundle, mediaWithData, replace, overwrite, counts);

  const forgetDeletions: [DeletionRow['kind'], string][] = restore
    ? [...deckRes, ...cardRes].flatMap((r) =>
        r.deleted && !r.existing && !r.repeat ? [[r.deleted.kind, r.deleted.id] as const] : [],
      )
    : [];

  return {
    counts,
    notRestored,
    wipe: replace,
    folders,
    decks,
    cards,
    schedule,
    reviewLogs,
    media,
    deletions: await planDeletions(db, bundle, replace, localDeletions),
    forgetDeletions,
    keepMediaIds: replace ? bundle.media.map((m) => m.id) : [],
  };
}

/** A replace takes the bundle's deletions as they are; a merge adds those not known here and not live here. */
async function planDeletions(
  db: AppDb,
  bundle: ExportBundle,
  replace: boolean,
  local: readonly DeletionRow[],
): Promise<DeletionRow[]> {
  if (replace) return bundle.deletions;
  const known = new Set(local.map((d) => `${d.kind}:${d.id}`));
  const fresh = bundle.deletions.filter((d) => !known.has(`${d.kind}:${d.id}`));
  const [liveDecks, liveCards] = await Promise.all([
    db.decks.bulkGet(fresh.filter((d) => d.kind === 'deck').map((d) => d.id)),
    db.cards.bulkGet(fresh.filter((d) => d.kind === 'card').map((d) => d.id)),
  ]);
  const live = new Set([
    ...liveDecks.flatMap((d) => (d ? [`deck:${d.id}`] : [])),
    ...liveCards.flatMap((c) => (c ? [`card:${c.id}`] : [])),
  ]);
  return fresh.filter((d) => !live.has(`${d.kind}:${d.id}`));
}

async function planReviewLogs(
  db: AppDb,
  bundle: ExportBundle,
  deckMap: ReadonlyMap<string, string>,
  cardMap: ReadonlyMap<string, string>,
  orphanCards: ReadonlySet<string>,
  replace: boolean,
  overwrite: boolean,
  counts: ImportCounts,
): Promise<ReviewLogRow[]> {
  const localCardIds = [
    ...new Set(bundle.reviewLogs.map((l) => cardMap.get(l.cardId) ?? l.cardId)),
  ];
  const existingById = new Map<string, ReviewLogRow>();
  const naturalKeys = new Set<string>();
  if (!replace && localCardIds.length > 0) {
    const [byIds, byCards] = await Promise.all([
      db.reviewLogs.bulkGet(bundle.reviewLogs.map((l) => l.id)),
      db.reviewLogs.where('cardId').anyOf(localCardIds).toArray(),
    ]);
    for (const row of byIds) if (row) existingById.set(row.id, row);
    for (const row of byCards) naturalKeys.add(`${row.cardId}|${row.reviewedAt}`);
  }

  const out: ReviewLogRow[] = [];
  for (const log of bundle.reviewLogs) {
    if (orphanCards.has(log.cardId)) {
      counts.reviewLogs.skipped++;
      continue;
    }
    const cardId = cardMap.get(log.cardId) ?? log.cardId;
    const row: ReviewLogRow = { ...log, cardId, deckId: deckMap.get(log.deckId) ?? log.deckId };
    const key = `${cardId}|${log.reviewedAt}`;
    if (existingById.has(log.id)) {
      if (overwrite) {
        counts.reviewLogs.updated++;
        out.push(row);
      } else counts.reviewLogs.skipped++;
    } else if (naturalKeys.has(key)) {
      counts.reviewLogs.skipped++;
    } else {
      naturalKeys.add(key);
      counts.reviewLogs.added++;
      out.push(row);
    }
  }
  return out;
}

async function planMedia(
  db: AppDb,
  bundle: ExportBundle,
  withData: ReadonlySet<string>,
  replace: boolean,
  overwrite: boolean,
  counts: ImportCounts,
): Promise<MediaRow[]> {
  const existing = indexById(await db.media.bulkGet(bundle.media.map((m) => m.id)));
  const out: MediaRow[] = [];
  for (const m of bundle.media) {
    const row: MediaRow = {
      id: m.id,
      mime: m.mime,
      size: m.size,
      ...(m.sourceUrl ? { sourceUrl: m.sourceUrl } : {}),
    };
    const current = existing.get(m.id);
    const hasData = withData.has(m.id);
    if (!current) {
      counts.media.added++;
      out.push(row);
    } else if (hasData && (replace || overwrite || !current.blob)) {
      counts.media.updated++;
      out.push(row);
    } else {
      counts.media.skipped++;
    }
  }
  return out;
}

/** Decodes and verifies embedded image data; mismatching bytes are dropped with a warning. */
async function decodeMedia(
  bundle: ExportBundle,
): Promise<{ blobs: Map<string, ArrayBuffer>; warnings: string[] }> {
  const blobs = new Map<string, ArrayBuffer>();
  const warnings: string[] = [];
  for (const m of bundle.media) {
    if (!m.dataBase64) continue;
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = base64ToBytes(m.dataBase64);
    } catch {
      warnings.push(i18n.t('importExport:warnings.mediaBadBase64', { id: m.id }));
      continue;
    }
    if ((await sha256Hex(bytes)) !== m.id) {
      warnings.push(i18n.t('importExport:warnings.mediaHashMismatch', { id: m.id }));
      continue;
    }
    blobs.set(m.id, bytes.buffer);
  }
  return { blobs, warnings };
}

export async function previewImport(
  db: AppDb,
  bundle: ExportBundle,
  opts: ImportOptions = {},
): Promise<ImportPreview> {
  const withData = new Set(bundle.media.filter((m) => m.dataBase64).map((m) => m.id));
  return db.transaction('r', db.allTables, async () => {
    const { counts, notRestored } = await planImport(db, bundle, withData, opts);
    return { counts, notRestored };
  });
}

/**
 * Imports a validated bundle in a single transaction, so a failure leaves the database untouched.
 * Merging is idempotent: re-importing the same bundle changes nothing.
 */
export async function importBundle(
  db: AppDb,
  bundle: ExportBundle,
  opts: ImportOptions = {},
): Promise<ImportResult> {
  const startedAt = opts.now ?? Date.now();
  const { blobs, warnings } = await decodeMedia(bundle);
  const withData = new Set(blobs.keys());
  const bundleHash = opts.bundleHash ?? bundleFingerprint(bundle);

  return db.transaction('rw', db.allTables, async () => {
    const plan = await planImport(db, bundle, withData, opts);

    if (plan.wipe) {
      await Promise.all(
        [
          db.folders,
          db.decks,
          db.cards,
          db.schedule,
          db.reviewLogs,
          db.deletions,
          db.mascots,
          db.gemLedger,
        ].map((t) => t.clear()),
      );
      await db.media.where('id').noneOf(plan.keepMediaIds).delete();
    }
    await db.deletions.bulkDelete(plan.forgetDeletions);
    await db.deletions.bulkPut(plan.deletions);
    await db.folders.bulkPut(plan.folders);
    await db.decks.bulkPut(plan.decks);
    await db.cards.bulkPut(plan.cards);
    await db.schedule.bulkPut(plan.schedule);
    await db.reviewLogs.bulkPut(plan.reviewLogs);
    await writeMedia(db, plan.media, blobs);
    await writeMascots(db, bundle, warnings);
    await writeGemLedger(db, bundle);
    // A merge leaves local preferences alone, like it leaves local edits; a restore brings them back.
    const settingsRestored = plan.wipe
      ? await applyStudySettings(db, bundle.settings?.study ?? {})
      : false;
    const mascot = bundle.settings?.appearance?.mascot;
    if (plan.wipe && mascot && (await mascotChoiceExists(db, mascot))) {
      await setMascotChoice(db, mascot);
    }
    const name = bundle.settings?.profile?.name;
    if (plan.wipe && name) await setProfileName(db, name);

    const run: ImportRunRow = {
      id: newId(startedAt),
      source: opts.runSource ?? bundle.source,
      startedAt,
      finishedAt: opts.now ?? Date.now(),
      bundleHash,
      mode: opts.mode ?? 'merge',
      overwrite: opts.overwrite ?? false,
      counts: plan.counts,
    };
    await db.importRuns.add(run);
    return {
      runId: run.id,
      counts: plan.counts,
      notRestored: plan.notRestored,
      warnings,
      settingsRestored,
    };
  });
}

/**
 * A restore takes the bundle's ledger as it is (the wipe cleared the local one); a merge adds the
 * entries not known here. Ids are unique per change, so merging the same backup twice never pays twice.
 */
async function writeGemLedger(db: AppDb, bundle: ExportBundle): Promise<void> {
  if (bundle.gemLedger.length === 0) return;
  const existing = await db.gemLedger.bulkGet(bundle.gemLedger.map((g) => g.id));
  await db.gemLedger.bulkAdd(bundle.gemLedger.filter((_, i) => !existing[i]));
}

/** Adds the bundle's uploaded mascots whose image bytes are stored here; existing ones are kept. */
async function writeMascots(db: AppDb, bundle: ExportBundle, warnings: string[]): Promise<void> {
  if (bundle.mascots.length === 0) return;
  const ids = bundle.mascots.map((m) => m.id);
  const [media, existing] = await Promise.all([db.media.bulkGet(ids), db.mascots.bulkGet(ids)]);
  const fresh = bundle.mascots.filter((m, i) => {
    if (existing[i]) return false;
    if (media[i]?.blob) return true;
    warnings.push(i18n.t('importExport:warnings.mascotImageMissing', { name: m.name }));
    return false;
  });
  await db.mascots.bulkPut(fresh);
}

async function writeMedia(
  db: AppDb,
  rows: MediaRow[],
  blobs: ReadonlyMap<string, ArrayBuffer>,
): Promise<void> {
  const existing = indexById(await db.media.bulkGet(rows.map((r) => r.id)));
  await db.media.bulkPut(
    rows.map((row) => {
      const blob = blobs.get(row.id) ?? existing.get(row.id)?.blob;
      return blob ? { ...row, blob, size: isArrayBuffer(blob) ? blob.byteLength : blob.size } : row;
    }),
  );
}
