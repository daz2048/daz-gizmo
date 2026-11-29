import { readFileSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RawStore,
  captureFromResponse,
  responseFileName,
  slugFor,
  type RawResponse,
} from '../src/capture.ts';
import { loadRawRun } from '../src/normalize/raw.ts';
import { ReconAggregator } from '../src/recon/aggregate.ts';
import { renderReconMarkdown } from '../src/recon/markdown.ts';
import { scanForLeaks } from '../src/redact.ts';
import { fixturePath, tmpDir } from './helpers.ts';

const config = { apiHosts: ['api.example.test'], mediaHosts: ['cdn.example.test'] };
const fixtureText = (name: string) => readFileSync(fixturePath(name), 'utf8');

const capture = (url: string, file: string, seq = 1) => {
  const result = captureFromResponse(
    {
      url,
      method: 'get',
      status: 200,
      contentType: 'application/json; charset=utf-8',
      bodyText: fixtureText(file),
      capturedAt: 1,
    },
    seq,
  );
  if (!result) throw new Error('expected a capture');
  return result;
};

describe('captureFromResponse', () => {
  it('redacts the URL and body and derives the endpoint pattern', () => {
    const c = capture(
      'https://api.example.test/v1/decks?limit=20&token=SECRET',
      'deck-list-response.json',
    );
    expect(c).toMatchObject({
      seq: 1,
      method: 'GET',
      status: 200,
      contentType: 'application/json',
      pattern: 'api.example.test/v1/decks?limit&token',
      url: 'https://api.example.test/v1/decks?limit=20&token=[REDACTED]',
    });
    const text = JSON.stringify(c);
    expect(text).not.toContain('SECRET');
    expect(text).not.toContain('synthetic-access-token-value');
    expect(text).not.toContain('test.user@example.test');
    expect(text).toContain('Synthetic Biology'); // content stays in the gitignored raw capture
  });

  it('ignores non-JSON content types and unparseable bodies', () => {
    const base = { url: 'https://api.example.test/x', method: 'GET', status: 200, capturedAt: 1 };
    expect(
      captureFromResponse({ ...base, contentType: 'image/png', bodyText: '{}' }, 1),
    ).toBeUndefined();
    expect(
      captureFromResponse({ ...base, contentType: undefined, bodyText: '{}' }, 1),
    ).toBeUndefined();
    expect(
      captureFromResponse({ ...base, contentType: 'application/json', bodyText: '<html>' }, 1),
    ).toBeUndefined();
  });
});

describe('file naming', () => {
  it('builds a short slug and a sequenced file name', () => {
    expect(slugFor('api.example.test/v1/decks/:id/cards?cursor&limit')).toBe(
      'api-example-test-v1-decks-id-cards-cursor-limit',
    );
    expect(slugFor('???')).toBe('response');
    expect(responseFileName({ seq: 7, pattern: 'h.test/a' })).toBe('00007-h-test-a.json');
    expect(slugFor('x'.repeat(200)).length).toBeLessThanOrEqual(60);
  });
});

describe('RawStore', () => {
  it('writes responses and a manifest, and resumes the sequence', async () => {
    const dir = join(await tmpDir(), '20260101-120000');
    const store = await RawStore.open(dir, '20260101-120000', 'assisted', 100);
    const c1 = {
      ...capture('https://api.example.test/v1/decks', 'deck-list-response.json'),
      seq: store.allocateSeq(),
    };
    const c2 = {
      ...capture('https://api.example.test/v1/decks/1/cards', 'deck-cards-response.json'),
      seq: store.allocateSeq(),
    };
    await store.write(c1);
    await store.write(c2);
    await store.finish('stopped for test', 200);

    expect((await readdir(join(dir, 'responses'))).sort()).toEqual([
      '00001-api-example-test-v1-decks.json',
      '00002-api-example-test-v1-decks-id-cards.json',
    ]);
    const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(manifest).toMatchObject({
      runId: '20260101-120000',
      startedAt: 100,
      finishedAt: 200,
      responseCount: 2,
      stoppedBy: 'stopped for test',
    });

    const resumed = await RawStore.open(dir, '20260101-120000', 'auto');
    expect(resumed.count).toBe(2);
    expect(resumed.allocateSeq()).toBe(3);

    const run = await loadRawRun(dir, '20260101-120000');
    expect(run.responses.map((r) => r.seq)).toEqual([1, 2]);
    expect(run.startedAt).toBe(100);
  });
});

