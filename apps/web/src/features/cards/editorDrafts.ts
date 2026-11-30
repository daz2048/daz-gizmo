import { highlightsOf, MAX_MATCH_PAIRS } from '@julia-studyfox/core';
import type { CardDraft } from '../../db/repositories/cards.ts';
import type { CardRow } from '../../db/types.ts';

export type EditableType = Exclude<CardRow['type'], 'image_question'>;

let nextRowId = 0;
const rowId = () => ++nextRowId;
export const optionRow = (text = '', correct = false) => ({ id: rowId(), text, correct });
export const itemRow = (text = '') => ({ id: rowId(), text });
export const pairRow = (left = '', right = '') => ({ id: rowId(), left, right });

export function initialDrafts(card?: CardRow) {
  return {
    qa: {
      question: card?.type === 'qa' ? card.content.question.md : '',
      answer: card?.type === 'qa' ? (card.content.answer?.md ?? '') : '',
    },
    fill_blanks: { text: card?.type === 'fill_blanks' ? card.content.text.md : '' },
    true_false: {
      statement: card?.type === 'true_false' ? card.content.statement.md : '',
      answer: card?.type === 'true_false' ? String(card.content.answer) : '',
    },
    multi_select: {
      question: card?.type === 'multi_select' ? card.content.question.md : '',
      options:
        card?.type === 'multi_select'
          ? card.content.options.map((o) => optionRow(o.text.md, o.correct))
          : [optionRow(), optionRow()],
    },
    order_items: {
      prompt: card?.type === 'order_items' ? card.content.prompt.md : '',
      items:
        card?.type === 'order_items'
          ? card.content.items.map((item) => itemRow(item.md))
          : [itemRow(), itemRow()],
    },
    match_pairs: {
      prompt: card?.type === 'match_pairs' ? (card.content.prompt?.md ?? '') : '',
      pairs:
        card?.type === 'match_pairs'
          ? card.content.pairs.map((pair) => pairRow(pair.left.md, pair.right.md))
          : [pairRow(), pairRow()],
    },
  };
}

export type Drafts = ReturnType<typeof initialDrafts>;

export function validateDraft(type: EditableType, fields: Drafts): string | null {
  switch (type) {
    case 'qa':
      return fields.qa.question.trim() ? null : 'Enter a question.';
    case 'fill_blanks':
      if (!fields.fill_blanks.text.trim()) return 'Enter the text for this card.';
      return highlightsOf(fields.fill_blanks.text).length
        ? null
        : 'Highlight at least one word or phrase: highlights become the blanks.';
    case 'true_false':
      if (!fields.true_false.statement.trim()) return 'Enter a statement.';
      return fields.true_false.answer ? null : 'Choose true or false.';
    case 'multi_select': {
      const { question, options } = fields.multi_select;
      if (!question.trim()) return 'Enter a question.';
      if (options.length < 2 || options.some((o) => !o.text.trim()))
        return 'Enter at least two non-empty options.';
      return options.some((o) => o.correct) ? null : 'Mark at least one option as correct.';
    }
    case 'order_items': {
      const { prompt, items } = fields.order_items;
      if (!prompt.trim()) return 'Enter a prompt.';
      if (items.length < 2 || items.some((item) => !item.text.trim()))
        return 'Enter at least two non-empty items.';
      return new Set(items.map((item) => item.text)).size >= 2
        ? null
        : 'Enter at least two distinct items.';
    }
    case 'match_pairs': {
      const { pairs } = fields.match_pairs;
      if (pairs.length > MAX_MATCH_PAIRS) return `Use at most ${MAX_MATCH_PAIRS} pairs.`;
      if (pairs.length < 2 || pairs.some((p) => !p.left.trim() || !p.right.trim()))
        return 'Enter at least two complete pairs.';
      return new Set(pairs.map((p) => p.right)).size >= 2
        ? null
        : 'Enter at least two distinct right-hand answers.';
    }
  }
}

export function toCardDraft(type: EditableType, fields: Drafts): CardDraft {
  const rich = (md: string) => ({ md });
  switch (type) {
    case 'qa':
      return {
        type,
        content: {
          question: rich(fields.qa.question),
          ...(fields.qa.answer.trim() ? { answer: rich(fields.qa.answer) } : {}),
        },
      };
    case 'fill_blanks':
      return { type, content: { text: rich(fields.fill_blanks.text) } };
    case 'true_false':
      return {
        type,
        content: {
          statement: rich(fields.true_false.statement),
          answer: fields.true_false.answer === 'true',
        },
      };
    case 'multi_select':
      return {
        type,
        content: {
          question: rich(fields.multi_select.question),
          options: fields.multi_select.options.map((o) => ({
            text: rich(o.text),
            correct: o.correct,
          })),
        },
      };
    case 'order_items':
      return {
        type,
        content: {
          prompt: rich(fields.order_items.prompt),
          items: fields.order_items.items.map((item) => rich(item.text)),
        },
      };
    case 'match_pairs':
      return {
        type,
        content: {
          ...(fields.match_pairs.prompt.trim() ? { prompt: rich(fields.match_pairs.prompt) } : {}),
          pairs: fields.match_pairs.pairs.map((p) => ({
            left: rich(p.left),
            right: rich(p.right),
          })),
        },
      };
  }
}
