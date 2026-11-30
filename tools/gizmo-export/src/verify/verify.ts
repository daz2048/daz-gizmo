import { checkBundleIntegrity, parseBundle } from '@julia-studyfox/core';
import {
  deckCounts,
  referencedMediaIds,
  typeHistogram,
  type DeckCount,
} from '../normalize/bundleStats.ts';
import type { NormalizeReport } from '../normalize/pipeline.ts';

export interface VerifyOptions {
  /** `{ "Deck title": cardCount }` as shown in the Gizmo UI. */
  expected?: Record<string, number>;
  minCards?: number;
  /** Treat warnings as failures. */
  strict?: boolean;
  report?: Pick<NormalizeReport, 'unmapped' | 'missingMedia'>;
  /** sha256 ids of media files present on disk; omit to skip the on-disk check. */
  mediaOnDisk?: Set<string>;
}

export interface VerifyResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  totalCards: number;
  perDeck: DeckCount[];
  typeHistogram: Record<string, number>;
  media: { referenced: number; listed: number; missingFromBundle: number; missingOnDisk?: number };
  unmapped?: number;
}

const emptyResult = (errors: string[]): VerifyResult => ({
  ok: false,
  errors,
  warnings: [],
  totalCards: 0,
  perDeck: [],
  typeHistogram: {},
  media: { referenced: 0, listed: 0, missingFromBundle: 0 },
});

export function parseExpected(json: unknown): Record<string, number> {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('--expected must be a JSON object like {"Deck title": 42}');
  }
  const expected: Record<string, number> = {};
  for (const [title, count] of Object.entries(json)) {
    if (!Number.isInteger(count) || (count as number) < 0) {
      throw new Error(`--expected: "${title}" must map to a non-negative integer`);
    }
    expected[title] = count as number;
  }
  return expected;
}

function compareExpected(
  expected: Record<string, number>,
  perDeck: DeckCount[],
  errors: string[],
  warnings: string[],
): void {
  const actual = new Map<string, number>();
  for (const deck of perDeck) {
    const title = deck.title.trim();
    actual.set(title, (actual.get(title) ?? 0) + deck.cards);
  }
  for (const [title, count] of Object.entries(expected)) {
    const got = actual.get(title.trim());
    if (got === undefined) errors.push(`expected deck "${title}" is not in the bundle`);
    else if (got !== count)
      errors.push(`deck "${title}": expected ${count} cards, bundle has ${got}`);
  }
  const wanted = new Set(Object.keys(expected).map((t) => t.trim()));
  for (const title of actual.keys()) {
    if (!wanted.has(title)) warnings.push(`deck "${title}" is in the bundle but not in --expected`);
  }
}

export function verifyBundle(input: unknown, options: VerifyOptions = {}): VerifyResult {
  const parsed = parseBundle(input);
  if (!parsed.ok) return emptyResult(parsed.errors.slice(0, 20).map((e) => `schema: ${e}`));
  const bundle = parsed.value;

  const integrity = checkBundleIntegrity(bundle);
  const errors = [...integrity.errors];
  const warnings = [...integrity.warnings];
  const totalCards = bundle.cards.length;
  const perDeck = deckCounts(bundle);

  if (totalCards === 0) errors.push('bundle contains no cards');
  if (options.minCards !== undefined && totalCards < options.minCards) {
    errors.push(`bundle has ${totalCards} cards, expected at least ${options.minCards}`);
  }
  if (options.expected) compareExpected(options.expected, perDeck, errors, warnings);

  const referenced = referencedMediaIds(bundle.cards);
  const listed = new Set(bundle.media.map((m) => m.id));
  const missingFromBundle = [...referenced].filter((id) => !listed.has(id)).length;
  const missingOnDisk = options.mediaOnDisk
    ? [...listed].filter((id) => !options.mediaOnDisk?.has(id)).length
    : undefined;
  if (missingOnDisk)
    warnings.push(`${missingOnDisk} media file(s) are listed but missing from data/media`);

  const unmapped = options.report?.unmapped.length;
  if (unmapped) warnings.push(`${unmapped} unmapped item(s) in the report; review them`);
  const missingUrls = options.report?.missingMedia.length;
  if (missingUrls) warnings.push(`${missingUrls} image URL(s) were not downloaded (see report)`);

  return {
    ok: errors.length === 0 && !(options.strict && warnings.length > 0),
    errors,
    warnings,
    totalCards,
    perDeck,
    typeHistogram: typeHistogram(bundle.cards),
    media: {
      referenced: referenced.size,
      listed: listed.size,
      missingFromBundle,
      ...(missingOnDisk === undefined ? {} : { missingOnDisk }),
    },
    ...(unmapped === undefined ? {} : { unmapped }),
  };
}

export function formatVerifyResult(result: VerifyResult): string[] {
  const lines = ['Decks:'];
  for (const deck of result.perDeck)
    lines.push(`  ${String(deck.cards).padStart(5)}  ${deck.title}`);
  lines.push(`Total cards: ${result.totalCards}`);
  lines.push(
    `Types: ${
      Object.entries(result.typeHistogram)
        .map(([type, n]) => `${type}=${n}`)
        .join(', ') || '-'
    }`,
  );
  const m = result.media;
  lines.push(
    `Media: ${m.referenced} referenced, ${m.listed} listed, ${m.missingFromBundle} missing from bundle` +
      (m.missingOnDisk === undefined ? '' : `, ${m.missingOnDisk} missing on disk`),
  );
  lines.push(`Unmapped items: ${result.unmapped ?? 'n/a (no report found)'}`);
  for (const w of result.warnings.slice(0, 50)) lines.push(`warning: ${w}`);
  if (result.warnings.length > 50) lines.push(`... ${result.warnings.length - 50} more warnings`);
  for (const e of result.errors) lines.push(`ERROR: ${e}`);
  lines.push(result.ok ? 'VERIFY OK' : 'VERIFY FAILED');
  return lines;
}
