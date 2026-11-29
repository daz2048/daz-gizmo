import type { Card, ExportBundle } from '../src/index.ts';
import { emptyBundle } from '../src/index.ts';

export const NOW = Date.UTC(2026, 0, 1);
export const SHA_A = 'a'.repeat(64);
export const SHA_B = 'b'.repeat(64);

export function qa(id: string, deckId: string, question: string, answer?: string): Card {
  return {
    id,
    deckId,
    type: 'qa',
    position: 0,
    starred: false,
    createdAt: NOW,
    updatedAt: NOW,
    content: { question: { md: question }, ...(answer ? { answer: { md: answer } } : {}) },
  };
}

export function fill(id: string, deckId: string, text: string): Card {
  return {
    id,
    deckId,
    type: 'fill_blanks',
    position: 0,
    starred: false,
    createdAt: NOW,
    updatedAt: NOW,
    content: { text: { md: text } },
  };
}

const base = (id: string, deckId: string) => ({
  id,
  deckId,
  position: 0,
  starred: false,
  createdAt: NOW,
  updatedAt: NOW,
});

export function trueFalse(id: string, deckId: string, statement: string, answer: boolean): Card {
  return {
    ...base(id, deckId),
    type: 'true_false',
    content: { statement: { md: statement }, answer },
  };
}

export function multiSelect(
  id: string,
  deckId: string,
  question: string,
  options: [text: string, correct: boolean][],
): Card {
  return {
    ...base(id, deckId),
    type: 'multi_select',
    content: {
      question: { md: question },
      options: options.map(([text, correct]) => ({ text: { md: text }, correct })),
    },
  };
}

export function order(id: string, deckId: string, prompt: string, items: string[]): Card {
  return {
    ...base(id, deckId),
    type: 'order_items',
    content: { prompt: { md: prompt }, items: items.map((md) => ({ md })) },
  };
}

export function match(
  id: string,
  deckId: string,
  pairs: [left: string, right: string][],
  prompt?: string,
): Card {
  return {
    ...base(id, deckId),
    type: 'match_pairs',
    content: {
      ...(prompt ? { prompt: { md: prompt } } : {}),
      pairs: pairs.map(([left, right]) => ({ left: { md: left }, right: { md: right } })),
    },
  };
}

export function sampleBundle(): ExportBundle {
  const bundle = emptyBundle('gizmo', NOW);
  bundle.folders.push({ id: 'f1', name: 'Science', position: 0, createdAt: NOW, updatedAt: NOW });
  bundle.decks.push({
    id: 'd1',
    folderId: 'f1',
    title: 'Biology',
    createdAt: NOW,
    updatedAt: NOW,
    origin: { source: 'gizmo', gizmoId: 'g-deck-1' },
  });
  bundle.cards.push(
    qa('c1', 'd1', 'Powerhouse of the cell?', 'The ==mitochondria== makes ATP'),
    fill('c2', 'd1', 'The ==nucleus== holds DNA'),
  );
  return bundle;
}
