export interface ClozeResult {
  /** Text with `{{cN::answer::hint}}` rewritten to `==answer==`. */
  md: string;
  /** Number of cloze deletions found. */
  blanks: number;
  /** Hints dropped (our blanks have none). */
  hints: number;
}

const OPEN = /\{\{c\d+::/g;

/** Index of the `}}` that closes the cloze whose content starts at `from`, or -1. */
function findClose(text: string, from: number): number {
  let depth = 1;
  for (let i = from; i < text.length; i++) {
    if (text.startsWith('{{c', i) && /^\{\{c\d+::/.test(text.slice(i, i + 12))) {
      depth++;
      i += 2;
    } else if (text.startsWith('}}', i)) {
      depth--;
      if (depth === 0) return i;
      i += 1;
    }
  }
  return -1;
}

/** Position of the first `::` outside any nested cloze, or -1. */
function hintSplit(content: string): number {
  let depth = 0;
  for (let i = 0; i < content.length; i++) {
    if (/^\{\{c\d+::/.test(content.slice(i, i + 12))) {
      depth++;
      i += 2;
    } else if (content.startsWith('}}', i) && depth > 0) {
      depth--;
      i += 1;
    } else if (depth === 0 && content.startsWith('::', i)) return i;
  }
  return -1;
}

/**
 * Rewrites Anki cloze deletions as highlights. Every number maps to the same kind of blank, because a
 * card is the unit of scheduling here and its blanks are chosen per review. Nested clozes keep only the
 * outer highlight, since highlights do not nest.
 */
export function clozeToHighlights(text: string): ClozeResult {
  const result: ClozeResult = { md: '', blanks: 0, hints: 0 };

  const convert = (input: string, nested: boolean): string => {
    let out = '';
    let last = 0;
    OPEN.lastIndex = 0;
    for (;;) {
      OPEN.lastIndex = last;
      const m = OPEN.exec(input);
      if (!m) break;
      const start = m.index;
      const contentStart = start + m[0].length;
      const end = findClose(input, contentStart);
      if (end === -1) break;
      let content = input.slice(contentStart, end);
      const split = hintSplit(content);
      if (split !== -1) {
        content = content.slice(0, split);
        result.hints++;
      }
      result.blanks++;
      const inner = convert(content, true).trim();
      out += input.slice(last, start);
      out += nested || inner === '' ? inner : `==${inner}==`;
      last = end + 2;
    }
    return out + input.slice(last);
  };

  result.md = convert(text, false);
  return result;
}

/** The reverse for export: every `==highlight==` becomes `{{c1::…}}`; returns the count too. */
export function highlightsToCloze(md: string): { text: string; blanks: number } {
  let blanks = 0;
  const text = md.replace(/==(?=\S)(.+?)(?<=\S)==/g, (_m, inner: string) => {
    blanks++;
    return `{{c1::${inner}}}`;
  });
  return { text, blanks };
}

export const hasCloze = (text: string): boolean => /\{\{c\d+::/.test(text);
