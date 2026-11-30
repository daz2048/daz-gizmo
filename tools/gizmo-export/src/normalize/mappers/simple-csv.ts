import type { Card, Deck } from '@julia-studyfox/core';
import type { RawResponse } from '../../capture.ts';
import { buildCard, buildDeck, qaDraft } from './build.ts';
import type { GizmoMapper, MapContext, MapResult, UnmappedItem } from './types.ts';

export const CSV_KIND = 'simple-csv';

export interface CsvBody {
  kind: typeof CSV_KIND;
  /** Deck title for rows without a deck cell. */
  defaultDeck: string;
  rows: { deck: string; front: string; back: string; row: number }[];
}

export const isCsvBody = (body: unknown): body is CsvBody =>
  typeof body === 'object' && body !== null && (body as { kind?: unknown }).kind === CSV_KIND;

const csvUnmapped = (row: number, reason: string): UnmappedItem => ({
  endpoint: 'csv',
  path: `row ${row}`,
  reason,
});

/**
 * Manual fallback for data rescued by other means (PDF/copy-paste): every row becomes a
 * `qa` card. Ids derive from deck title + front text (+ occurrence), so a re-run on the
 * same file is idempotent.
 */
export const simpleCsvMapper: GizmoMapper = {
  name: 'simple-csv',

  detect: (responses) => responses.some((r) => isCsvBody(r.body)),

  map(responses: RawResponse[], ctx: MapContext): MapResult {
    const decks = new Map<string, Deck>();
    const cards: Card[] = [];
    const unmapped: UnmappedItem[] = [];
    const occurrences = new Map<string, number>();
    const positions = new Map<string, number>();

    for (const response of responses) {
      if (!isCsvBody(response.body)) continue;
      const { rows, defaultDeck } = response.body;
      for (const row of rows) {
        const title = row.deck || defaultDeck;
        const deckGizmoId = `csv:deck:${title}`;
        const front = row.front.trim();
        const back = row.back.trim();
        if (!front && !back) {
          unmapped.push(csvUnmapped(row.row, 'empty row (no front, no back)'));
          continue;
        }
        if (!front) {
          unmapped.push(
            csvUnmapped(row.row, 'front is empty; the back text was used as the question'),
          );
        }
        if (!decks.has(deckGizmoId)) {
          decks.set(deckGizmoId, buildDeck(ctx, { gizmoId: deckGizmoId, title }));
        }

        const question = front || back;
        const identity = `csv:card:${title}:${question}`;
        const occurrence = occurrences.get(identity) ?? 0;
        occurrences.set(identity, occurrence + 1);
        const position = positions.get(deckGizmoId) ?? 0;
        positions.set(deckGizmoId, position + 1);

        cards.push(
          buildCard(ctx, {
            gizmoId: `${identity}#${occurrence}`,
            deckGizmoId,
            position,
            draft: qaDraft(question, front && back ? back : undefined),
          }),
        );
      }
    }
    return { bundle: { decks: [...decks.values()], cards }, unmapped };
  },
};
