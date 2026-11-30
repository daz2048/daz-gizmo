/**
 * How search reads text. The index, the query and the highlighter all go through `tokenize` and `termOf`, so a word
 * is found, and marked, exactly when its folded form is an indexed term.
 */

export interface Segment {
  text: string;
  match: boolean;
}

// Whitespace, punctuation and emoji (flags included) end a word. Other symbols stay inside it, so "C++" and "x+y" are words.
const BREAK = String.raw`\s\p{Z}\p{P}\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\p{Variation_Selector}`;
// A word cannot start with a combining mark or a format character: that is what an emoji leaves behind (U+FE0F).
const WORD = new RegExp(String.raw`[^${BREAK}\p{M}\p{Cf}][^${BREAK}]*`, 'gu');

const PRINTABLE_ASCII = /^[\u0021-\u007e]*$/;
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
// Letters with no accent to strip that are still written without their stroke or ligature in plain typing.
const LATIN: Record<string, string> = { ł: 'l', ø: 'o', đ: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe' };

export function tokenize(text: string): string[] {
  return text.match(WORD) ?? [];
}

/**
 * Case and accents are ignored for Latin letters ("władze" = "wladze", "Straße" = "strasse"). Other scripts keep
 * their marks: Ukrainian "й" and "ї" are letters of their own, not accented "и" and "і".
 */
export function foldTerm(term: string): string {
  if (PRINTABLE_ASCII.test(term)) return term.toLowerCase();
  return term
    .normalize('NFD')
    .replace(/\p{Cf}/gu, '')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1')
    .toLowerCase()
    .replace(/[łøđıßæœ]/g, (c) => LATIN[c] ?? c);
}

/** The indexed form of a token, or `null` when it holds no letter or digit (a lone "+" or "=" is not a word). */
export function termOf(token: string): string | null {
  const folded = foldTerm(token);
  return WORD_CHARACTER.test(folded) ? folded : null;
}

const SNIPPET_LENGTH = 140;
/** How much text a snippet keeps before the first match when it has to start mid-text. */
const SNIPPET_LEAD = 40;

export const flatten = (s: string) => s.replace(/\s+/g, ' ').trim();

// Cut points never land inside a surrogate pair, so an emoji is whole or gone, never a broken half.
const isLow = (s: string, i: number) => {
  const c = s.charCodeAt(i);
  return c >= 0xdc00 && c <= 0xdfff;
};
const isHigh = (s: string, i: number) => {
  const c = s.charCodeAt(i);
  return c >= 0xd800 && c <= 0xdbff;
};
const cutStart = (s: string, i: number) => (isLow(s, i) ? i + 1 : i);
const cutEnd = (s: string, i: number) => (i > 0 && isHigh(s, i - 1) ? i - 1 : i);

/** One line of at most `n` characters: the start of the text, with an ellipsis when it was cut. */
export function shorten(s: string, n: number): string {
  const flat = flatten(s);
  return flat.length > n ? `${flat.slice(0, cutEnd(flat, n - 1))}…` : flat;
}

/** Splits text into plain and matched parts so the UI can mark matches without injecting HTML. */
export function highlightSegments(text: string, terms: readonly string[]): Segment[] {
  if (!text) return [];
  const wanted = new Set(terms);
  if (wanted.size === 0) return [{ text, match: false }];
  const segments: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const term = termOf(m[0]);
    if (term === null || !wanted.has(term)) continue;
    if (m.index > last) segments.push({ text: text.slice(last, m.index), match: false });
    segments.push({ text: m[0], match: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), match: false });
  return segments;
}

function firstMatch(
  text: string,
  wanted: ReadonlySet<string>,
): { index: number; end: number } | null {
  for (const m of text.matchAll(WORD)) {
    const term = termOf(m[0]);
    if (term !== null && wanted.has(term)) return { index: m.index, end: m.index + m[0].length };
  }
  return null;
}

/** A snippet of at most `length` characters that shows the first matched term, cut at word edges. */
export function matchSnippet(
  text: string,
  terms: readonly string[],
  length: number = SNIPPET_LENGTH,
): string {
  const flat = flatten(text);
  if (flat.length <= length) return flat;
  const first = firstMatch(flat, new Set(terms));
  if (!first || first.end <= length - 1) return shorten(flat, length);
  let start = Math.max(0, first.index - SNIPPET_LEAD);
  const space = flat.lastIndexOf(' ', start);
  if (space > 0 && first.index - space <= SNIPPET_LEAD * 2) start = space + 1;
  if (start === 0) return shorten(flat, length);
  start = cutStart(flat, start);
  const room = length - 1;
  if (start + room >= flat.length) return `…${flat.slice(start)}`;
  return `…${flat.slice(start, cutEnd(flat, start + room - 1))}…`;
}
