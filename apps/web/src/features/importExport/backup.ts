import {
  checkBundleIntegrity,
  emptyBundle,
  parseBundle,
  type ExportBundle,
} from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';
import { bytesToBase64, readBlob } from '../../lib/binary.ts';
import { saveTextFile } from '../../lib/fileAccess.ts';
import { i18n } from '../../i18n/index.ts';
import { fileStamp } from '../../lib/format.ts';
import { loadSavedStudySettings } from '../settings/studySettings.ts';

export interface BackupOptions {
  /**
   * Embed card image bytes as base64. Off by default: backups stay small and text-only. Uploaded
   * mascots are always embedded, since nothing else could bring them back.
   */
  includeMedia?: boolean;
  now?: number;
}

export const backupFileName = (now: number) => `julia-studyfox-backup-${fileStamp(now)}.json`;

/** Reads every content table (and the saved settings) in one transaction so the backup is a consistent snapshot. */
export async function buildBackupBundle(
  db: AppDb,
  opts: BackupOptions = {},
): Promise<ExportBundle> {
  const now = opts.now ?? Date.now();
  const [
    folders,
    decks,
    cards,
    schedule,
    reviewLogs,
    media,
    deletions,
    study,
    mascots,
    mascot,
    gemLedger,
  ] = await db.transaction('r', [...db.contentTables, db.settings], () =>
    Promise.all([
      db.folders.toArray(),
      db.decks.toArray(),
      db.cards.toArray(),
      db.schedule.toArray(),
      db.reviewLogs.toArray(),
      db.media.toArray(),
      db.deletions.toArray(),
      loadSavedStudySettings(db),
      db.mascots.toArray(),
      getSetting<unknown>(db, SETTING_KEYS.mascot, undefined),
      db.gemLedger.toArray(),
    ]),
  );

  const cardIds = new Set(cards.map((c) => c.id));
  const liveIds = { card: cardIds, deck: new Set(decks.map((d) => d.id)) };
  // A deletion contradicted by a live item (which no normal path creates) would fail the integrity check.
  const kept = deletions.filter((d) => !liveIds[d.kind].has(d.id));
  const historyIds = new Set([
    ...cardIds,
    ...kept.filter((d) => d.kind === 'card').map((d) => d.id),
  ]);
  const bundle = emptyBundle('app-backup', now);
  bundle.folders = folders;
  bundle.decks = decks;
  bundle.cards = cards.map(({ contentHash: _hash, ...card }) => card);
  // Rows pointing at a missing card would make the file fail its own integrity check; review history
  // of a deleted card is kept, since its deletion record travels with it.
  bundle.schedule = schedule.filter((s) => cardIds.has(s.cardId));
  bundle.reviewLogs = reviewLogs.filter((l) => historyIds.has(l.cardId));
  bundle.deletions = kept;
  bundle.gemLedger = gemLedger;
  const settings = {
    ...(Object.keys(study).length > 0 ? { study } : {}),
    ...(typeof mascot === 'string' ? { appearance: { mascot } } : {}),
  };
  if (Object.keys(settings).length > 0) bundle.settings = settings;
  const stored = new Set(media.filter((m) => m.blob).map((m) => m.id));
  bundle.mascots = mascots.filter((m) => stored.has(m.id));
  const mascotIds = new Set(bundle.mascots.map((m) => m.id));
  bundle.media = await Promise.all(
    media.map(async (m) => ({
      id: m.id,
      mime: m.mime,
      size: m.size,
      ...(m.sourceUrl ? { sourceUrl: m.sourceUrl } : {}),
      ...((opts.includeMedia || mascotIds.has(m.id)) && m.blob
        ? { dataBase64: bytesToBase64(new Uint8Array(await readBlob(m.blob))) }
        : {}),
    })),
  );
  return bundle;
}

/** One record per line inside each array: valid JSON that stays compact and diffs well in git. */
export function serializeBundle(bundle: ExportBundle): string {
  const lines = Object.entries(bundle).map(([key, value]) =>
    Array.isArray(value)
      ? value.length === 0
        ? `${JSON.stringify(key)}:[]`
        : `${JSON.stringify(key)}:[\n${value.map((v) => JSON.stringify(v)).join(',\n')}\n]`
      : `${JSON.stringify(key)}:${JSON.stringify(value)}`,
  );
  return `{\n${lines.join(',\n')}\n}\n`;
}

export interface BackupResult {
  status: 'saved' | 'downloaded' | 'cancelled';
  fileName: string;
  counts: Record<'folders' | 'decks' | 'cards' | 'schedule' | 'reviewLogs' | 'media', number>;
}

/** Builds, self-validates and writes a backup; records `lastBackupAt` only once it was written. */
export async function createBackup(db: AppDb, opts: BackupOptions = {}): Promise<BackupResult> {
  const now = opts.now ?? Date.now();
  const bundle = await buildBackupBundle(db, { ...opts, now });
  const text = serializeBundle(bundle);

  const check = parseBundle(JSON.parse(text));
  if (!check.ok)
    throw new Error(
      i18n.t('importExport:backup.failedValidation', { detail: String(check.errors[0]) }),
    );
  const integrity = checkBundleIntegrity(check.value);
  if (integrity.errors.length > 0) {
    throw new Error(
      i18n.t('importExport:backup.failedIntegrity', { detail: String(integrity.errors[0]) }),
    );
  }

  const fileName = backupFileName(now);
  const status = await saveTextFile(fileName, text);
  if (status !== 'cancelled') await setSetting(db, SETTING_KEYS.lastBackupAt, now);
  return {
    status,
    fileName,
    counts: {
      folders: bundle.folders.length,
      decks: bundle.decks.length,
      cards: bundle.cards.length,
      schedule: bundle.schedule.length,
      reviewLogs: bundle.reviewLogs.length,
      media: bundle.media.length,
    },
  };
}

export const BACKUP_STALE_DAYS = 7;

export type BackupStatus = 'never' | 'stale' | 'fresh';

export function backupStatus(lastBackupAt: number | null, now: number): BackupStatus {
  if (lastBackupAt === null) return 'never';
  return now - lastBackupAt > BACKUP_STALE_DAYS * 86_400_000 ? 'stale' : 'fresh';
}
