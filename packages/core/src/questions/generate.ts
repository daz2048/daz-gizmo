import type { Card, CardOf } from '../schema/card.ts';
import { cardFace, cardHighlights, highlightSource } from '../content/face.ts';
import { blankOut } from '../content/highlight.ts';
import { blankCount } from '../scheduler/blanking.ts';
import { normalizeAnswer } from './grade.ts';
import { type Rng, shuffle } from './rng.ts';

/**
 * What the user prefers to be asked. `flashcard` always flips; every other mode also uses the native
 * question for true/false, multi-select, order and match cards, which have no highlights to blank.
 */
export type QuestionMode = 'mixed' | 'typing' | 'multiple_choice' | 'flashcard';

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

export interface TrueFalseQuestion {
  kind: 'true_false';
  cardId: string;
  statement: string;
  answer: boolean;
  reveal: string;
}

export interface MultiSelectQuestion {
  kind: 'multi_select';
  cardId: string;
  prompt: string;
  /** Shuffled. */
  options: string[];
  /** Indices into `options` of every right answer. */
  correct: number[];
  reveal: string;
}

export interface OrderItemsQuestion {
  kind: 'order_items';
  cardId: string;
  prompt: string;
  /** Shuffled for display. */
  items: string[];
  /** The items in their correct sequence. */
  solution: string[];
  reveal: string;
}

export interface MatchPairsQuestion {
  kind: 'match_pairs';
  cardId: string;
  prompt: string;
  /** In card order. */
  lefts: string[];
  /** Shuffled for display. */
  rights: string[];
  /** The right-hand text belonging to each left item. */
  solution: string[];
  reveal: string;
}

export type Question =
  | FlashcardQuestion
  | TypingQuestion
  | MultipleChoiceQuestion
  | TrueFalseQuestion
  | MultiSelectQuestion
  | OrderItemsQuestion
  | MatchPairsQuestion;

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
/** A match question never shows more pairs than this, however many the card has. */
export const MAX_MATCH_PAIRS = 8;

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

/** Shuffles `solution`, making sure the result differs from it whenever that is possible. */
function scramble(solution: readonly string[], rng: Rng): string[] {
  const out = shuffle(solution, rng);
  const unchanged = out.every((value, i) => value === solution[i]);
  if (unchanged && new Set(solution).size > 1) return [...out.slice(1), out[0] as string];
  return out;
}

function trueFalse(card: CardOf<'true_false'>): TrueFalseQuestion {
  const { statement, answer } = card.content;
  return {
    kind: 'true_false',
    cardId: card.id,
    statement: statement.md,
    answer,
    reveal: `${statement.md}\n\n**${answer ? 'True' : 'False'}**`,
  };
}

function multiSelect(card: CardOf<'multi_select'>, rng: Rng): MultiSelectQuestion | null {
  const { question, options } = card.content;
  if (options.length < 2 || !options.some((o) => o.correct)) return null;
  const shuffled = shuffle(options, rng);
  return {
    kind: 'multi_select',
    cardId: card.id,
    prompt: question.md,
    options: shuffled.map((o) => o.text.md),
    correct: shuffled.flatMap((o, i) => (o.correct ? [i] : [])),
    reveal: `${question.md}\n\n${shuffled
      .map((o) => `- ${o.correct ? '✅' : '❌'} ${o.text.md}`)
      .join('\n')}`,
  };
}

function orderItems(card: CardOf<'order_items'>, rng: Rng): OrderItemsQuestion | null {
  const { prompt, items } = card.content;
  const solution = items.map((i) => i.md);
  if (new Set(solution).size < 2) return null;
  return {
    kind: 'order_items',
    cardId: card.id,
    prompt: prompt.md,
    items: scramble(solution, rng),
    solution,
    reveal: `${prompt.md}\n\n${solution.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
  };
}

function matchPairs(card: CardOf<'match_pairs'>, rng: Rng): MatchPairsQuestion | null {
  const all = card.content.pairs;
  if (all.length < 2) return null;
  const pairs =
    all.length > MAX_MATCH_PAIRS
      ? pickIndices(all.length, MAX_MATCH_PAIRS, rng).map((i) => all[i] as (typeof all)[number])
      : all;
  const solution = pairs.map((p) => p.right.md);
  if (new Set(solution).size < 2) return null;
  const prompt = card.content.prompt?.md ?? 'Match the pairs';
  return {
    kind: 'match_pairs',
    cardId: card.id,
    prompt,
    lefts: pairs.map((p) => p.left.md),
    rights: scramble(solution, rng),
    solution,
    reveal: `${prompt}\n\n${pairs.map((p) => `- ${p.left.md} → ${p.right.md}`).join('\n')}`,
  };
}

/** The question that fits card types without highlights; `null` when the card is too small to quiz. */
function nativeQuestion(card: Card, rng: Rng): Question | null {
  switch (card.type) {
    case 'true_false':
      return trueFalse(card);
    case 'multi_select':
      return multiSelect(card, rng);
    case 'order_items':
      return orderItems(card, rng);
    case 'match_pairs':
      return matchPairs(card, rng);
    default:
      return null;
  }
}

/**
 * Builds one question for a card. Falls back gracefully: no highlights means a flashcard,
 * and multiple choice without enough distractors becomes typing. True/false, multi-select, order and
 * match cards get their own question unless the mode is `flashcard` or the card is too small to quiz.
 */
export function buildQuestion(opts: BuildQuestionOptions): Question {
  const rng = opts.rng ?? Math.random;
  const { card } = opts;
  if (opts.mode === 'flashcard') return flashcard(card);
  const native = nativeQuestion(card, rng);
  if (native) return native;
  const highlights = cardHighlights(card);
  if (highlights.length === 0) return flashcard(card);

  const wantsChoice = opts.mode === 'multiple_choice' || (opts.mode === 'mixed' && rng() < 0.5);
  if (wantsChoice) {
    const mc = multipleChoice(card, highlights, opts, rng);
    if (mc) return mc;
  }
  return typing(card, highlights, opts, rng);
}
