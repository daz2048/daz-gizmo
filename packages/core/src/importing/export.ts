import { stripHighlights } from '../content/highlight.ts';
import { mediaRef } from '../content/media.ts';
import type { Card, CardType } from '../schema/card.ts';
import type { Deck, Folder } from '../schema/deck.ts';
import { highlightsToCloze } from './cloze.ts';

/** One card as an Anki note: Markdown fields, a deck path and a stable id. */
export interface ExportNote {
  /** Stable across exports, so Anki updates the note instead of duplicating it. */
  guid: string;
  deckPath: string[];
  /** Cloze note (the front holds `{{c1::…}}` and the back is extra text) or a Basic note. */
  cloze: boolean;
  front: string;
  back: string;
  starred: boolean;
}

export interface ExportPlan {
  notes: ExportNote[];
  /** Cards that left as plain Basic notes because Anki has no matching note type, by native type. */
  degraded: Partial<Record<CardType, number>>;
  /** Archived decks left out. */
  archivedDecks: number;
}

const letter = (i: number) => String.fromCharCode(65 + (i % 26));
const list = (items: readonly string[], marker: (i: number) => string) =>
  items.map((item, i) => `${marker(i)} ${item}`).join('\n');

/** Front and back text for the cards Anki cannot model; the question and its solution as plain text. */
function degrade(card: Exclude<Card, { type: 'qa' | 'fill_blanks' }>): {
  front: string;
  back: string;
} {
  switch (card.type) {
    case 'true_false':
      return {
        front: `${card.content.statement.md}\n\nTrue or false?`,
        back: card.content.answer ? 'True' : 'False',
      };
    case 'multi_select': {
      const options = card.content.options;
      return {
        front: `${card.content.question.md}\n\n${list(
          options.map((o) => o.text.md),
          (i) => `${letter(i)}.`,
        )}`,
        back: options
          .flatMap((o, i) => (o.correct ? [`${letter(i)}. ${o.text.md}`] : []))
          .join('\n'),
      };
    }
    case 'order_items': {
      const items = card.content.items.map((i) => i.md);
      // The stored order is the answer, so show the items rotated by one to avoid giving it away.
      const shown = items.length > 1 ? [...items.slice(1), items[0] as string] : items;
      return {
        front: `${card.content.prompt.md}\n\nPut in the correct order:\n\n${list(shown, () => '-')}`,
        back: list(items, (i) => `${i + 1}.`),
      };
    }
    case 'match_pairs': {
      const pairs = card.content.pairs;
      return {
        front: `${card.content.prompt?.md ?? 'Match each item:'}\n\n${list(
          pairs.map((p) => p.left.md),
          () => '-',
        )}`,
        back: pairs.map((p) => `${p.left.md} → ${p.right.md}`).join('\n'),
      };
    }
    case 'image_question':
      return {
        front: `${card.content.caption?.md ?? ''}\n\n${mediaRef(card.content.mediaId)}`.trim(),
        back: card.content.labels.map((l) => l.text).join('\n'),
      };
  }
}

/**
 * Maps cards to Anki notes. Q&A and fill-in-the-blanks cards map cleanly (highlights become `{{c1::…}}`, all
 * on one number, since the card is our unit); every other native type becomes a Basic note of its question
 * and solution, and is counted in `degraded` so the preview can say so. Schedules and history are not exported.
 */
export function planAnkiExport(
  data: { folders: readonly Folder[]; decks: readonly Deck[]; cards: readonly Card[] },
  options: { deckIds?: ReadonlySet<string> } = {},
): ExportPlan {
  const folders = new Map(data.folders.map((f) => [f.id, f]));
  const clean = (s: string) => s.replace(/::/g, ':').trim() || 'Untitled';

  const pathOf = (deck: Deck): string[] => {
    const chain: string[] = [];
    let folder = deck.folderId ? folders.get(deck.folderId) : undefined;
    const own =
      folder?.origin?.gizmoId !== undefined && folder.origin.gizmoId === deck.origin?.gizmoId;
    for (
      const seen = new Set<string>();
      folder && !seen.has(folder.id);
      folder = folder.parentId ? folders.get(folder.parentId) : undefined
    ) {
      seen.add(folder.id);
      chain.unshift(clean(folder.name));
    }
    return own ? chain : [...chain, clean(deck.title)];
  };

  const live = data.decks.filter(
    (d) => !d.archivedAt && (!options.deckIds || options.deckIds.has(d.id)),
  );
  const plan: ExportPlan = {
    notes: [],
    degraded: {},
    archivedDecks: data.decks.filter(
      (d) => d.archivedAt && (!options.deckIds || options.deckIds.has(d.id)),
    ).length,
  };

  const paths = live.map((deck) => ({ deck, path: pathOf(deck) }));
  paths.sort((a, b) => a.path.join('::').localeCompare(b.path.join('::')));
  for (const { deck, path } of paths) {
    const cards = data.cards
      .filter((c) => c.deckId === deck.id)
      .sort((a, b) => a.position - b.position);
    for (const card of cards) {
      const base = {
        guid: card.origin?.gizmoId ?? card.id,
        deckPath: path,
        starred: card.starred,
      };
      if (card.type === 'qa') {
        plan.notes.push({
          ...base,
          cloze: false,
          front: card.content.question.md,
          back: card.content.answer?.md ?? '',
        });
      } else if (card.type === 'fill_blanks') {
        const { text, blanks } = highlightsToCloze(card.content.text.md);
        plan.notes.push(
          blanks > 0
            ? { ...base, cloze: true, front: text, back: '' }
            : { ...base, cloze: false, front: stripHighlights(card.content.text.md), back: '' },
        );
      } else {
        plan.notes.push({ ...base, cloze: false, ...degrade(card) });
        plan.degraded[card.type] = (plan.degraded[card.type] ?? 0) + 1;
      }
    }
  }
  return plan;
}
