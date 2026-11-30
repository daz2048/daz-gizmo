import { clozeToHighlights, hasCloze } from './cloze.ts';
import { emptyNotes, noteHtml, type CardDraft, type ImportNotes } from './draft.ts';
import { htmlToMarkdown } from './html.ts';

/** The parts of an Anki collection the import reads, already pulled out of the package's database. */
export interface AnkiCollection {
  /** Deck id to its `A::B` name. */
  decks: Readonly<Record<string, string>>;
  models: Readonly<
    Record<string, { name: string; cloze: boolean; fields: readonly string[]; templates: number }>
  >;
  notes: readonly {
    guid: string;
    modelId: string;
    /** Field values in the model's field order. */
    fields: readonly string[];
    tags: string;
    /** Deck of the note's first card. */
    deckId: string;
  }[];
}

const normal = (s: string) => s.trim().toLowerCase();

/**
 * Maps Anki notes to card drafts. Only shapes with one clear reading are imported: cloze notes, and
 * standard notes with exactly two fields or fields named Front and Back. Anything else is counted by
 * note type in the report and left out, never guessed. Scheduling is not read, so cards start as new.
 */
export function ankiToDrafts(
  collection: AnkiCollection,
  options: { image?: (src: string) => string | undefined } = {},
): { drafts: CardDraft[]; notes: ImportNotes } {
  const notes = emptyNotes();
  const drafts: CardDraft[] = [];
  const convert = (raw: string): string => {
    const r = htmlToMarkdown(raw, options);
    noteHtml(notes, r);
    return r.md;
  };
  const skip = (name: string) => {
    notes.skippedNoteTypes[name] = (notes.skippedNoteTypes[name] ?? 0) + 1;
  };

  for (const note of collection.notes) {
    const model = collection.models[note.modelId];
    if (!model) {
      skip('(unknown)');
      continue;
    }
    const names = model.fields.map(normal);
    const deckName = collection.decks[note.deckId] ?? 'Default';
    const deckPath = deckName
      .split('::')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    const base = {
      key: `anki:${note.guid}`,
      deckPath: deckPath.length > 0 ? deckPath : ['Default'],
      starred: normal(note.tags).split(/\s+/).includes('marked'),
    };

    if (model.cloze) {
      if (names.includes('occlusion') || !hasCloze(note.fields[0] ?? '')) {
        skip(model.name);
        continue;
      }
      const text = clozeToHighlights(convert(note.fields[0] ?? ''));
      notes.hintsDropped += text.hints;
      const extra = convert(note.fields[1] ?? '');
      drafts.push({
        ...base,
        kind: 'fill_blanks',
        front: extra === '' ? text.md : `${text.md}\n\n${extra}`,
        back: '',
      });
      continue;
    }

    const plain = model.fields.length === 2 || (names[0] === 'front' && names[1] === 'back');
    if (!plain) {
      skip(model.name);
      continue;
    }
    const front = convert(note.fields[0] ?? '');
    if (front === '') {
      notes.emptyRows++;
      continue;
    }
    if (model.templates > 1) notes.reversedOneWay++;
    drafts.push({ ...base, kind: 'qa', front, back: convert(note.fields[1] ?? '') });
  }
  return { drafts, notes };
}
