import type { Card, Deck, Folder } from '@julia-studyfox/core';
import { deterministicId } from '../ids.ts';
import type { MapContext } from './types.ts';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A card's type and content; everything else is filled in by `buildCard`. */
export type CardDraft = DistributiveOmit<
  Card,
  'id' | 'deckId' | 'position' | 'starred' | 'createdAt' | 'updatedAt' | 'origin'
>;

interface Stamped {
  gizmoId: string;
  createdAt?: number;
  updatedAt?: number;
}

const origin = (ctx: Pick<MapContext, 'scrapedAt'>, gizmoId: string) => ({
  source: 'gizmo' as const,
  gizmoId,
  scrapedAt: ctx.scrapedAt,
});

export function buildFolder(
  ctx: MapContext,
  input: Stamped & { name: string; position: number; parentGizmoId?: string },
): Folder {
  return {
    id: deterministicId('folder', input.gizmoId),
    ...(input.parentGizmoId ? { parentId: deterministicId('folder', input.parentGizmoId) } : {}),
    name: input.name,
    position: input.position,
    createdAt: input.createdAt ?? ctx.scrapedAt,
    updatedAt: input.updatedAt ?? input.createdAt ?? ctx.scrapedAt,
    origin: origin(ctx, input.gizmoId),
  };
}

export function buildDeck(
  ctx: Pick<MapContext, 'scrapedAt'>,
  input: Stamped & { title: string; description?: string; folderGizmoId?: string },
): Deck {
  return {
    id: deterministicId('deck', input.gizmoId),
    ...(input.folderGizmoId ? { folderId: deterministicId('folder', input.folderGizmoId) } : {}),
    title: input.title,
    ...(input.description ? { description: input.description } : {}),
    createdAt: input.createdAt ?? ctx.scrapedAt,
    updatedAt: input.updatedAt ?? input.createdAt ?? ctx.scrapedAt,
    origin: origin(ctx, input.gizmoId),
  };
}

export function buildCard(
  ctx: MapContext,
  input: Stamped & {
    deckGizmoId: string;
    position: number;
    draft: CardDraft;
    starred?: boolean;
  },
): Card {
  return {
    ...input.draft,
    id: deterministicId('card', input.gizmoId),
    deckId: deterministicId('deck', input.deckGizmoId),
    position: input.position,
    starred: input.starred ?? false,
    createdAt: input.createdAt ?? ctx.scrapedAt,
    updatedAt: input.updatedAt ?? input.createdAt ?? ctx.scrapedAt,
    origin: origin(ctx, input.gizmoId),
  };
}

/** A plain `qa` card; also the last resort for items whose type is unmappable but whose text is recoverable. */
export function qaDraft(question: string, answer?: string): CardDraft {
  return {
    type: 'qa',
    content: { question: { md: question }, ...(answer ? { answer: { md: answer } } : {}) },
  };
}
