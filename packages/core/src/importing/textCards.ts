import { clozeToHighlights, hasCloze } from './cloze.ts';
import { parseCsv } from './delimited.ts';
import { emptyNotes, noteHtml, type CardDraft, type ImportNotes } from './draft.ts';
import { htmlToMarkdown, looksLikeHtml } from './html.ts';

/** 0-based column positions; `undefined` means the column is not in the file. */
export interface ColumnMap {
  front: number;
  back?: number | undefined;
  deck?: number | undefined;
  tags?: number | undefined;
  guid?: number | undefined;
  notetype?: number | undefined;
}

export interface TextOptions {
  /** `tab`, `comma`, `semicolon`, `pipe`, `space`, `colon`, or any literal text such as ` - `; detected when omitted. */
  separator?: string | undefined;
  /** Whether the first row names the columns; detected when omitted. */
  header?: boolean | undefined;
  columns?: Partial<ColumnMap> | undefined;
  /** Whether fields hold HTML; read from `#html:` or detected when omitted. */
  html?: boolean | undefined;
  /** Deck for rows without a deck column, usually the file name. */
  defaultDeck: string;
}

export interface TextTable {
  /** The `#key:value` lines at the top of an Anki text export, keys lower-cased. */
  directives: Record<string, string>;
  separator: string;
  /** Names of the columns, from the header row or `#columns:`; null when there are none. */
  header: string[] | null;
  /** Data rows (without the header). */
  rows: string[][];
  columnCount: number;
  columns: ColumnMap;
  html: boolean;
}

const SEPARATOR_NAMES: Record<string, string> = {
  tab: '\t',
  comma: ',',
  semicolon: ';',
  pipe: '|',
  space: ' ',
  colon: ':',
};

const CANDIDATES = ['\t', ';', ',', '|'];

// One-letter names (`q`, `a`) are accepted in a header but are too common in data to signal one.
const HEADER_WORDS = [
  'front',
  'back',
  'question',
  'answer',
  'term',
  'definition',
  'deck',
  'tags',
  'guid',
  'notetype',
  'note type',
  'back extra',
];

const NAME_GROUPS = {
  front: ['front', 'question', 'q', 'term', 'text', 'prompt'],
  back: ['back', 'answer', 'a', 'definition', 'back extra', 'extra'],
  deck: ['deck'],
  tags: ['tags'],
  guid: ['guid'],
  notetype: ['notetype', 'note type'],
} as const;

const resolveSeparator = (value: string): string =>
  SEPARATOR_NAMES[value.trim().toLowerCase()] ?? value;

function splitRows(text: string, separator: string): string[][] {
  if (separator.length === 1) return parseCsv(text, separator);
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim() !== '')
    .map((line) => line.split(separator));
}

