import type {
  Card,
  Deck,
  Deletion,
  Folder,
  GemLedgerEntry,
  Mascot,
  ReviewLog,
  Schedule,
} from '@julia-studyfox/core';

export type FolderRow = Folder;
export type DeckRow = Deck;
/** A core `Card` plus the hash used to detect content changes cheaply. */
export type CardRow = Card & { contentHash: string };
export type ScheduleRow = Schedule;
export type ReviewLogRow = ReviewLog;
export type DeletionRow = Deletion;
export type MascotRow = Mascot;
export type GemLedgerRow = GemLedgerEntry;

/**
 * `blob` is absent when a bundle listed the image but its bytes have not been loaded yet.
 * New rows store ArrayBuffer because WebKit cannot reliably clone Blob values into IndexedDB;
 * Blob is retained in the type so existing databases remain readable.
 */
export interface MediaRow {
  id: string;
  mime: string;
  size: number;
  blob?: Blob | ArrayBuffer;
  sourceUrl?: string;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export interface EntityCounts {
  added: number;
  updated: number;
  skipped: number;
}

export type ImportCounts = Record<
  'folders' | 'decks' | 'cards' | 'schedule' | 'reviewLogs' | 'media',
  EntityCounts
>;

export interface ImportRunRow {
  id: string;
  source: string;
  startedAt: number;
  finishedAt: number;
  bundleHash: string;
  mode: 'merge' | 'replace';
  overwrite: boolean;
  counts: ImportCounts;
}
