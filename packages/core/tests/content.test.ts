import { describe, expect, it } from 'vitest';
import {
  blankOut,
  cardFace,
  cardSearchText,
  contentHash,
  extractMediaIds,
  fromCloze,
  highlightsOf,
  mediaRef,
  parseHighlights,
  plainText,
  stripHighlights,
  toCloze,
} from '../src/index.ts';
import { SHA_A, fill, qa } from './fixtures.ts';

describe('highlights', () => {
  it('indexes highlights and keeps surrounding text', () => {
    expect(parseHighlights('a ==b== c ==d e==')).toEqual([
      { kind: 'text', text: 'a ' },
      { kind: 'highlight', text: 'b', index: 0 },
      { kind: 'text', text: ' c ' },
      { kind: 'highlight', text: 'd e', index: 1 },
    ]);
  });

  it('leaves unmatched or empty markers alone', () => {
    expect(highlightsOf('a == b and ==== and ==c')).toEqual([]);
  });

  it('blanks selected highlights and unwraps the others', () => {
    expect(blankOut('==A== and ==B==', [1])).toBe('A and […]');
    expect(stripHighlights('==A== and ==B==')).toBe('A and B');
  });

  it('round-trips through Anki cloze syntax', () => {
    const md = 'The ==nucleus== holds ==DNA==';
    expect(toCloze(md)).toBe('The {{c1::nucleus}} holds {{c2::DNA}}');
    expect(fromCloze(toCloze(md))).toBe(md);
    expect(fromCloze('{{c1::x::a hint}}')).toBe('==x==');
  });
});

describe('media refs and hashing', () => {
  it('extracts only well-formed media references', () => {
    const md = `${mediaRef(SHA_A, 'cell')} and ![x](media:short) and ![y](https://x/y.png)`;
    expect(extractMediaIds(md)).toEqual([SHA_A]);
  });

  it('hashes equal content equally regardless of key order', () => {
    expect(contentHash({ a: 1, b: { c: 2, d: 3 } })).toBe(contentHash({ b: { d: 3, c: 2 }, a: 1 }));
    expect(contentHash({ a: 1 })).not.toBe(contentHash({ a: 2 }));
  });
});

describe('card faces', () => {
  it('builds front/back for qa and fill_blanks', () => {
    expect(cardFace(qa('1', 'd', 'Q?', 'The ==A==')).back).toBe('The ==A==');
    expect(cardFace(fill('2', 'd', 'x ==y== z'))).toEqual({ front: 'x […] z', back: 'x ==y== z' });
  });

  it('indexes plain text without highlight markers', () => {
    expect(cardSearchText(qa('1', 'd', 'Q?', 'The ==A=='))).toBe('Q?\nThe A');
  });

  it('keeps only the alt text of images, never their hash', () => {
    const image = mediaRef(SHA_A, 'a cell');
    expect(cardSearchText(qa('1', 'd', `C= ${image}`, `==${mediaRef(SHA_A)}== wall`))).toBe(
      'C= a cell\n wall',
    );
    expect(cardSearchText(qa('2', 'd', mediaRef(SHA_A)))).toBe('');
    expect(plainText(`x ${image} ==y==`)).toBe('x a cell y');
  });
});