describe('recon aggregation', () => {
  const aggregate = () => {
    const agg = new ReconAggregator(config);
    agg.add(
      capture('https://api.example.test/v1/decks?limit=20&cursor=abc', 'deck-list-response.json'),
    );
    agg.add(
      capture(
        'https://api.example.test/v1/decks/11111111-2222-3333-4444-555555555555/cards',
        'deck-cards-response.json',
        2,
      ),
    );
    agg.addObserved({
      method: 'GET',
      host: 'api.example.test',
      pattern: 'api.example.test/v1/decks',
      resourceType: 'fetch',
    });
    agg.addObserved({
      method: 'POST',
      host: 'o123.ingest.sentry.io',
      pattern: 'o123.ingest.sentry.io/api/:id/envelope',
      resourceType: 'fetch',
    });
    agg.addObserved({
      method: 'GET',
      host: 'api2.example.test',
      pattern: 'api2.example.test/x',
      resourceType: 'xhr',
    });
    return agg;
  };

  it('finds pagination hints, deck/card-like arrays and image fields without recording values', () => {
    const endpoints = aggregate().endpoints();
    const decks = endpoints.find((e) => e.pattern.endsWith('?cursor&limit'));
    const cards = endpoints.find((e) => e.pattern.endsWith('/cards'));
    expect(decks?.pattern).toBe('api.example.test/v1/decks?cursor&limit');
    expect([...(decks?.findings.paginationKeys ?? [])].sort()).toEqual([
      '$.hasMore',
      '$.limit',
      '$.nextCursor',
      'query:cursor',
      'query:limit',
    ]);
    expect([...(decks?.findings.deckLikeArrays ?? [])]).toEqual(['$.items']);
    expect([...(decks?.findings.imageFields ?? [])]).toEqual(['$.items[].coverUrl']);
    expect([...(decks?.findings.imageHosts ?? [])]).toEqual(['cdn.example.test']);
    expect(cards?.pattern).toBe('api.example.test/v1/decks/:id/cards');
    expect([...(cards?.findings.cardLikeArrays ?? [])]).toEqual(['$.cards']);
    expect([...(cards?.findings.imageFields ?? [])]).toEqual(['$.cards[].image']);
  });

  it('suggests candidate API hosts, skipping third parties and configured hosts', () => {
    const agg = aggregate();
    expect(agg.candidateApiHosts().map((h) => h.host)).toEqual(['api2.example.test']);
    expect(agg.hosts().find((h) => h.host.includes('sentry'))?.likelyThirdParty).toBe(true);
  });

  it('keeps POST endpoints distinct from GET ones and records the method in the shapes', () => {
    const agg = new ReconAggregator(config);
    const post = captureFromResponse(
      {
        url: 'https://api.example.test/graphql',
        method: 'post',
        status: 200,
        contentType: 'application/json',
        bodyText: '{"data":{"decks":[{"title":"Synthetic Biology","cardCount":3}]}}',
        capturedAt: 1,
      },
      1,
    );
    expect(post?.method).toBe('POST');
    agg.add(post as RawResponse);
    agg.add(capture('https://api.example.test/graphql', 'deck-cards-response.json', 2));
    expect(agg.endpoints().map((e) => `${e.method} ${e.pattern}`)).toEqual([
      'GET api.example.test/graphql',
      'POST api.example.test/graphql',
    ]);
    const markdown = renderReconMarkdown(agg.endpoints(), agg.hosts(), '2026-01-01');
    expect(markdown).toContain('| POST | `api.example.test/graphql` | 1 |');
    expect(markdown).not.toContain('Synthetic Biology');
  });

  it('renders shapes-only markdown that passes the leak scan', () => {
    const agg = aggregate();
    const markdown = renderReconMarkdown(agg.endpoints(), agg.hosts(), '2026-01-01', [
      { method: 'POST', pattern: 'api.example.test/graphql?token', count: 3 },
    ]);
    expect(markdown).toContain('GET `api.example.test/v1/decks?cursor&limit`');
    expect(markdown).toContain('"nextCursor": "string"');
    expect(markdown).toContain('| POST | `api.example.test/graphql?token` | 3 |');
    expect(scanForLeaks(markdown)).toEqual([]);
    for (const leaked of [
      'Synthetic Biology',
      'test.user@example.test',
      'synthetic-access-token-value',
      '11111111-2222',
      'c3ludGhldGljLWN1cnNvci12YWx1ZQ',
      'mitochondria',
      'X-Amz-Signature',
    ]) {
      expect(markdown).not.toContain(leaked);
    }
  });
});
