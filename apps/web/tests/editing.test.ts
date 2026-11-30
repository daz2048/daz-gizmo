import { describe, expect, it } from 'vitest';
import { highlightsOf } from '@julia-studyfox/core';
import { insertText, toggleHighlight } from '../src/features/cards/editing.ts';

const apply = (value: string, start: number, end: number) => {
  const r = toggleHighlight(value, start, end);
  return { ...r, selected: r.value.slice(r.selectionStart, r.selectionEnd) };
};

describe('toggleHighlight', () => {
  it('wraps the selection and keeps it selected', () => {
    const r = apply('The mitochondria makes ATP', 4, 16);
    expect(r.value).toBe('The ==mitochondria== makes ATP');
    expect(r.selected).toBe('mitochondria');
    expect(highlightsOf(r.value)).toEqual(['mitochondria']);
  });

  it('keeps whitespace at the edges of the selection outside the markers', () => {
    const r = apply('a b c', 1, 4);
    expect(r.value).toBe('a ==b== c');
    expect(highlightsOf(r.value)).toEqual(['b']);
  });

  it('uses the word under the caret when nothing is selected', () => {
    expect(apply('say hello there', 7, 7).value).toBe('say ==hello== there');
    expect(apply('say hello', 9, 9).value).toBe('say ==hello==');
  });

  it('inserts an empty pair with the caret inside when there is no word', () => {
    const r = toggleHighlight('a  b', 2, 2);
    expect(r.value).toBe('a ==== b');
    expect(r.selectionStart).toBe(4);
    expect(r.selectionEnd).toBe(4);
  });

  it('toggles: unwraps a highlighted selection, with or without the markers selected', () => {
    expect(apply('The ==mitochondria== makes', 6, 18).value).toBe('The mitochondria makes');
    expect(apply('The ==mitochondria== makes', 4, 20).value).toBe('The mitochondria makes');
    expect(apply('The ==mitochondria== makes', 10, 10).value).toBe('The mitochondria makes');
  });

  it('highlights several words as one phrase', () => {
    expect(apply('the Krebs cycle runs', 4, 15).value).toBe('the ==Krebs cycle== runs');
  });
});

describe('insertText', () => {
  it('replaces the selection and moves the caret after the insertion', () => {
    const r = insertText('abcdef', 2, 4, 'XY');
    expect(r).toEqual({ value: 'abXYef', selectionStart: 4, selectionEnd: 4 });
  });
});
