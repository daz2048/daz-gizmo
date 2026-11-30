import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  checkBundleIntegrity,
  extractMediaIds,
  cardMarkdown,
  parseBundle,
  type Card,
  type ExportBundle,
} from '@julia-studyfox/core';
import { CliError } from '../errors.ts';
import { readSnapshotManifest } from '../imports/snapshot.ts';
import { applyDeckStructure, deckTreeFromBodies } from '../normalize/mappers/gizmo-v1.ts';

export interface CatalogBundle {
  rootGizmoId: string;
  bundle: ExportBundle;
}

export interface CatalogEntryData {
  gizmoId: string;
  title: string;
  cardCount: number;
  snapshotId: string;
  scrapedAt: number;
  mediaCount: number;
  bundle: string;
}

export interface CatalogManifest {
  schema: 'daz-gizmo/public-deck-catalog';
  version: 1;
  snapshotId: string;
  generatedAt: number;
  decks: CatalogEntryData[];
}

export function parseCatalogManifest(input: unknown): CatalogManifest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new CliError('Public deck catalog must be an object.');
  }
  const value = input as Record<string, unknown>;
  if (
    value['schema'] !== 'daz-gizmo/public-deck-catalog' ||
    value['version'] !== 1 ||
    typeof value['snapshotId'] !== 'string' ||
    !Number.isInteger(value['generatedAt']) ||
    !Array.isArray(value['decks'])
  ) {
    throw new CliError('Public deck catalog has an unsupported shape or version.');
  }
  const decks = value['decks'].map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new CliError(`Public deck catalog entry ${index} must be an object.`);
    }
    const deck = item as Record<string, unknown>;
    for (const field of ['gizmoId', 'title', 'snapshotId', 'bundle']) {
      if (typeof deck[field] !== 'string' || !deck[field]) {
        throw new CliError(`Public deck catalog entry ${index} needs ${field}.`);
      }
    }
    for (const field of ['cardCount', 'scrapedAt', 'mediaCount']) {
      if (!Number.isInteger(deck[field]) || (deck[field] as number) < 0) {
        throw new CliError(`Public deck catalog entry ${index} needs numeric ${field}.`);
      }
    }
    const bundle = deck['bundle'] as string;
    if (bundle.startsWith('/') || bundle.split('/').includes('..')) {
      throw new CliError(`Public deck catalog entry ${index} has an unsafe bundle path.`);
    }
    return {
      gizmoId: deck['gizmoId'] as string,
      title: deck['title'] as string,
      cardCount: deck['cardCount'] as number,
      snapshotId: deck['snapshotId'] as string,
      scrapedAt: deck['scrapedAt'] as number,
      mediaCount: deck['mediaCount'] as number,
      bundle,
    };
  });
  return {
    schema: 'daz-gizmo/public-deck-catalog',
    version: 1,
    snapshotId: value['snapshotId'],
    generatedAt: value['generatedAt'] as number,
    decks,
  };
}

function directChildren(
  bundle: ExportBundle,
  rootGizmoId: string,
): { folderIds: Set<string>; rootTitle: string } {
  const rootFolder = bundle.folders.find((folder) => folder.origin?.gizmoId === rootGizmoId);
  const rootDeck = bundle.decks.find((deck) => deck.origin?.gizmoId === rootGizmoId);
  if (!rootFolder && !rootDeck)
    throw new CliError(`Root Gizmo deck ${rootGizmoId} is not in bundle.`);
  const folderIds = new Set<string>();
  if (rootFolder) {
    folderIds.add(rootFolder.id);
    let changed = true;
    while (changed) {
      changed = false;
      for (const folder of bundle.folders) {
        if (folder.parentId && folderIds.has(folder.parentId) && !folderIds.has(folder.id)) {
          folderIds.add(folder.id);
          changed = true;
        }
      }
    }
  }
  return { folderIds, rootTitle: rootFolder?.name ?? rootDeck?.title ?? rootGizmoId };
}

