import type { Question } from '@julia-studyfox/core';

/**
 * How many hints a question can take before the answer would be given away. True/false has none
 * (a hint would be the answer) and flashcards are self-marked.
 */
export function maxHints(question: Question): number {
  switch (question.kind) {
    case 'typing':
      return Math.max(0, Math.max(...question.answers.map((a) => [...a].length)) - 1);
    case 'multiple_choice':
      return Math.max(0, question.options.length - 2);
    case 'multi_select':
      return Math.max(0, question.options.length - question.correct.length - 1);
    case 'order_items':
      return Math.max(0, question.items.length - 1);
    case 'match_pairs':
      return Math.max(0, question.lefts.length - 1);
    default:
      return 0;
  }
}

/** The first `level` letters of an answer, as shown under its blank. */
export const typingHint = (answer: string, level: number) => [...answer].slice(0, level).join('');

/** Option indices struck out by `level` hints: wrong options, in display order. */
export function eliminatedOptions(question: Question, level: number): Set<number> {
  let right: Set<number>;
  if (question.kind === 'multiple_choice') right = new Set([question.correctIndex]);
  else if (question.kind === 'multi_select') right = new Set(question.correct);
  else return new Set();
  const wrong = question.options.map((_, i) => i).filter((i) => !right.has(i));
  return new Set(wrong.slice(0, Math.max(0, level)));
}
