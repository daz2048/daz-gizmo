/** Picks the most frequent of `,` `;` tab in the header line (Excel locales use `;`). */
export function detectDelimiter(text: string): string {
  const header = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/, 1)[0] ?? '';
  const counts = [',', ';', '\t'].map((d) => [d, header.split(d).length - 1] as const);
  const best = counts.reduce((a, b) => (b[1] > a[1] ? b : a));
  return best[1] > 0 ? best[0] : ',';
}

/**
 * RFC 4180-style parser: quoted fields may contain delimiters, doubled quotes and newlines;
 * handles a BOM and CRLF/LF/CR; blank lines are skipped. An unterminated quote is an error
 * rather than silently swallowing the rest of the file.
 */
export function parseCsv(input: string, delimiter = ','): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let atFieldStart = true;
  let quoteRow = 0;

  const endField = () => {
    row.push(field);
    field = '';
    atFieldStart = true;
  };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (text.charAt(i + 1) === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else if (ch === '\r' && text.charAt(i + 1) === '\n') {
        // normalise CRLF inside quoted fields
      } else {
        field += ch;
      }
    } else if (ch === '"' && atFieldStart) {
      inQuotes = true;
      atFieldStart = false;
      quoteRow = rows.length + 1;
    } else if (ch === delimiter) {
      endField();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text.charAt(i + 1) === '\n') i++;
      endRow();
    } else {
      field += ch;
      atFieldStart = false;
    }
  }
  if (inQuotes) throw new Error(`CSV has an unterminated quoted field (opened in row ${quoteRow})`);
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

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
