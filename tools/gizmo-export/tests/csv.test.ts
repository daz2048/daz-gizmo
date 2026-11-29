import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv, readCsvCards } from '../src/normalize/csv.ts';
import { fixturePath } from './helpers.ts';

describe('parseCsv', () => {
  it('parses plain rows and skips blank lines and the trailing newline', () => {
    expect(parseCsv('a,b\n1,2\n\n3,4\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });

  it('handles quoted delimiters, doubled quotes and embedded newlines (LF and CRLF)', () => {
    const csv = 'q,a\r\n"one, two","say ""hi"""\r\n"multi\r\nline","x\ny"\r\n';
    expect(parseCsv(csv)).toEqual([
      ['q', 'a'],
      ['one, two', 'say "hi"'],
      ['multi\nline', 'x\ny'],
    ]);
  });

  it('strips a BOM, keeps empty fields and supports a final row without newline', () => {
    expect(parseCsv('\uFEFFa,b,c\n1,,3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '', '3'],
    ]);
    expect(parseCsv('a,b\n1,\n')).toEqual([
      ['a', 'b'],
      ['1', ''],
    ]);
  });

  it('treats a quote in the middle of a field literally and supports bare CR line ends', () => {
    expect(parseCsv('a\rx"y,z')).toEqual([['a'], ['x"y', 'z']]);
  });

  it('fails loudly on an unterminated quote instead of swallowing the file', () => {
    expect(() => parseCsv('a,b\n"oops,1\n2,3')).toThrow(/unterminated/);
  });

  it('detects ; and tab delimiters from the header line', () => {
    expect(detectDelimiter('deck;front;back\n')).toBe(';');
    expect(detectDelimiter('deck\tfront\tback')).toBe('\t');
    expect(detectDelimiter('front')).toBe(',');
    expect(parseCsv('a;b\n1;2', ';')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
  });
});

describe('readCsvCards', () => {
  it('maps header columns case-insensitively and numbers the data rows', () => {
    expect(readCsvCards('Deck,Front,Back\nBio,Q1,A1\n,Q2,\n')).toEqual([
      { deck: 'Bio', front: 'Q1', back: 'A1', row: 1 },
      { deck: '', front: 'Q2', back: '', row: 2 },
    ]);
  });

  it('honours --deck-column and accepts question/answer headers', () => {
    expect(readCsvCards('topic,question,answer\nBio,Q,A', 'topic')).toEqual([
      { deck: 'Bio', front: 'Q', back: 'A', row: 1 },
    ]);
  });

  it('works without a deck column and rejects a CSV with no front column', () => {
    expect(readCsvCards('front,back\nQ,A')[0]?.deck).toBe('');
    expect(() => readCsvCards('deck,text\nBio,x')).toThrow(/"front" column/);
    expect(() => readCsvCards('')).toThrow(/empty/);
  });

  it('reads the synthetic fixture', () => {
    const rows = readCsvCards(readFileSync(fixturePath('sample-cards.csv'), 'utf8'));
    expect(rows).toHaveLength(9);
    expect(rows[1]).toMatchObject({ deck: 'Biology', back: 'Nucleus\nRibosome' });
    expect(rows[2]?.front).toBe('Say "hello" in a quote');
  });
});
