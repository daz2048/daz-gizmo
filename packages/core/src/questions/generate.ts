import type { Card } from '../schema/card.ts';
import type { QuestionKind } from '../schema/schedule.ts';
import { cardFace, cardHighlights, highlightSource } from '../content/face.ts';
import { blankOut } from '../content/highlight.ts';
import { blankCount } from '../scheduler/blanking.ts';
import { normalizeAnswer } from './grade.ts';
import { type Rng, shuffle } from './rng.ts';

export type QuestionMode = QuestionKind | 'mixed';

export interface FlashcardQuestion {
  kind: 'flashcard';
  cardId: string;
  front: string;
  back: string;
}

export interface TypingQuestion {
  kind: 'typing';
  cardId: string;
  /** Markdown with blanks. */
  prompt: string;
  /** Expected text for each blank, in reading order. */
  answers: string[];
  /** Full source Markdown (highlights kept) shown after answering. */
  reveal: string;
}

export interface MultipleChoiceQuestion {
  kind: 'multiple_choice';
  cardId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  reveal: string;
}

export type Question = FlashcardQuestion | TypingQuestion | MultipleChoiceQuestion;

export interface BuildQuestionOptions {
  card: Card;
  mode: QuestionMode;
  /** Used for progressive blanking; omit for a new card. */
  schedule?: { reps: number; stability: number };
  /** Highlights taken from other cards in the deck, used as wrong options. */
  distractorPool?: readonly string[];
  rng?: Rng;
}

export const MAX_OPTIONS = 4;

/** All distinct highlight texts across `cards`, to feed `distractorPool`. */
export function highlightPool(cards: readonly Card[]): string[] {
  const seen = new Map<string, string>();
  for (const card of cards) {
    for (const h of cardHighlights(card)) {
      const key = normalizeAnswer(h);
      if (key && !seen.has(key)) seen.set(key, h);
    }
  }
  return [...seen.values()];
}

function pickIndices(total: number, count: number, rng: Rng): number[] {
  const order = shuffle(
    Array.from({ length: total }, (_, i) => i),
    rng,
  );
  return order.slice(0, count).sort((a, b) => a - b);
}

function pickDistractors(
  correct: string,
  sameCard: readonly string[],
  pool: readonly string[],
  want: number,
  rng: Rng,
): string[] {
  const banned = new Set([correct, ...sameCard].map(normalizeAnswer));
  const unique = new Map<string, string>();
  for (const candidate of pool) {
    const key = normalizeAnswer(candidate);
    if (key && !banned.has(key) && !unique.has(key)) unique.set(key, candidate);
  }
  // Prefer wrong options of a similar length so the right one doesn't stand out.
  return shuffle([...unique.values()], rng)
    .sort((a, b) => Math.abs(a.length - correct.length) - Math.abs(b.length - correct.length))
    .slice(0, want);
}

function promptPrefix(card: Card): string {
  return card.type === 'qa' ? `${card.content.question.md}\n\n` : '';
}

function flashcard(card: Card): FlashcardQuestion {
  const face = cardFace(card);
  return { kind: 'flashcard', cardId: card.id, front: face.front, back: face.back };
}

function typing(
  card: Card,
  highlights: string[],
  opts: BuildQuestionOptions,
  rng: Rng,
): TypingQuestion {
  const source = highlightSource(card);
  const indices = pickIndices(highlights.length, blankCount(highlights.length, opts.schedule), rng);
  return {
    kind: 'typing',
    cardId: card.id,
    prompt: promptPrefix(card) + blankOut(source, indices),
    answers: indices.map((i) => highlights[i] as string),
    reveal: promptPrefix(card) + source,
  };
}

function multipleChoice(
  card: Card,
  highlights: string[],
  opts: BuildQuestionOptions,
  rng: Rng,
): MultipleChoiceQuestion | null {
  const source = highlightSource(card);
  const [index] = pickIndices(highlights.length, 1, rng);
  if (index === undefined) return null;
  const correct = highlights[index] as string;
  const distractors = pickDistractors(
    correct,
    highlights,
    opts.distractorPool ?? [],
    MAX_OPTIONS - 1,
    rng,
  );
  if (distractors.length === 0) return null;
  const options = shuffle([correct, ...distractors], rng);
  return {
    kind: 'multiple_choice',
    cardId: card.id,
    prompt: promptPrefix(card) + blankOut(source, [index]),
    options,
    correctIndex: options.indexOf(correct),
    reveal: promptPrefix(card) + source,
  };
}

/**
 * Builds one question for a card. Falls back gracefully: no highlights means a flashcard,
 * and multiple choice without enough distractors becomes typing.
 */
export function buildQuestion(opts: BuildQuestionOptions): Question {
  const rng = opts.rng ?? Math.random;
  const { card } = opts;
  const highlights = cardHighlights(card);
  if (opts.mode === 'flashcard' || highlights.length === 0) return flashcard(card);

  const wantsChoice = opts.mode === 'multiple_choice' || (opts.mode === 'mixed' && rng() < 0.5);
  if (wantsChoice) {
    const mc = multipleChoice(card, highlights, opts, rng);
    if (mc) return mc;
  }
  return typing(card, highlights, opts, rng);
}
