import type { RatingValue } from '../schema/schedule.ts';

/** Lowercases, strips accents and punctuation, and collapses whitespace for lenient comparison. */
export function normalizeAnswer(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(
        (prev[j] as number) + 1,
        (cur[j - 1] as number) + 1,
        (prev[j - 1] as number) + cost,
      );
    }
    prev = cur;
  }
  return prev[b.length] as number;
}

export interface BlankGrade {
  correct: boolean;
  /** True when it matched after normalisation without needing typo tolerance. */
  exact: boolean;
}

/** One typo is forgiven for answers of at least this many characters. */
export const TYPO_MIN_LENGTH = 6;

export function gradeBlank(expected: string, typed: string): BlankGrade {
  const e = normalizeAnswer(expected);
  const t = normalizeAnswer(typed);
  if (e === t) return { correct: true, exact: true };
  if (e.length >= TYPO_MIN_LENGTH && editDistance(e, t) <= 1)
    return { correct: true, exact: false };
  return { correct: false, exact: false };
}

export interface TypingGrade {
  correct: boolean;
  exact: boolean;
  perBlank: BlankGrade[];
}

export function gradeTyping(expected: readonly string[], typed: readonly string[]): TypingGrade {
  const perBlank = expected.map((e, i) => gradeBlank(e, typed[i] ?? ''));
  return {
    correct: perBlank.every((g) => g.correct),
    exact: perBlank.every((g) => g.exact),
    perBlank,
  };
}

/** Wrong is Again, accepted-with-typo is Hard, exact is Good; Easy is only ever a manual choice. */
export function ratingForResult(result: { correct: boolean; exact: boolean }): RatingValue {
  if (!result.correct) return 1;
  return result.exact ? 3 : 2;
}

export function gradeTrueFalse(expected: boolean, answered: boolean): boolean {
  return expected === answered;
}

/** Right only when exactly the correct options were ticked. */
export function gradeMultiSelect(correct: readonly number[], chosen: readonly number[]): boolean {
  const want = new Set(correct);
  const got = new Set(chosen);
  return want.size === got.size && [...want].every((i) => got.has(i));
}

export interface PartialGrade {
  /** True only when every position or pair is right. */
  correct: boolean;
  right: number;
  total: number;
  perItem: boolean[];
}

function partial(perItem: boolean[]): PartialGrade {
  const right = perItem.filter(Boolean).length;
  return { correct: right === perItem.length, right, total: perItem.length, perItem };
}

/**
 * `arrangement[k]` is the index into `items` that the user put in position `k`. Items are compared by
 * text, so identical items are interchangeable.
 */
export function gradeOrder(
  solution: readonly string[],
  items: readonly string[],
  arrangement: readonly number[],
): PartialGrade {
  return partial(solution.map((expected, k) => items[arrangement[k] ?? -1] === expected));
}

/** `chosen[i]` is the index into `rights` picked for left item `i`, or `null` when left unanswered. */
export function gradeMatch(
  solution: readonly string[],
  rights: readonly string[],
  chosen: readonly (number | null)[],
): PartialGrade {
  return partial(
    solution.map((expected, i) => {
      const pick = chosen[i];
      return pick !== null && pick !== undefined && rights[pick] === expected;
    }),
  );
}

/** Everything right is Good, at least half is Hard, less is Again. */
export function ratingForScore(right: number, total: number): RatingValue {
  if (total <= 0 || right >= total) return 3;
  return right * 2 >= total ? 2 : 1;
}
