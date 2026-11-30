import {
  checkBundleIntegrity,
  emptyBundle,
  parseBundle,
  type Card,
  type ExportBundle,
} from '@julia-studyfox/core';
import type { RawResponse } from '../capture.ts';
import type { HostConfig } from '../guard.ts';
import { mediaKey } from '../media/collect.ts';
import type { MediaIndex } from '../media/download.ts';
import { deckCounts, referencedMediaIds, typeHistogram, type DeckCount } from './bundleStats.ts';
import { rewriteCardMedia } from './mediaRewrite.ts';
import { MAPPERS, type GizmoMapper, type UnmappedItem } from './mappers/index.ts';

export interface NormalizeReport {
  /** `raw:<run-id>` or `csv:<file name>`. */
  source: string;
  mapper: string;
  scrapedAt: number;
  counts: { folders: number; decks: number; cards: number; media: number };
  perDeck: DeckCount[];
  typeHistogram: Record<string, number>;
  unmapped: UnmappedItem[];
  /** Image URLs (signature params removed) with no downloaded file. */
  missingMedia: string[];
  integrity: { errors: string[]; warnings: string[] };
}

export interface NormalizeInput {
  source: string;
  responses: RawResponse[];
  scrapedAt: number;
  mediaIndex: MediaIndex;
  config: HostConfig;
  /** Force a mapper by name instead of auto-detecting. */
  mapperName?: string;
}

export class NoMapperError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NoMapperError';
  }
}

export class BundleValidationError extends Error {
  constructor(readonly errors: string[]) {
    super(`Bundle failed validation:\n  ${errors.slice(0, 20).join('\n  ')}`);
    this.name = 'BundleValidationError';
  }
}

function describeObserved(responses: RawResponse[]): string[] {
  const counts = new Map<string, number>();
  for (const r of responses) {
    const key = `${r.method} ${r.pattern}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].sort().map(([key, n]) => `${key} (${n})`);
}

export function selectMapper(
  responses: RawResponse[],
  mapperName: string | undefined,
  mappers: GizmoMapper[] = MAPPERS,
): GizmoMapper {
  if (mapperName) {
    const named = mappers.find((m) => m.name === mapperName);
    if (!named) {
      throw new NoMapperError(
        `Unknown mapper "${mapperName}". Available: ${mappers.map((m) => m.name).join(', ')}`,
      );
    }
    return named;
  }
  const detected = mappers.find((m) => m.detect(responses));
  if (detected) return detected;
  const observed = describeObserved(responses);
  throw new NoMapperError(
    [
      'No mapper recognised this run: the real Gizmo mapper (gizmo-v1) is not implemented yet.',
      'Observed endpoint patterns:',
      ...(observed.length ? observed.map((o) => `  ${o}`) : ['  (no responses)']),
      'Implement tools/gizmo-export/src/normalize/mappers/gizmo-v1.ts from docs/recon/network-shapes.md,',
      'or rescue the cards another way and use: normalize --csv <file>',
    ].join('\n'),
  );
}

function mergeById<T>(items: T[], idOf: (item: T) => string): T[] {
  const byId = new Map<string, T>();
  for (const item of items) byId.set(idOf(item), item);
  return [...byId.values()];
}

/** Pure: raw responses in, validated bundle + report out. */
export function normalizeResponses(
  input: NormalizeInput,
  mappers: GizmoMapper[] = MAPPERS,
): { bundle: ExportBundle; report: NormalizeReport } {
  const mapper = selectMapper(input.responses, input.mapperName, mappers);
  const result = mapper.map(input.responses, {
    scrapedAt: input.scrapedAt,
    resolveMedia: (url) => input.mediaIndex[mediaKey(url)],
  });

  const missing = new Set<string>();
  const rewriteDeps = {
    resolve: (url: string) => input.mediaIndex[mediaKey(url)],
    config: input.config,
    missing,
  };
  const cards: Card[] = mergeById(result.bundle.cards ?? [], (c) => c.id).map((card) =>
    rewriteCardMedia(card, rewriteDeps),
  );

  const referenced = referencedMediaIds(cards);
  const entriesBySha = new Map(
    Object.entries(input.mediaIndex).map(([key, entry]) => [entry.sha256, { key, entry }]),
  );
  const listedMedia = (result.bundle.media ?? []).filter((m) => referenced.has(m.id));
  const media = mergeById(
    [
      ...listedMedia,
      ...[...referenced].flatMap((id) => {
        const found = entriesBySha.get(id);
        return found
          ? [{ id, mime: found.entry.mime, size: found.entry.size, sourceUrl: found.key }]
          : [];
      }),
    ],
    (m) => m.id,
  );

  const candidate = {
    ...emptyBundle('gizmo', input.scrapedAt),
    folders: mergeById(result.bundle.folders ?? [], (f) => f.id),
    decks: mergeById(result.bundle.decks ?? [], (d) => d.id),
    cards,
    media,
    schedule: mergeById(result.bundle.schedule ?? [], (s) => s.cardId),
    reviewLogs: mergeById(result.bundle.reviewLogs ?? [], (r) => r.id),
  };
  const parsed = parseBundle(candidate);
  if (!parsed.ok) throw new BundleValidationError(parsed.errors);
  const bundle = parsed.value;
  const integrity = checkBundleIntegrity(bundle);

  const report: NormalizeReport = {
    source: input.source,
    mapper: mapper.name,
    scrapedAt: input.scrapedAt,
    counts: {
      folders: bundle.folders.length,
      decks: bundle.decks.length,
      cards: bundle.cards.length,
      media: bundle.media.length,
    },
    perDeck: deckCounts(bundle),
    typeHistogram: typeHistogram(bundle.cards),
    unmapped: result.unmapped,
    missingMedia: [...missing].sort(),
    integrity,
  };
  return { bundle, report };
}
