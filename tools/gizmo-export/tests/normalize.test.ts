import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deterministicId } from '../src/normalize/ids.ts';
import { readCsvCards } from '../src/normalize/csv.ts';
import { MAPPERS } from '../src/normalize/mappers/index.ts';
import { snapshotRecordsFromResponses } from '../src/normalize/mappers/gizmo-v1.ts';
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
  it('recognises the observed Gizmo v1 deck and card payloads', () => {
    const mapper = MAPPERS.find((m) => m.name === 'gizmo-v1');
    expect(mapper?.detect([])).toBe(false);
    expect(
      mapper?.detect([
        {
          seq: 1,
          url: 'https://proxy.gizmo.ai/api/get_deck',
          pattern: 'proxy.gizmo.ai/api/get_deck',
          method: 'POST',
          status: 200,
          capturedAt: SCRAPED_AT,
          body: {
            deck_id: 1,
            name: 'Synthetic deck',
            child_decks: [],
            direct_num_cards: 1,
            total_num_cards: 1,
          },
        },
      ]),
    ).toBe(true);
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

  it('maps nested Gizmo details, cloze prompts and direct-card pages', () => {
    const response = (seq: number, body: unknown) => ({
      seq,
      url: `https://proxy.gizmo.ai/api/get_deck?page=${seq}`,
      pattern: 'proxy.gizmo.ai/api/get_deck',
      method: 'POST',
      status: 200,
      capturedAt: SCRAPED_AT + seq,
      body,
    });
    const { bundle, report } = normalizeResponses({
      source: 'raw:test',
      scrapedAt: SCRAPED_AT,
      mediaIndex: {},
      config,
      responses: [
        response(1, {
          deck_id: 10,
          name: 'Root',
          parent_deck_id: null,
          parent_deck_id_path: [],
          parent_deck_path: [],
          direct_num_cards: 0,
          total_num_cards: 1,
          created_on: '2026-01-01T00:00:00Z',
          child_decks: [
            {
              deck_id: 11,
              name: 'Leaf',
              parent_deck_id: 10,
              parent_deck_id_path: [10],
              parent_deck_path: ['Root'],
              direct_num_cards: 1,
              total_num_cards: 1,
              child_decks: [],
            },
          ],
        }),
        response(2, {
          deck_id: 11,
          name: 'Leaf',
          parent_deck_id: 10,
          parent_deck_id_path: [10],
          parent_deck_path: ['Root'],
          direct_num_cards: 1,
          total_num_cards: 1,
          child_decks: [],
        }),
        response(3, {
          deck_id: 11,
          offset: 0,
          total_cards: 1,
          cards: [
            {
              card_id: 99,
              deck_id: 11,
              card_source: 'ADD_CARD',
              statement: 'Question\nAnswer',
              created_on: '2026-01-01T00:00:00Z',
              updated_at: '2026-01-02T00:00:00Z',
              starred: true,
              question_source: {
                question: {
                  question_format: 'CLOZE',
                  prompt: {
                    front: 'Question',
                    back: 'like [answer](#segment-a)',
                  },
                  segments: {
                    a: [{ type: 'correct', state: 'ACTIVE', value: 'answer' }],
                  },
                },
              },
            },
          ],
        }),
      ],
    });

    expect(bundle.folders.map((folder) => folder.name)).toEqual(['Root']);
    expect(bundle.decks.map((deck) => deck.title)).toEqual(['Leaf']);
    expect(bundle.cards).toHaveLength(1);
    expect(bundle.cards[0]).toMatchObject({
      type: 'qa',
      starred: true,
      content: {
        question: { md: 'Question' },
        answer: { md: 'like ==answer==' },
      },
    });
    expect(report.unmapped).toEqual([]);
    expect(report.integrity.errors).toEqual([]);
  });

  it("keeps Gizmo's subdeck order, its empty subdecks and a folder's own cards", () => {
    const response = (seq: number, body: unknown) => ({
      seq,
      url: `https://proxy.gizmo.ai/api/get_deck?page=${seq}`,
      pattern: 'proxy.gizmo.ai/api/get_deck',
      method: 'POST',
      status: 200,
      capturedAt: SCRAPED_AT + seq,
      body,
    });
    const child = (id: number, name: string, parent: number, path: number[], extra = {}) => ({
      deck_id: id,
      name,
      parent_deck_id: parent,
      parent_deck_id_path: path,
      parent_deck_path: path.map(String),
      child_decks: [],
      ...extra,
    });
    const card = (id: number, deck: number) => ({
      card_id: id,
      deck_id: deck,
      statement: `Q${id}\nA${id}`,
      created_on: '2026-01-01T00:00:00Z',
    });
    const { bundle } = normalizeResponses({
      source: 'raw:test',
      scrapedAt: SCRAPED_AT,
      mediaIndex: {},
      config,
      responses: [
        // Mid's own detail arrives first, so Gizmo's order cannot come from what was seen first.
        response(1, child(13, 'Mid', 10, [10], { child_decks: [child(14, 'Deep', 13, [10, 13])] })),
        response(2, {
          deck_id: 10,
          name: 'Root',
          parent_deck_id: null,
          parent_deck_id_path: [],
          parent_deck_path: [],
          child_decks: [
            child(11, 'Zeta', 10, [10]),
            child(12, 'Alpha (empty)', 10, [10]),
            child(13, 'Mid', 10, [10]),
          ],
        }),
        response(3, { deck_id: 10, offset: 0, cards: [card(1, 10)] }),
        response(4, { deck_id: 11, offset: 0, cards: [card(2, 11)] }),
        response(5, { deck_id: 14, offset: 0, cards: [card(3, 14)] }),
      ],
    });

    const position = (title: string) => bundle.decks.find((d) => d.title === title)?.position;
    expect(bundle.folders.map((f) => [f.name, f.position])).toEqual([
      ['Root', 0],
      ['Mid', 2],
    ]);
    expect(position('Zeta')).toBe(0);
    expect(position('Alpha (empty)')).toBe(1);
    expect(position('Deep')).toBe(0);
    // Root's own card lives in a deck named after the folder; it is the folder's card list, not a subdeck.
    expect(bundle.decks.find((d) => d.title === 'Root')).not.toHaveProperty('position');
    expect(
      bundle.cards.filter(
        (c) => c.deckId === bundle.decks.find((d) => d.title === 'Alpha (empty)')?.id,
      ),
    ).toEqual([]);
  });

  it('archives a passively loaded deck lesson as source material', () => {
    const records = snapshotRecordsFromResponses([
      {
        seq: 1,
        url: 'https://app.gizmo.ai/chat/deck-lesson/abc',
        pattern: 'proxy.gizmo.ai/ai-tutor/lesson-nodes',
        method: 'GET',
        status: 200,
        capturedAt: SCRAPED_AT,
        body: {
          root_deck_id: 10,
          nodes: [{ node_id: 'one', node_owner: 'private-id', json: { blocks: [] } }],
        },
      },
    ]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      kind: 'material',
      rootGizmoId: '10',
      parentGizmoId: '10',
    });
    expect(JSON.stringify(records[0]?.value)).not.toContain('node_owner');
  });
});
