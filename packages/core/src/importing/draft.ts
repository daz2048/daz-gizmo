import type { Card } from '../schema/card.ts';
import type { Deck, Folder, Media } from '../schema/deck.ts';
import { emptyBundle, type ExportBundle } from '../schema/bundle.ts';
import { extractMediaIds } from '../content/media.ts';
import { importId } from './ids.ts';
import type { HtmlToMarkdownResult } from './html.ts';

/** A card read from a foreign format, before it gets ids and a place in the deck tree. */
export interface CardDraft {
  /** Stable key from the source (an Anki GUID); without one, the deck path and front text decide the id. */
  key?: string;
  /** `['Languages', 'French']` is the deck French inside the folder Languages. */
  deckPath: string[];
  kind: 'qa' | 'fill_blanks';
  front: string;
  back: string;
  starred: boolean;
}

/** What the conversion left out or changed, so the preview can say so instead of degrading silently. */
export interface ImportNotes {
  hintsDropped: number;
  soundsDropped: number;
  imagesMissing: number;
  tablesFlattened: number;
  /** Rows or notes with no question text. */
  emptyRows: number;
  /** Notes of a type this import does not read, by Anki note type name. */
  skippedNoteTypes: Record<string, number>;
  /** Reversed note types read as front-to-back cards only. */
  reversedOneWay: number;
}

export const emptyNotes = (): ImportNotes => ({
  hintsDropped: 0,
  soundsDropped: 0,
  imagesMissing: 0,
  tablesFlattened: 0,
  emptyRows: 0,
  skippedNoteTypes: {},
  reversedOneWay: 0,
});

const deckKey = (path: readonly string[]) => path.join('::');

/** Adds what an HTML conversion dropped to the report. */
export function noteHtml(notes: ImportNotes, r: HtmlToMarkdownResult): void {
  notes.soundsDropped += r.sounds;
  notes.imagesMissing += r.missingImages;
  notes.tablesFlattened += r.tables;
}

interface Node {
  path: string[];
  position: number;
  hasCards: boolean;
  hasChildren: boolean;
}

/**
 * Builds a content-only bundle (no schedules, so every card starts as new). Ids derive from deck paths and
 * source keys, so importing the same file twice matches what is already here. A path that is both a folder
 * and holds cards becomes a folder plus a deck of the same name inside it.
 */
export function draftsToBundle(
  drafts: readonly CardDraft[],
  options: { now: number; media?: ReadonlyMap<string, Media> | readonly Media[] },
): ExportBundle {
  const { now } = options;
  const bundle = emptyBundle('app-backup', now);

  const nodes = new Map<string, Node>();
  const siblings = new Map<string, number>();
  const touch = (path: string[]): Node => {
    const key = deckKey(path);
    let node = nodes.get(key);
    if (!node) {
      const parent = deckKey(path.slice(0, -1));
      const position = siblings.get(parent) ?? 0;
      siblings.set(parent, position + 1);
      node = { path, position, hasCards: false, hasChildren: false };
      nodes.set(key, node);
    }
    return node;
  };

  const seen = new Map<string, number>();
  const positions = new Map<string, number>();
  for (const draft of drafts) {
    const path = draft.deckPath.length > 0 ? draft.deckPath : ['Imported'];
    for (let i = 1; i < path.length; i++) {
      touch(path.slice(0, i)).hasChildren = true;
    }
    touch(path).hasCards = true;

    const dk = deckKey(path);
    let cardKey = draft.key !== undefined ? `key:${draft.key}` : `text:${dk}\u0000${draft.front}`;
    const repeat = seen.get(cardKey) ?? 0;
    seen.set(cardKey, repeat + 1);
    if (repeat > 0) cardKey += `\u0000#${repeat}`;

    const position = positions.get(dk) ?? 0;
    positions.set(dk, position + 1);
    const base = {
      id: importId('card', cardKey),
      deckId: importId('deck', dk),
      position,
      starred: draft.starred,
      createdAt: now,
      updatedAt: now,
    };
    const card: Card =
      draft.kind === 'fill_blanks'
        ? { ...base, type: 'fill_blanks', content: { text: { md: draft.front } } }
        : {
            ...base,
            type: 'qa',
            content: {
              question: { md: draft.front },
              ...(draft.back.trim() !== '' ? { answer: { md: draft.back } } : {}),
            },
          };
    bundle.cards.push(card);
  }

  for (const node of nodes.values()) {
    const key = deckKey(node.path);
    const parentPath = node.path.slice(0, -1);
    const title = node.path[node.path.length - 1] ?? 'Imported';
    const parentFolder =
      parentPath.length > 0 ? importId('folder', deckKey(parentPath)) : undefined;
    if (node.hasChildren) {
      const folder: Folder = {
        id: importId('folder', key),
        ...(parentFolder ? { parentId: parentFolder } : {}),
        name: title,
        position: node.position,
        createdAt: now,
        updatedAt: now,
      };
      bundle.folders.push(folder);
    }
    if (node.hasCards) {
      const deck: Deck = {
        id: importId('deck', key),
        ...(node.hasChildren
          ? { folderId: importId('folder', key) }
          : parentFolder
            ? { folderId: parentFolder }
            : {}),
        title,
        position: node.hasChildren ? 0 : node.position,
        createdAt: now,
        updatedAt: now,
      };
      bundle.decks.push(deck);
    }
  }

  const available = new Map<string, Media>();
  for (const m of Array.isArray(options.media)
    ? options.media
    : [...(options.media?.values() ?? [])]) {
    available.set(m.id, m);
  }
  const used = new Set(
    bundle.cards.flatMap((c) => {
      const texts =
        c.type === 'fill_blanks'
          ? [c.content.text.md]
          : c.type === 'qa'
            ? [c.content.question.md, c.content.answer?.md ?? '']
            : [];
      return texts.flatMap(extractMediaIds);
    }),
  );
  for (const id of used) {
    const media = available.get(id);
    if (media) bundle.media.push(media);
  }
  return bundle;
}
