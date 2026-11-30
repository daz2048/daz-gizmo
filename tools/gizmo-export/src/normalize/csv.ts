import { detectDelimiter, parseCsv } from '@julia-studyfox/core';

// The parser lives in core so the app's text import and this tool read CSV identically.
export { detectDelimiter, parseCsv };

export interface CsvCardRow {
  deck: string;
  front: string;
  back: string;
  /** 1-based position among data rows, for reporting. */
  row: number;
}

const FRONT_NAMES = ['front', 'question', 'q'];
const BACK_NAMES = ['back', 'answer', 'a'];

/** Reads a header-led CSV with `front`/`back` columns and an optional deck column. */
export function readCsvCards(text: string, deckColumn = 'deck'): CsvCardRow[] {
  const [header, ...data] = parseCsv(text, detectDelimiter(text));
  if (!header) throw new Error('CSV is empty');
  const names = header.map((h) => h.trim().toLowerCase());
  const find = (candidates: string[]) => names.findIndex((n) => candidates.includes(n));
  const front = find(FRONT_NAMES);
  const back = find(BACK_NAMES);
  const deck = names.indexOf(deckColumn.trim().toLowerCase());
  if (front === -1) {
    throw new Error(
      `CSV needs a header row with a "front" column (found: ${names.join(', ') || 'none'})`,
    );
  }
  return data.map((cells, i) => ({
    deck: deck === -1 ? '' : (cells[deck] ?? '').trim(),
    front: cells[front] ?? '',
    back: back === -1 ? '' : (cells[back] ?? ''),
    row: i + 1,
  }));
}
