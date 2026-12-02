import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { SqlJsStatic } from 'sql.js';
import { parseBundle, parseTextCards } from '@julia-studyfox/core';
import { apkgToBundle } from '../src/features/importExport/anki/apkgBundle.ts';
import { loadSqlJs } from '../src/features/importExport/anki/sqlite.ts';
import {
  buildExportFile,
  summariseExport,
  type ExportScope,
} from '../src/features/importExport/exportFile.ts';
import { importBundle } from '../src/features/importExport/importBundle.ts';
import { markdownToAnkiHtml } from '../src/lib/ankiHtml.ts';
import { freshDb, makeBundle } from './helpers.ts';

let SQL: SqlJsStatic;
beforeAll(async () => {
  const wasm = readFileSync(
    join(import.meta.dirname, '../../../node_modules/sql.js/dist/sql-wasm.wasm'),
  );
  SQL = await loadSqlJs(new Uint8Array(wasm));
});

async function seeded() {
  const db = freshDb();
  const bundle = await makeBundle();
  await importBundle(db, bundle);
  return { db, bundle };
}

const all: ExportScope = { kind: 'all' };

describe('markdownToAnkiHtml', () => {
  const SHA = 'e'.repeat(64);

  it('writes highlights, MathJax delimiters and stored images, and drops remote images and scripts', () => {
    const html = markdownToAnkiHtml(
      `The ==key== **word** $x^2$ ![pic](media:${SHA}) ![gone](media:${'f'.repeat(64)}) ![r](https://evil.test/a.png) <script>alert(1)</script>`,
      (id) => (id === SHA ? `${SHA}.png` : undefined),
    );
    expect(html).toBe(
      `The <mark class="hl">key</mark> <strong>word</strong> \\(x^2\\) <img src="${SHA}.png" alt="pic">`,
    );
    expect(html).not.toMatch(/script|evil/);
  });
});

describe('export for Anki and spreadsheets', () => {
  it('writes a content-only Studyfox deck file that previews through the normal bundle path', async () => {
    const { db } = await seeded();
    const file = await buildExportFile(db, {
      format: 'studyfox',
      scope: { kind: 'deck', id: 'd1' },
      now: 5_000_000,
    });
    expect(file.name).toMatch(/^julia-studyfox-deck-\d{8}-\d{4}\.json$/);
    expect(file.imagesWritten).toBe(1);

    const parsed = parseTextBundle(JSON.parse(await file.blob.text()));
    expect(parsed.decks.map((deck) => deck.id)).toEqual(['d1']);
    expect(parsed.folders.map((folder) => folder.id)).toEqual(['f1', 'f2']);
    expect(parsed.cards.map((card) => card.id)).toEqual(['c1', 'c2', 'c3']);
    expect(parsed.media).toHaveLength(1);
    expect(parsed.schedule).toEqual([]);
    expect(parsed.reviewLogs).toEqual([]);
    expect(parsed.gemLedger).toEqual([]);
    expect(parsed.settings).toBeUndefined();
  });

  it('summarises what would leave, including cards that degrade to Basic notes', async () => {
    const { db, bundle } = await seeded();
    const summary = await summariseExport(db, all);
    expect(summary.plan.notes).toHaveLength(bundle.cards.length);
    expect(Object.keys(summary.plan.degraded).sort()).toEqual(
      ['image_question', 'match_pairs', 'multi_select', 'order_items', 'true_false'].sort(),
    );
    expect(summary.imagesAvailable).toBe(summary.images);
    expect((await summariseExport(db, { kind: 'deck', id: 'd2' })).plan.notes.length).toBeLessThan(
      bundle.cards.length,
    );
  });

  it('round-trips an .apkg: notes, cloze, deck tree and images come back', async () => {
    const { db, bundle } = await seeded();
    const file = await buildExportFile(db, { format: 'apkg', scope: all, now: 5_000_000 });
    expect(file.name).toMatch(/^julia-studyfox-cards-\d{8}-\d{4}\.apkg$/);
    expect(file.imagesWritten).toBeGreaterThan(0);

    const result = await apkgToBundle(new Uint8Array(await file.blob.arrayBuffer()), SQL);
    if (!result.prepared?.ok) throw new Error('expected a valid bundle');
    const back = result.prepared.bundle;
    expect(back.cards).toHaveLength(bundle.cards.length);
    expect(result.notes.skippedNoteTypes).toEqual({});

    const original = bundle.cards.find((c) => c.id === 'c1');
    const restored = back.cards.find(
      (c) => c.type === 'qa' && c.content.question.md === 'Powerhouse of the cell?',
    );
    expect(restored).toMatchObject({
      type: 'qa',
      content: { answer: { md: 'The ==mitochondria== makes ==ATP==' } },
    });
    expect(original?.type).toBe('qa');
    expect(back.cards.some((c) => c.type === 'fill_blanks')).toBe(true);
    expect(back.folders.map((f) => f.name).sort()).toEqual(['Biology', 'Science']);
    expect(back.media.length).toBeGreaterThan(0);

    // Exporting then importing the same package again creates nothing new.
    const again = await apkgToBundle(new Uint8Array(await file.blob.arrayBuffer()), SQL);
    if (!again.prepared?.ok) throw new Error('expected a valid bundle');
    expect(again.prepared.bundle.cards.map((c) => c.id)).toEqual(back.cards.map((c) => c.id));
  });

  it('writes Anki text and CSV that this app reads back', async () => {
    const { db, bundle } = await seeded();
    for (const format of ['anki-text', 'csv'] as const) {
      const file = await buildExportFile(db, { format, scope: all });
      const text = await file.blob.text();
      const { drafts } = parseTextCards(text, { defaultDeck: 'x' });
      expect(drafts, format).toHaveLength(bundle.cards.length);
      expect(
        drafts.some((d) => d.kind === 'fill_blanks'),
        format,
      ).toBe(true);
      expect(
        drafts.some((d) => d.deckPath.join('::') === 'Science::Biology::Cells'),
        format,
      ).toBe(true);
      expect(text).not.toMatch(/media:[a-f0-9]{64}/);
    }
  });
});

function parseTextBundle(input: unknown) {
  const parsed = parseBundle(input);
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  return parsed.value;
}