/** Picks the separator whose columns line up best across the rows; tab wins ties (Anki and Quizlet default). */
function detectSeparator(text: string): string {
  const sample = text.length > 1_000_000 ? text.slice(0, text.lastIndexOf('\n', 1_000_000)) : text;
  let best = '\t';
  let bestScore = 0;
  for (const candidate of CANDIDATES) {
    let rows: string[][];
    try {
      rows = parseCsv(sample, candidate);
    } catch {
      continue;
    }
    if (rows.length === 0) continue;
    const tally = new Map<number, number>();
    for (const row of rows) tally.set(row.length, (tally.get(row.length) ?? 0) + 1);
    const [cols, count] = [...tally.entries()].sort((a, b) => b[1] - a[1])[0] ?? [1, 0];
    if (cols < 2) continue;
    const score = count / rows.length;
    if (score > bestScore + 1e-9) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function splitDirectives(text: string): { directives: Record<string, string>; body: string } {
  const directives: Record<string, string> = {};
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  let i = 0;
  for (; i < lines.length; i++) {
    const m = /^#([a-z][a-z ]*):(.*)$/i.exec(lines[i] ?? '');
    if (!m) break;
    directives[(m[1] ?? '').trim().toLowerCase()] = (m[2] ?? '').trim();
  }
  return { directives, body: lines.slice(i).join('\n') };
}

const indexOfName = (
  names: readonly string[],
  candidates: readonly string[],
): number | undefined => {
  const i = names.findIndex((n) => candidates.includes(n));
  return i === -1 ? undefined : i;
};

const directiveColumn = (directives: Record<string, string>, key: string): number | undefined => {
  const n = Number(directives[`${key} column`]);
  return Number.isInteger(n) && n >= 1 ? n - 1 : undefined;
};

/** Reads a delimited text file: finds the separator, header and columns unless the caller sets them. */
export function readTextTable(text: string, options: Partial<TextOptions> = {}): TextTable {
  const { directives, body } = splitDirectives(text);
  const separator =
    resolveSeparator(options.separator ?? directives['separator'] ?? '') || detectSeparator(body);
  const all = splitRows(body, separator);
  const columnCount = all.reduce((max, row) => Math.max(max, row.length), 0);

  const directiveNames = directives['columns']
    ? directives['columns'].split(separator).map((n) => n.trim().toLowerCase())
    : null;
  const firstRow = (all[0] ?? []).map((c) => c.trim().toLowerCase());
  const looksHeader =
    !directiveNames && firstRow.length > 1 && firstRow.some((c) => HEADER_WORDS.includes(c));
  const hasHeader = options.header ?? looksHeader;
  const header = directiveNames ?? (hasHeader ? firstRow : null);
  const rows = hasHeader && !directiveNames ? all.slice(1) : all;

  const named = (group: keyof typeof NAME_GROUPS) =>
    header ? indexOfName(header, NAME_GROUPS[group]) : undefined;
  const special = {
    deck: directiveColumn(directives, 'deck') ?? named('deck'),
    tags: directiveColumn(directives, 'tags') ?? named('tags'),
    guid: directiveColumn(directives, 'guid') ?? named('guid'),
    notetype: directiveColumn(directives, 'notetype') ?? named('notetype'),
  };
  const used = new Set(Object.values(special).filter((v): v is number => v !== undefined));
  const free = Array.from({ length: columnCount }, (_, i) => i).filter((i) => !used.has(i));
  const front = named('front') ?? free[0] ?? 0;
  const back = named('back') ?? free.find((i) => i !== front);

  const columns: ColumnMap = { front, back, ...special, ...stripUndefined(options.columns ?? {}) };
  const html =
    options.html ??
    (directives['html'] !== undefined
      ? directives['html'] === 'true'
      : rows.some((r) => r.some(looksLikeHtml)));
  return { directives, separator, header, rows, columnCount, columns, html };
}

const stripUndefined = <T extends object>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Turns table rows into card drafts using the table's own columns, or the ones given. */
export function tableToDrafts(
  table: TextTable,
  options: Pick<TextOptions, 'defaultDeck'> & {
    html?: boolean | undefined;
    columns?: Partial<ColumnMap> | undefined;
  },
): { drafts: CardDraft[]; notes: ImportNotes } {
  const notes = emptyNotes();
  const columns = { ...table.columns, ...stripUndefined(options.columns ?? {}) };
  const html = options.html ?? table.html;
  const cell = (row: string[], i: number | undefined) => (i === undefined ? '' : (row[i] ?? ''));

  const field = (raw: string): string => {
    if (!html) return raw.trim();
    const r = htmlToMarkdown(raw);
    noteHtml(notes, r);
    return r.md;
  };

  const drafts: CardDraft[] = [];
  for (const row of table.rows) {
    const front = field(cell(row, columns.front));
    if (front === '') {
      notes.emptyRows++;
      continue;
    }
    const back = field(cell(row, columns.back));
    const deckText = cell(row, columns.deck).trim();
    const deckPath = (deckText === '' ? options.defaultDeck : deckText)
      .split('::')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    const guid = cell(row, columns.guid).trim();
    const tags = cell(row, columns.tags).toLowerCase().split(/\s+/);
    const base = {
      ...(guid !== '' ? { key: `anki:${guid}` } : {}),
      deckPath: deckPath.length > 0 ? deckPath : [options.defaultDeck],
      starred: tags.includes('marked') || tags.includes('starred'),
    };
    if (hasCloze(front)) {
      const cloze = clozeToHighlights(front);
      notes.hintsDropped += cloze.hints;
      drafts.push({
        ...base,
        kind: 'fill_blanks',
        front: back === '' ? cloze.md : `${cloze.md}\n\n${back}`,
        back: '',
      });
    } else {
      drafts.push({ ...base, kind: 'qa', front, back });
    }
  }
  return { drafts, notes };
}

/** One call for the common case: text in, drafts and a report of what was read out. */
export function parseTextCards(text: string, options: TextOptions) {
  const table = readTextTable(text, options);
  return {
    table,
    ...tableToDrafts(table, { defaultDeck: options.defaultDeck, html: options.html }),
  };
}
