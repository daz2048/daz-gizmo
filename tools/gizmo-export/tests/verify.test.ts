import { describe, expect, it } from 'vitest';
import { emptyBundle, mediaRef, type Card, type ExportBundle } from '@julia-studyfox/core';
import { formatVerifyResult, parseExpected, verifyBundle } from '../src/verify/verify.ts';

const NOW = Date.UTC(2026, 0, 1);
const SHA = 'a'.repeat(64);

const qa = (id: string, deckId: string, md = 'Q'): Card => ({
  id,
  deckId,
  type: 'qa',
  position: 0,
  starred: false,
  createdAt: NOW,
  updatedAt: NOW,
  content: { question: { md } },
});

function bundle(): ExportBundle {
  const b = emptyBundle('gizmo', NOW);
  b.decks.push(
    { id: 'd1', title: 'Biology', createdAt: NOW, updatedAt: NOW },
    { id: 'd2', title: 'History', createdAt: NOW, updatedAt: NOW },
  );
  b.cards.push(qa('c1', 'd1'), qa('c2', 'd1'), qa('c3', 'd2'));
  return b;
}

describe('verifyBundle', () => {
  it('passes a healthy bundle and reports counts, histogram and media coverage', () => {
    const result = verifyBundle(bundle(), { expected: { Biology: 2, History: 1 }, minCards: 3 });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.totalCards).toBe(3);
    expect(result.perDeck.map((d) => [d.title, d.cards])).toEqual([
      ['Biology', 2],
      ['History', 1],
    ]);
    expect(result.typeHistogram).toEqual({ qa: 3 });
    expect(result.media).toEqual({ referenced: 0, listed: 0, missingFromBundle: 0 });
    const text = formatVerifyResult(result).join('\n');
    expect(text).toContain('Total cards: 3');
    expect(text).toContain('VERIFY OK');
  });

  it('fails on schema problems without throwing', () => {
    const result = verifyBundle({ schema: 'nope' });
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatch(/^schema:/);
  });

  it('fails on integrity errors such as a card pointing at a missing deck', () => {
    const b = bundle();
    b.cards.push(qa('c9', 'ghost'));
    const result = verifyBundle(b);
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('missing deck ghost');
  });

  it('fails below --min-cards and on an empty bundle', () => {
    expect(verifyBundle(bundle(), { minCards: 2000 }).errors).toContain(
      'bundle has 3 cards, expected at least 2000',
    );
    expect(verifyBundle(emptyBundle('gizmo', NOW)).errors).toContain('bundle contains no cards');
  });

  it('compares per-deck counts against --expected', () => {
    const result = verifyBundle(bundle(), { expected: { Biology: 5, Chemistry: 1 } });
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('deck "Biology": expected 5 cards, bundle has 2');
    expect(result.errors).toContain('expected deck "Chemistry" is not in the bundle');
    expect(result.warnings).toContain('deck "History" is in the bundle but not in --expected');
  });

  it('measures media coverage, including files missing on disk', () => {
    const b = bundle();
    b.cards.push(qa('c4', 'd2', `see ${mediaRef(SHA)}`));
    const missing = verifyBundle(b);
    expect(missing.media).toMatchObject({ referenced: 1, listed: 0, missingFromBundle: 1 });
    expect(missing.warnings.some((w) => w.includes('media'))).toBe(true);

    b.media.push({ id: SHA, mime: 'image/png', size: 1 });
    const listed = verifyBundle(b, { mediaOnDisk: new Set() });
    expect(listed.media).toMatchObject({ listed: 1, missingFromBundle: 0, missingOnDisk: 1 });
    expect(listed.ok).toBe(true);
    expect(verifyBundle(b, { mediaOnDisk: new Set([SHA]) }).warnings).toEqual([]);
  });

  it('surfaces the report and lets --strict turn warnings into failures', () => {
    const report = {
      unmapped: [{ endpoint: 'e', path: 'p', reason: 'r' }],
      missingMedia: ['https://cdn.example.test/a.png'],
    };
    const lenient = verifyBundle(bundle(), { report });
    expect(lenient.ok).toBe(true);
    expect(lenient.unmapped).toBe(1);
    expect(lenient.warnings).toEqual([
      '1 unmapped item(s) in the report; review them',
      '1 image URL(s) were not downloaded (see report)',
    ]);
    expect(verifyBundle(bundle(), { report, strict: true }).ok).toBe(false);
  });
});

describe('parseExpected', () => {
  it('accepts {title: count} and rejects anything else', () => {
    expect(parseExpected({ A: 1, B: 0 })).toEqual({ A: 1, B: 0 });
    expect(() => parseExpected([])).toThrow(/JSON object/);
    expect(() => parseExpected({ A: -1 })).toThrow(/non-negative/);
    expect(() => parseExpected({ A: '3' })).toThrow(/non-negative/);
  });
});
