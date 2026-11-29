import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deterministicId } from '../src/normalize/ids.ts';
import { readCsvCards } from '../src/normalize/csv.ts';
import { MAPPERS } from '../src/normalize/mappers/index.ts';
import { rewriteMarkdownMedia } from '../src/normalize/mediaRewrite.ts';
import {
  NoMapperError,
  normalizeResponses,
  selectMapper,
  type NormalizeInput,
} from '../src/normalize/pipeline.ts';
import { csvAsResponses, loadRawRun } from '../src/normalize/raw.ts';
import { mediaKey } from '../src/media/collect.ts';
import type { MediaIndex } from '../src/media/download.ts';
import { fixturePath } from './helpers.ts';

const SCRAPED_AT = Date.UTC(2026, 0, 1, 12);
const config = { apiHosts: [], mediaHosts: [] };
const SHA = createHash('sha256').update('diagram').digest('hex');
const mediaIndex: MediaIndex = {
  [mediaKey('https://cdn.example.test/img/diagram.png')]: {
    sha256: SHA,
    mime: 'image/png',
    size: 9,
  },
};

function csvInput(index: MediaIndex = {}): NormalizeInput {
  const rows = readCsvCards(readFileSync(fixturePath('sample-cards.csv'), 'utf8'));
  return {
    source: 'csv:sample-cards.csv',
    responses: csvAsResponses(rows, 'sample-cards', SCRAPED_AT),
    scrapedAt: SCRAPED_AT,
    mediaIndex: index,
    config,
  };
}

