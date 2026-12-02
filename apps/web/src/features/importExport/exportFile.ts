import {
  cardMarkdown,
  emptyBundle,
  extractMediaIds,
  notesToAnkiText,
  notesToCsv,
  planAnkiExport,
  stripMediaRefs,
  type ExportPlan,
} from '@julia-studyfox/core';
import type { AppDb } from '../../db/dexie.ts';
import { bytesToBase64, readBlob } from '../../lib/binary.ts';
import { fileStamp } from '../../lib/format.ts';
import { markdownToAnkiHtml } from '../../lib/ankiHtml.ts';
import { serializeBundle } from './backup.ts';
import type { PackageMedia } from './anki/writeApkg.ts';

export type ExportFormat = 'studyfox' | 'apkg' | 'anki-text' | 'csv';

export type ExportScope =
  { kind: 'all' } | { kind: 'deck'; id: string } | { kind: 'folder'; id: string };

export interface ExportSummary {
  plan: ExportPlan;
  decks: number;
  /** Distinct images the exported cards show. */
  images: number;
  /** Of those, how many have their bytes stored here (the rest cannot be written). */
  imagesAvailable: number;
}

export interface ExportFile extends ExportSummary {
  blob: Blob;
  name: string;
  /** Images actually written into the file. */
  imagesWritten: number;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

const FILE_EXTENSION: Record<ExportFormat, string> = {
  studyfox: 'json',
  apkg: 'apkg',
  'anki-text': 'txt',
  csv: 'csv',
};

/** Decks inside a scope: one deck, a folder with everything below it, or all of them. */
export async function deckIdsInScope(
  db: AppDb,
  scope: ExportScope,
): Promise<Set<string> | undefined> {
  if (scope.kind === 'all') return undefined;
  if (scope.kind === 'deck') return new Set([scope.id]);
  const [folders, decks] = await Promise.all([db.folders.toArray(), db.decks.toArray()]);
  const inside = new Set([scope.id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && inside.has(f.parentId) && !inside.has(f.id)) {
        inside.add(f.id);
        grew = true;
      }
    }
  }
  return new Set(decks.filter((d) => d.folderId && inside.has(d.folderId)).map((d) => d.id));
}

async function load(db: AppDb, scope: ExportScope) {
  const [folders, decks, cards, media, deckIds] = await Promise.all([
    db.folders.toArray(),
    db.decks.toArray(),
    db.cards.toArray(),
    db.media.toArray(),
    deckIdsInScope(db, scope),
  ]);
  const plan = planAnkiExport({ folders, decks, cards }, deckIds ? { deckIds } : {});
  const referenced = new Set(
    plan.notes.flatMap((n) => [...extractMediaIds(n.front), ...extractMediaIds(n.back)]),
  );
  const stored = new Map(media.filter((m) => m.blob && referenced.has(m.id)).map((m) => [m.id, m]));
  const deckCount = new Set(plan.notes.map((n) => n.deckPath.join('::'))).size;
  return {
    plan,
    referenced,
    stored,
    summary: {
      plan,
      decks: deckCount,
      images: referenced.size,
      imagesAvailable: stored.size,
    } satisfies ExportSummary,
  };
}

/** What an export would contain, without building the file. */
export async function summariseExport(db: AppDb, scope: ExportScope): Promise<ExportSummary> {
  return (await load(db, scope)).summary;
}

/** A shareable, content-only bundle. It contains no schedules, history, preferences or gem ledger. */
export async function buildShareBundle(db: AppDb, scope: ExportScope, now = Date.now()) {
  const [folders, decks, cards, media, deckIds] = await Promise.all([
    db.folders.toArray(),
    db.decks.toArray(),
    db.cards.toArray(),
    db.media.toArray(),
    deckIdsInScope(db, scope),
  ]);
  const selectedDecks = decks.filter(
    (deck) => !deck.archivedAt && (!deckIds || deckIds.has(deck.id)),
  );
  const selectedIds = new Set(selectedDecks.map((deck) => deck.id));
  const selectedCards = cards.filter((card) => selectedIds.has(card.deckId));
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const folderIds = new Set<string>();
  for (const deck of selectedDecks) {
    let folderId = deck.folderId;
    while (folderId && !folderIds.has(folderId)) {
      folderIds.add(folderId);
      folderId = folderById.get(folderId)?.parentId;
    }
  }
  const referencedMedia = new Set(
    selectedCards.flatMap((card) => [
      ...cardMarkdown(card).flatMap(extractMediaIds),
      ...(card.type === 'image_question' ? [card.content.mediaId] : []),
    ]),
  );
  const bundle = emptyBundle('app-backup', now);
  bundle.folders = folders.filter((folder) => folderIds.has(folder.id));
  bundle.decks = selectedDecks;
  bundle.cards = selectedCards;
  bundle.media = await Promise.all(
    media
      .filter((item) => referencedMedia.has(item.id))
      .map(async (item) => ({
        id: item.id,
        mime: item.mime,
        size: item.size,
        ...(item.blob
          ? { dataBase64: bytesToBase64(new Uint8Array(await readBlob(item.blob))) }
          : {}),
      })),
  );
  return bundle;
}

/** Builds the file for a format. Content only: schedules and review history are never written. */
export async function buildExportFile(
  db: AppDb,
  options: { format: ExportFormat; scope: ExportScope; now?: number },
): Promise<ExportFile> {
  const now = options.now ?? Date.now();
  const { plan, stored, summary } = await load(db, options.scope);
  const name =
    options.format === 'studyfox'
      ? `julia-studyfox-deck-${fileStamp(now)}.json`
      : `julia-studyfox-cards-${fileStamp(now)}.${FILE_EXTENSION[options.format]}`;

  if (options.format === 'studyfox') {
    const bundle = await buildShareBundle(db, options.scope, now);
    return {
      ...summary,
      blob: new Blob([serializeBundle(bundle)], { type: 'application/json' }),
      name,
      imagesWritten: bundle.media.filter((item) => item.dataBase64 !== undefined).length,
    };
  }
  if (options.format === 'csv') {
    const blob = new Blob([notesToCsv(plan.notes, stripMediaRefs)], { type: 'text/csv' });
    return { ...summary, blob, name, imagesWritten: 0 };
  }
  if (options.format === 'anki-text') {
    const text = notesToAnkiText(plan.notes, (md) => markdownToAnkiHtml(md, () => undefined));
    return { ...summary, blob: new Blob([text], { type: 'text/plain' }), name, imagesWritten: 0 };
  }

  const files: PackageMedia[] = [];
  for (const m of stored.values()) {
    const ext = EXTENSIONS[m.mime];
    if (m.blob && ext)
      files.push({ name: `${m.id}.${ext}`, bytes: new Uint8Array(await readBlob(m.blob)) });
  }
  const names = new Map(files.map((f) => [f.name.split('.')[0] as string, f.name]));
  // Loaded on demand: the zip and SQLite code is only needed when a package is built.
  const [{ buildApkg }, { loadSqlJs }] = await Promise.all([
    import('./anki/writeApkg.ts'),
    import('./anki/sqlite.ts'),
  ]);
  const SQL = await loadSqlJs();
  const bytes = await buildApkg(SQL, plan.notes, {
    html: (md) => markdownToAnkiHtml(md, (id) => names.get(id)),
    media: files,
    now,
  });
  return {
    ...summary,
    blob: new Blob([bytes as BlobPart], { type: 'application/octet-stream' }),
    name,
    imagesWritten: files.length,
  };
}
