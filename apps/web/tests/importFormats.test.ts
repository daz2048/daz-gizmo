import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import type { SqlJsStatic } from 'sql.js';
import { createDeck } from '../src/db/index.ts';
import { apkgToBundle } from '../src/features/importExport/anki/apkgBundle.ts';
import { ApkgError } from '../src/features/importExport/anki/readApkg.ts';
import { loadSqlJs } from '../src/features/importExport/anki/sqlite.ts';
import { importBundle, previewImport } from '../src/features/importExport/importBundle.ts';
import { sniffImportFile } from '../src/features/importExport/sniffImportFile.ts';
import { base64ToBytes, readBlob, sha256Hex } from '../src/lib/binary.ts';
import { buildLegacyApkg, MODEL, type FixtureNote } from './ankiFixture.ts';
import { freshDb, PNG_B64 } from './helpers.ts';

let SQL: SqlJsStatic;
beforeAll(async () => {
  const wasm = readFileSync(
    join(import.meta.dirname, '../../../node_modules/sql.js/dist/sql-wasm.wasm'),
  );
  SQL = await loadSqlJs(new Uint8Array(wasm));
});

const png = () => base64ToBytes(PNG_B64);
const notes: FixtureNote[] = [
  {
    guid: 'g-basic',
    model: MODEL.basic,
    fields: ['What is <b>2+2</b>?<br><img src="four.png">', 'Four'],
    tags: ' marked leech ',
    deck: 'Languages::French',
  },
  { guid: 'g-rev', model: MODEL.reversed, fields: ['chat', 'cat'], deck: 'Languages::French' },
  {
    guid: 'g-cloze',
    model: MODEL.cloze,
    fields: ['{{c1::Paris}} is in {{c2::France::country}}', ''],
    deck: 'Science',
  },
  { guid: 'g-custom', model: MODEL.custom, fields: ['犬', 'いぬ', 'dog'] },
];

describe('Anki package import', () => {
  it('maps notes, decks and images, and reports what it skipped', async () => {
    const data = buildLegacyApkg(SQL, notes, { 'four.png': png() });
    const result = await apkgToBundle(data, SQL, 1000);
    if (!result.prepared?.ok) throw new Error('expected a valid bundle');
    const { bundle } = result.prepared;

    expect(bundle.folders.map((f) => f.name)).toEqual(['Languages']);
    expect(bundle.decks.map((d) => d.title).sort()).toEqual(['French', 'Science']);
    expect(bundle.cards).toHaveLength(3);
    expect(bundle.cards[0]).toMatchObject({ type: 'qa', starred: true });
    expect(bundle.cards[2]).toMatchObject({
      type: 'fill_blanks',
      content: { text: { md: '==Paris== is in ==France==' } },
    });

    const id = await sha256Hex(png());
    expect(JSON.stringify(bundle.cards[0])).toContain(`![](media:${id})`);
    expect(bundle.media).toEqual([
      { id, mime: 'image/png', size: png().length, dataBase64: PNG_B64 },
    ]);
    expect(bundle.schedule).toEqual([]);

    expect(result.notes.skippedNoteTypes).toEqual({ Vocabulary: 1 });
    expect(result.notes.reversedOneWay).toBe(1);
    expect(result.notes.hintsDropped).toBe(1);
  });

  it('imports into the database with images stored, and importing again changes nothing', async () => {
    const db = freshDb();
    const data = buildLegacyApkg(SQL, notes, { 'four.png': png() });
    const first = await apkgToBundle(data, SQL);
    if (!first.prepared?.ok) throw new Error('expected a valid bundle');
    const run = await importBundle(db, first.prepared.bundle, { runSource: 'anki-apkg' });
    expect(run.counts.cards.added).toBe(3);
    expect(run.counts.media.added).toBe(1);
    const stored = (await db.media.toArray())[0]?.blob;
    expect(stored && (await readBlob(stored)).byteLength).toBe(png().length);
    expect((await db.importRuns.toArray())[0]?.source).toBe('anki-apkg');
    expect(await db.schedule.count()).toBe(0);

    const second = await apkgToBundle(data, SQL);
    if (!second.prepared?.ok) throw new Error('expected a valid bundle');
    const preview = await previewImport(db, second.prepared.bundle);
    expect(preview.counts.cards).toEqual({ added: 0, updated: 0, skipped: 3 });
    expect(preview.counts.decks.added).toBe(0);
  });

  it('leaves a local deck of the same name alone and puts the cards in their own deck', async () => {
    const db = freshDb();
    const local = await createDeck(db, { title: 'Science' });
    const data = buildLegacyApkg(SQL, notes, { 'four.png': png() });
    const result = await apkgToBundle(data, SQL);
    if (!result.prepared?.ok) throw new Error('expected a valid bundle');
    await importBundle(db, result.prepared.bundle);
    expect((await db.decks.toArray()).filter((d) => d.title === 'Science')).toHaveLength(2);
    expect(await db.cards.where('deckId').equals(local.id).count()).toBe(0);
  });

  it('prefers collection.anki21 over the stub collection.anki2', async () => {
    const real = buildLegacyApkg(SQL, notes, {}, 'collection.anki21');
    const stub = buildLegacyApkg(SQL, [notes[1] as FixtureNote], {}, 'collection.anki2');
    const { unzipSync } = await import('fflate');
    const merged = zipSync({
      'collection.anki21': unzipSync(real)['collection.anki21'] as Uint8Array,
      'collection.anki2': unzipSync(stub)['collection.anki2'] as Uint8Array,
      media: new TextEncoder().encode('{}'),
    });
    const result = await apkgToBundle(merged, SQL);
    expect(result.noteCount).toBe(4);
  });

  it('refuses the modern format, non-packages and packages with no readable notes', async () => {
    const modern = zipSync({
      'collection.anki21b': new Uint8Array([1, 2, 3]),
      meta: new Uint8Array([8, 3]),
    });
    await expect(apkgToBundle(modern, SQL)).rejects.toMatchObject({ code: 'modern' });
    await expect(apkgToBundle(new Uint8Array([1, 2, 3, 4]), SQL)).rejects.toBeInstanceOf(ApkgError);
    await expect(apkgToBundle(zipSync({ readme: new Uint8Array([1]) }), SQL)).rejects.toMatchObject(
      {
        code: 'noCollection',
      },
    );
    const onlyCustom = buildLegacyApkg(SQL, [notes[3] as FixtureNote]);
    expect((await apkgToBundle(onlyCustom, SQL)).prepared).toBeNull();
  });
});

describe('sniffImportFile', () => {
  const file = (bytes: BlobPart | Uint8Array, name: string) => new File([bytes as BlobPart], name);

  it('tells bundles, text, packages and unsupported files apart by content', async () => {
    expect((await sniffImportFile(file('{"schema":"x"}', 'a.txt'))).kind).toBe('bundle');
    expect((await sniffImportFile(file('a\tb\n', 'cards.txt'))).kind).toBe('text');
    expect((await sniffImportFile(file('a,b\n', 'cards.csv'))).kind).toBe('text');
    expect((await sniffImportFile(file(buildLegacyApkg(SQL, notes), 'renamed.bin'))).kind).toBe(
      'apkg',
    );
    expect(await sniffImportFile(file(zipSync({ a: new Uint8Array([1]) }), 'all.colpkg'))).toEqual({
      kind: 'unsupported',
      reason: 'colpkg',
    });
    expect((await sniffImportFile(file(new Uint8Array([0, 1, 2, 0]), 'x.dat'))).reason).toBe(
      'binary',
    );
  });
});