describe('deterministicId', () => {
  it('is stable, ULID-shaped and distinct per kind and gizmo id', () => {
    const id = deterministicId('deck', 'g-1');
    expect(id).toBe(deterministicId('deck', 'g-1'));
    expect(id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(deterministicId('card', 'g-1')).not.toBe(id);
    expect(deterministicId('deck', 'g-2')).not.toBe(id);
  });
});

describe('csv -> bundle', () => {
  it('builds decks and qa cards, reporting empty/odd rows instead of dropping them', () => {
    const { bundle, report } = normalizeResponses(csvInput());
    expect(report.mapper).toBe('simple-csv');
    expect(bundle.source).toBe('gizmo');
    expect(bundle.exportedAt).toBe(SCRAPED_AT);
    expect(bundle.decks.map((d) => d.title)).toEqual(['Biology', 'History']);
    expect(report.perDeck.map((d) => [d.title, d.cards])).toEqual([
      ['Biology', 3],
      ['History', 5],
    ]);
    expect(report.counts.cards).toBe(8);
    expect(report.typeHistogram).toEqual({ qa: 8 });
    expect(report.unmapped.map((u) => u.reason)).toEqual([
      'empty row (no front, no back)',
      'front is empty; the back text was used as the question',
    ]);
    expect(
      bundle.cards.every((c) => c.origin?.source === 'gizmo' && c.origin.scrapedAt === SCRAPED_AT),
    ).toBe(true);
    const multiline = bundle.cards.find(
      (c) => c.type === 'qa' && c.content.answer?.md.includes('Ribosome'),
    );
    expect(multiline).toBeDefined();
    expect(report.integrity.errors).toEqual([]);
  });

  it('keeps duplicate fronts as distinct cards with distinct ids and positions', () => {
    const { bundle } = normalizeResponses(csvInput());
    const history = bundle.cards.filter(
      (c) => c.type === 'qa' && c.content.question.md === 'Duplicate front',
    );
    expect(history).toHaveLength(2);
    expect(new Set(history.map((c) => c.id)).size).toBe(2);
    expect(history[1]!.position).toBe(history[0]!.position + 1);
  });

  it('is idempotent: a re-run gives a byte-identical bundle and report', () => {
    const first = normalizeResponses(csvInput());
    const second = normalizeResponses(csvInput());
    expect(JSON.stringify(second.bundle)).toBe(JSON.stringify(first.bundle));
    expect(JSON.stringify(second.report)).toBe(JSON.stringify(first.report));
    expect(new Set(first.bundle.cards.map((c) => c.id)).size).toBe(first.bundle.cards.length);
  });

  it('puts rows without a deck cell into a deck named after the file', () => {
    const rows = readCsvCards('front,back\nQ1,A1\nQ2,');
    const { bundle } = normalizeResponses({
      ...csvInput(),
      responses: csvAsResponses(rows, 'rescued-cards', SCRAPED_AT),
    });
    expect(bundle.decks.map((d) => d.title)).toEqual(['rescued-cards']);
    const answers = bundle.cards.map((c) => (c.type === 'qa' ? c.content.answer?.md : undefined));
    expect(answers).toEqual(['A1', undefined]);
  });

  it('rewrites downloaded image URLs to media refs and lists the rest as missing', () => {
    const withMedia = normalizeResponses(csvInput(mediaIndex));
    const card = withMedia.bundle.cards.find(
      (c) => c.type === 'qa' && c.content.question.md === 'Image card',
    );
    expect(card?.type === 'qa' && card.content.answer?.md).toBe(`![diagram](media:${SHA})`);
    expect(withMedia.bundle.media).toEqual([
      {
        id: SHA,
        mime: 'image/png',
        size: 9,
        sourceUrl: 'https://cdn.example.test/img/diagram.png',
      },
    ]);
    expect(withMedia.report.missingMedia).toEqual([]);

    const without = normalizeResponses(csvInput());
    expect(without.report.missingMedia).toEqual(['https://cdn.example.test/img/diagram.png']);
    expect(without.bundle.media).toEqual([]);
  });
});

describe('rewriteMarkdownMedia', () => {
  const deps = () => ({
    resolve: (url: string) => mediaIndex[mediaKey(url)],
    config,
    missing: new Set<string>(),
  });

  it('handles markdown images, bare URLs with trailing punctuation, and leaves links alone', () => {
    const d = deps();
    const md = [
      '![alt](https://cdn.example.test/img/diagram.png)',
      'see https://cdn.example.test/img/diagram.png.',
      '[link](https://cdn.example.test/img/diagram.png)',
      '![gone](https://cdn.example.test/img/other.png)',
    ].join('\n');
    const out = rewriteMarkdownMedia(md, d);
    expect(out).toBe(
      [
        `![alt](media:${SHA})`,
        `see ![](media:${SHA}).`,
        '[link](https://cdn.example.test/img/diagram.png)',
        '![gone](https://cdn.example.test/img/other.png)',
      ].join('\n'),
    );
    expect([...d.missing]).toEqual(['https://cdn.example.test/img/other.png']);
  });
});

describe('mapper selection', () => {
  it('ships the gizmo-v1 stub, which never detects anything', () => {
    const stub = MAPPERS.find((m) => m.name === 'gizmo-v1');
    expect(stub?.detect([])).toBe(false);
    expect(() => stub?.map([], { scrapedAt: 0, resolveMedia: () => undefined })).toThrow(
      /not implemented/,
    );
  });

  it('throws a helpful error listing observed endpoint patterns when nothing detects the run', async () => {
    const run = await loadRawRun(fixturePath('raw-run'), '20260101-120000');
    expect(run.responses).toHaveLength(1);
    expect(run.startedAt).toBe(Date.UTC(2026, 0, 1, 12));
    let error: unknown;
    try {
      selectMapper(run.responses, undefined);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(NoMapperError);
    const message = (error as Error).message;
    expect(message).toContain('GET api.example.test/v1/decks?cursor&limit (1)');
    expect(message).toContain('gizmo-v1');
    expect(message).toContain('--csv');
  });

  it('rejects an unknown --mapper name', () => {
    expect(() => selectMapper([], 'nope')).toThrow(/Unknown mapper "nope"/);
  });
});
