export interface EditResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

const WORD_CHAR = /[\p{L}\p{N}_'’-]/u;

/**
 * Wraps the selection in `==..==` (or unwraps it if it is already highlighted). With no selection
 * the word under the caret is used; on whitespace an empty pair is inserted with the caret inside.
 * Whitespace at the edges of a selection stays outside the markers, since `== x ==` is not a highlight.
 */
export function toggleHighlight(value: string, start: number, end: number): EditResult {
  let s = start;
  let e = end;
  if (s === e) {
    while (s > 0 && WORD_CHAR.test(value[s - 1] ?? '')) s--;
    while (e < value.length && WORD_CHAR.test(value[e] ?? '')) e++;
  }

  if (s >= 2 && value.slice(s - 2, s) === '==' && value.slice(e, e + 2) === '==' && e > s) {
    return {
      value: value.slice(0, s - 2) + value.slice(s, e) + value.slice(e + 2),
      selectionStart: s - 2,
      selectionEnd: e - 2,
    };
  }

  const selected = value.slice(s, e);
  if (selected.length >= 5 && selected.startsWith('==') && selected.endsWith('==')) {
    const inner = selected.slice(2, -2);
    return {
      value: value.slice(0, s) + inner + value.slice(e),
      selectionStart: s,
      selectionEnd: s + inner.length,
    };
  }

  const core = selected.trim();
  if (!core) {
    return {
      value: `${value.slice(0, start)}====${value.slice(end)}`,
      selectionStart: start + 2,
      selectionEnd: start + 2,
    };
  }
  const from = s + (selected.length - selected.trimStart().length);
  const to = e - (selected.length - selected.trimEnd().length);
  return {
    value: `${value.slice(0, from)}==${core}==${value.slice(to)}`,
    selectionStart: from + 2,
    selectionEnd: from + 2 + core.length,
  };
}

/** Replaces the selection with `text` and puts the caret after it. */
export function insertText(value: string, start: number, end: number, text: string): EditResult {
  const caret = start + text.length;
  return {
    value: value.slice(0, start) + text + value.slice(end),
    selectionStart: caret,
    selectionEnd: caret,
  };
}

export const imageMarkdown = (mediaId: string) => `![](media:${mediaId})`;
