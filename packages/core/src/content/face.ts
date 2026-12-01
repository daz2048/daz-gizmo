import type { Card } from '../schema/card.ts';
import { blankOut, highlightsOf, parseHighlights, stripHighlights } from './highlight.ts';
import { mediaRef, replaceMediaRefs } from './media.ts';

export interface CardFace {
  /** Markdown shown first. */
  front: string;
  /** Markdown revealed on flip; may still contain `==highlights==`. */
  back: string;
}

/** Front/back Markdown for any card type, used by "flashcards only" mode and previews. */
export function cardFace(card: Card): CardFace {
  switch (card.type) {
    case 'qa':
      return { front: card.content.question.md, back: card.content.answer?.md ?? '' };
    case 'fill_blanks': {
      const md = card.content.text.md;
      const all = parseHighlights(md).flatMap((s) => (s.kind === 'highlight' ? [s.index] : []));
      return { front: blankOut(md, all), back: md };
    }
    case 'multi_select':
      return {
        front: card.content.question.md,
        back: card.content.options
          .map((o) => `- ${o.correct ? '✅' : '❌'} ${o.text.md}`)
          .join('\n'),
      };
    case 'order_items':
      return {
        front: card.content.prompt.md,
        back: card.content.items.map((item, i) => `${i + 1}. ${item.md}`).join('\n'),
      };
    case 'match_pairs':
      return {
        front: [
          card.content.prompt?.md ?? 'Match the pairs',
          ...card.content.pairs.map((p) => `- ${p.left.md}`),
        ].join('\n'),
        back: card.content.pairs.map((p) => `- ${p.left.md} → ${p.right.md}`).join('\n'),
      };
    case 'true_false':
      return { front: card.content.statement.md, back: card.content.answer ? 'True' : 'False' };
    case 'image_question':
      return {
        front: [card.content.caption?.md ?? '', mediaRef(card.content.mediaId)]
          .filter(Boolean)
          .join('\n\n'),
        back: card.content.labels.map((l) => `- ${l.text}`).join('\n'),
      };
  }
}

/** Markdown fields of a card that carry highlights, in reading order. */
export function highlightSource(card: Card): string {
  switch (card.type) {
    case 'qa':
      return card.content.answer?.md ?? '';
    case 'fill_blanks':
      return card.content.text.md;
    default:
      return '';
  }
}

export function cardHighlights(card: Card): string[] {
  return highlightsOf(highlightSource(card));
}

/** Every Markdown string in a card, for search indexing and media scanning. */
export function cardMarkdown(card: Card): string[] {
  switch (card.type) {
    case 'qa':
      return [card.content.question.md, card.content.answer?.md ?? ''];
    case 'fill_blanks':
      return [card.content.text.md];
    case 'multi_select':
      return [card.content.question.md, ...card.content.options.map((o) => o.text.md)];
    case 'order_items':
      return [card.content.prompt.md, ...card.content.items.map((i) => i.md)];
    case 'match_pairs':
      return [
        card.content.prompt?.md ?? '',
        ...card.content.pairs.flatMap((p) => [p.left.md, p.right.md]),
      ];
    case 'true_false':
      return [card.content.statement.md];
    case 'image_question':
      return [card.content.caption?.md ?? '', ...card.content.labels.map((l) => l.text)];
  }
}

/** Plain text of a card for search: no highlight markers, and an image counts only through its alt text, never its hash. */
export function plainText(md: string): string {
  return replaceMediaRefs(stripHighlights(md), (_id, alt) => alt);
}

export function cardSearchText(card: Card): string {
  return cardMarkdown(card).map(plainText).filter(Boolean).join('\n');
}
