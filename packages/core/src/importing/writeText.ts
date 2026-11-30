import type { ExportNote } from './export.ts';

const needsQuotes = (field: string, separator: string) =>
  field.includes(separator) || /["\r\n]/.test(field);

/** One delimited line: fields with the separator, quotes or line breaks are quoted, quotes doubled. */
export function delimitedLine(fields: readonly string[], separator: string): string {
  return fields
    .map((f) => (needsQuotes(f, separator) ? `"${f.replace(/"/g, '""')}"` : f))
    .join(separator);
}

/** Images cannot travel in a text file; drops `media:` references so no broken image syntax is written. */
export function stripMediaRefs(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\(media:[a-f0-9]{64}\)/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

const tagsOf = (note: ExportNote) => (note.starred ? 'marked' : '');

/** A card whose question was only an image would export empty (and be dropped by importers), so it says so. */
export function exportFront(note: ExportNote, field: (md: string) => string): string {
  return field(note.front) || (note.front.trim() === '' ? '' : '(image)');
}

/**
 * Anki "Notes in Plain Text": tab separated with `#` headers so Anki maps the columns without asking
 * (guid, note type, deck, the two fields, tags). `field` turns the note's Markdown into the field text.
 */
export function notesToAnkiText(
  notes: readonly ExportNote[],
  field: (md: string) => string,
): string {
  const head = [
    '#separator:tab',
    '#html:true',
    '#guid column:1',
    '#notetype column:2',
    '#deck column:3',
    '#tags column:6',
  ];
  const rows = notes.map((n) =>
    delimitedLine(
      [
        n.guid,
        n.cloze ? 'Cloze' : 'Basic',
        n.deckPath.join('::'),
        exportFront(n, field),
        field(n.back),
        tagsOf(n),
      ],
      '\t',
    ),
  );
  return [...head, ...rows].join('\n') + '\n';
}

/** Comma-separated values with a header row, for spreadsheets and for importing back here. */
export function notesToCsv(notes: readonly ExportNote[], field: (md: string) => string): string {
  const rows = [
    delimitedLine(['front', 'back', 'deck', 'tags', 'guid'], ','),
    ...notes.map((n) =>
      delimitedLine(
        [exportFront(n, field), field(n.back), n.deckPath.join('::'), tagsOf(n), n.guid],
        ',',
      ),
    ),
  ];
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
