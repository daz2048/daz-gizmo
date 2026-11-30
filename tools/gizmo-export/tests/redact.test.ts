import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  isIdLike,
  redactHeaders,
  redactJson,
  redactUrl,
  scanForLeaks,
  scrubText,
  shapeOf,
  urlPattern,
} from '../src/redact.ts';
import { fixturePath } from './helpers.ts';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(fixturePath(name), 'utf8')) as unknown;

describe('redactHeaders', () => {
  it('blanks auth/cookie/secret-looking headers and lower-cases names', () => {
    const out = redactHeaders({
      Authorization: 'Bearer abc.def.ghi',
      Cookie: 'sid=1',
      'Set-Cookie': ['a=1', 'b=2'],
      'X-Api-Key': 'k',
      'X-Session-Id': 's',
      'X-CSRF-Token': 't',
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    expect(out['authorization']).toBe(REDACTED);
    expect(out['cookie']).toBe(REDACTED);
    expect(out['set-cookie']).toBe(REDACTED);
    expect(out['x-api-key']).toBe(REDACTED);
    expect(out['x-session-id']).toBe(REDACTED);
    expect(out['x-csrf-token']).toBe(REDACTED);
    expect(out['content-type']).toBe('application/json');
    expect(out['cache-control']).toBe('no-store');
    expect(JSON.stringify(out)).not.toContain('abc.def');
  });
});

describe('redactUrl', () => {
  it('blanks sensitive query params, keeps harmless ones, drops fragment and userinfo', () => {
    const out = redactUrl(
      'https://user:pw@api.example.test/v1/decks?limit=20&token=SECRET&X-Amz-Signature=SIG&sig=S2&key=K&cursor=abc#frag',
    );
    expect(out).toBe(
      'https://api.example.test/v1/decks?limit=20&token=[REDACTED]&X-Amz-Signature=[REDACTED]&sig=[REDACTED]&key=[REDACTED]&cursor=abc',
    );
    for (const secret of ['SECRET', 'SIG', 'S2', 'user:pw', 'frag'])
      expect(out).not.toContain(secret);
  });

  it('leaves URLs without a query untouched', () => {
    expect(redactUrl('https://app.gizmo.ai/decks')).toBe('https://app.gizmo.ai/decks');
  });
});

describe('redactJson', () => {
  it('blanks secret-looking keys at any depth, including whole subtrees', () => {
    const out = redactJson({
      title: 'Deck',
      accessToken: 'a',
      user: { email: 'x@example.test', name: 'N', password: 'p' },
      list: [{ sessionId: 's', ok: 1 }],
      oauth: { nested: 'x' },
      authorName: 'Someone',
    }) as Record<string, unknown>;
    expect(out).toEqual({
      title: 'Deck',
      accessToken: REDACTED,
      user: { email: REDACTED, name: 'N', password: REDACTED },
      list: [{ sessionId: REDACTED, ok: 1 }],
      oauth: REDACTED,
      authorName: 'Someone',
    });
  });

  it('blanks JWT and bearer-looking string values under harmless keys', () => {
    // guard:allow-secret (synthetic JWT)
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJl';
    expect(redactJson({ note: jwt, other: 'Bearer abcdef' })).toEqual({
      note: REDACTED,
      other: REDACTED,
    });
  });
});

describe('scrubText', () => {
  it('redacts URLs and bearer tokens inside messages', () => {
    const out = scrubText('failed GET https://x.example.test/a?token=SECRET Bearer abc123');
    expect(out).not.toContain('SECRET');
    expect(out).not.toContain('abc123');
  });
});

describe('urlPattern', () => {
  it('replaces id-like segments and keeps only query keys', () => {
    expect(
      urlPattern(
        'https://api.example.test/v1/decks/11111111-2222-3333-4444-555555555555/cards?limit=50&cursor=abc',
      ),
    ).toBe('api.example.test/v1/decks/:id/cards?cursor&limit');
    expect(urlPattern('https://h.test/a/12345/b/0123456789abcdef0123/c')).toBe(
      'h.test/a/:id/b/:id/c',
    );
    expect(urlPattern('https://h.test/x/01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe('h.test/x/:id');
    expect(urlPattern('https://h.test/img/0123456789abcdef0123.png')).toBe('h.test/img/:id.png');
    expect(urlPattern('/relative/42?a=1')).toBe('/relative/:id?a');
  });

  it('keeps ordinary path words', () => {
    expect(isIdLike('decks')).toBe(false);
    expect(isIdLike('v1')).toBe(false);
    expect(urlPattern('https://app.gizmo.ai/my-decks')).toBe('app.gizmo.ai/my-decks');
  });
});

describe('shapeOf', () => {
  it('describes keys and types, merging array elements and marking optional keys', () => {
    const shape = shapeOf({
      a: [{ x: 1 }, { x: 2, y: 'text' }, { x: 3, y: null }],
      empty: [],
      flag: true,
    });
    expect(shape).toEqual({
      a: [{ x: 'number', 'y?': 'null|string' }],
      empty: [],
      flag: 'boolean',
    });
  });

  it('never leaks string values, ids or odd keys from a realistic payload', () => {
    const body = fixture('deck-list-response.json');
    const shape = shapeOf(body);
    const text = JSON.stringify(shape);
    for (const leaked of [
      'Synthetic Biology',
      'Synthetic History',
      'Fake deck used only in tests',
      '11111111-2222-3333-4444-555555555555',
      'test.user@example.test',
      'Test User',
      'c3ludGhldGljLWN1cnNvci12YWx1ZQ',
      'synthetic-access-token-value',
      'cdn.example.test',
      'firstName lastName',
      '2026-01-01',
    ]) {
      expect(text).not.toContain(leaked);
    }
    expect(shape).toMatchObject({
      items: [{ coverUrl: 'null|string(url)', createdAt: 'string(datetime)', id: 'string(uuid)' }],
      nextCursor: 'string',
      '<key>': 'number',
    });
  });

  it('collapses id-like object keys', () => {
    const shape = shapeOf({
      '11111111-2222-3333-4444-555555555555': { n: 1 },
      '66666666-7777-8888-9999-000000000000': { n: 2, m: 'x' },
    });
    expect(shape).toEqual({ '<key>': { n: 'number', 'm?': 'string' } });
  });
});

describe('scanForLeaks', () => {
  it('flags uuids, jwts, emails, bearer tokens and long tokens; passes clean shapes', () => {
    expect(scanForLeaks('id 11111111-2222-3333-4444-555555555555')).toContain('uuid');
    expect(scanForLeaks('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2ln')).toContain('jwt');
    expect(scanForLeaks('a@b.example.test')).toContain('email');
    expect(scanForLeaks('Bearer abcdefghijk')).toContain('bearer-token');
    expect(scanForLeaks('x'.repeat(45))).toContain('long-token');
    expect(scanForLeaks(JSON.stringify(shapeOf(fixture('deck-list-response.json'))))).toEqual([]);
  });
});
