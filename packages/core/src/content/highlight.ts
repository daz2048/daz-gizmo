export type Segment =
  { kind: 'text'; text: string } | { kind: 'highlight'; text: string; index: number };

// Like Markdown emphasis: no whitespace just inside the markers, so a stray "a == b" is not a highlight.
const HIGHLIGHT = /==(?=\S)(.+?)(?<=\S)==/g;

/** Splits Markdown into plain and `==highlighted==` segments; highlights get a 0-based index. */
export function parseHighlights(md: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  let index = 0;
  for (const match of md.matchAll(HIGHLIGHT)) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ kind: 'text', text: md.slice(last, start) });
    segments.push({ kind: 'highlight', text: match[1] ?? '', index: index++ });
    last = start + match[0].length;
  }
  if (last < md.length) segments.push({ kind: 'text', text: md.slice(last) });
  return segments;
}

export function highlightsOf(md: string): string[] {
  return parseHighlights(md).flatMap((s) => (s.kind === 'highlight' ? [s.text] : []));
}

/** Removes the `==` markers, keeping the words. */
export function stripHighlights(md: string): string {
  return md.replace(HIGHLIGHT, '$1');
}

export const BLANK = '[…]';

/** Replaces the highlights whose index is in `blanked` with a placeholder and unwraps the rest. */
export function blankOut(md: string, blanked: Iterable<number>, placeholder = BLANK): string {
  const set = new Set(blanked);
  return parseHighlights(md)
    .map((s) => (s.kind === 'text' ? s.text : set.has(s.index) ? placeholder : s.text))
    .join('');
}

/** Converts highlights to Anki cloze deletions: `==x==` becomes `{{c1::x}}`. */
export function toCloze(md: string): string {
  let n = 0;
  return md.replace(HIGHLIGHT, (_m, text: string) => `{{c${++n}::${text}}}`);
}

/** Converts Anki cloze deletions (`{{c1::x}}`, `{{c1::x::hint}}`) back to highlights. */
export function fromCloze(text: string): string {
  return text.replace(/\{\{c\d+::(.+?)(?:::.*?)?\}\}/g, '==$1==');
}