function selectCards(cards: Card[], deckIds: ReadonlySet<string>): Card[] {
  return cards.filter((card) => deckIds.has(card.deckId));
}

export function splitBundleByRoot(bundle: ExportBundle, rootGizmoId: string): CatalogBundle {
  const { folderIds } = directChildren(bundle, rootGizmoId);
  const decks = bundle.decks.filter(
    (deck) =>
      deck.origin?.gizmoId === rootGizmoId ||
      (deck.folderId !== undefined && folderIds.has(deck.folderId)),
  );
  const deckIds = new Set(decks.map((deck) => deck.id));
  const cards = selectCards(bundle.cards, deckIds);
  const cardIds = new Set(cards.map((card) => card.id));
  const mediaIds = new Set(cards.flatMap((card) => cardMarkdown(card).flatMap(extractMediaIds)));
  for (const card of cards) if (card.type === 'image_question') mediaIds.add(card.content.mediaId);

  const split: ExportBundle = {
    ...bundle,
    folders: bundle.folders.filter((folder) => folderIds.has(folder.id)),
    decks,
    cards,
    media: bundle.media.filter((media) => mediaIds.has(media.id)),
    schedule: bundle.schedule.filter((schedule) => cardIds.has(schedule.cardId)),
    reviewLogs: bundle.reviewLogs.filter((log) => cardIds.has(log.cardId)),
    deletions: [],
    settings: undefined,
  };
  const parsed = parseBundle(split);
  if (!parsed.ok) throw new CliError(`Catalog bundle ${rootGizmoId}: ${parsed.errors.join('; ')}`);
  const integrity = checkBundleIntegrity(parsed.value);
  if (integrity.errors.length > 0) {
    throw new CliError(`Catalog bundle ${rootGizmoId}: ${integrity.errors.join('; ')}`);
  }
  return {
    rootGizmoId,
    bundle: { ...parsed.value, decks: parsed.value.decks, folders: parsed.value.folders },
  };
}

export async function embedMedia(bundle: ExportBundle, mediaDir: string): Promise<ExportBundle> {
  const files = await readdir(mediaDir);
  const byId = new Map(
    files.flatMap((name) => {
      const dot = name.indexOf('.');
      return dot > 0 ? [[name.slice(0, dot), name] as const] : [];
    }),
  );
  return {
    ...bundle,
    media: await Promise.all(
      bundle.media.map(async (media) => {
        const name = byId.get(media.id);
        if (!name) throw new CliError(`Missing downloaded media ${media.id} for catalog bundle.`);
        const bytes = await readFile(join(mediaDir, name));
        const hash = createHash('sha256').update(bytes).digest('hex');
        if (hash !== media.id)
          throw new CliError(`Downloaded media ${name} failed its hash check.`);
        return {
          id: media.id,
          mime: media.mime,
          size: bytes.byteLength,
          dataBase64: bytes.toString('base64'),
        };
      }),
    ),
  };
}

export function rootTitle(bundle: ExportBundle, rootGizmoId: string): string {
  return directChildren(bundle, rootGizmoId).rootTitle;
}

/**
 * Orders folders and decks as Gizmo lists them, from the snapshot's deck objects, and adds the empty
 * subdecks Gizmo shows. Cards keep the order they already have in the bundle.
 */
export async function applySnapshotStructure(
  bundle: ExportBundle,
  importsDir: string,
  snapshotId: string,
  rootOrder: readonly string[],
): Promise<ExportBundle> {
  const manifest = await readSnapshotManifest(importsDir, snapshotId);
  const bodies = await Promise.all(
    manifest.resources
      .filter((resource) => resource.kind === 'deck')
      .map(
        async (resource) =>
          JSON.parse(await readFile(join(importsDir, resource.objectPath), 'utf8')) as unknown,
      ),
  );
  const { folders, decks } = applyDeckStructure(
    bundle,
    deckTreeFromBodies(bodies),
    { scrapedAt: manifest.scrapedAt },
    rootOrder,
  );
  return { ...bundle, folders, decks };
}
