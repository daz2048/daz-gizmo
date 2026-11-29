import { describe, expect, it } from 'vitest';
import {
  blankCount,
  buildQuestion,
  gradeTyping,
  highlightPool,
  normalizeAnswer,
  ratingForResult,
  seededRng,
} from '../src/index.ts';
import { fill, qa } from './fixtures.ts';

const cards = [
  fill('c1', 'd', 'The ==nucleus== holds ==DNA=='),
  fill('c2', 'd', '==Ribosomes== make ==proteins=='),
  qa('c3', 'd', 'Powerhouse?', 'The ==mitochondria== makes ATP'),
  qa('c4', 'd', 'No highlights here', 'plain answer'),
];

describe('buildQuestion', () => {
  const pool = highlightPool(cards);

  it('falls back to a flashcard when there is nothing to blank', () => {
    const q = buildQuestion({ card: cards[3]!, mode: 'typing' });
    expect(q).toMatchObject({
      kind: 'flashcard',
      front: 'No highlights here',
      back: 'plain answer',
    });
  });

  it('blanks one highlight for a new card and every highlight for a mature one', () => {
    const fresh = buildQuestion({ card: cards[0]!, mode: 'typing', rng: seededRng('a') });
    expect(fresh.kind === 'typing' && fresh.answers).toHaveLength(1);
    const mature = buildQuestion({
      card: cards[0]!,
      mode: 'typing',
      schedule: { reps: 6, stability: 40 },
    });
    expect(mature.kind === 'typing' && mature.answers).toEqual(['nucleus', 'DNA']);
    expect(mature.kind === 'typing' && mature.prompt).toBe('The […] holds […]');
  });

  it('includes the question text before the blanked answer for qa cards', () => {
    const q = buildQuestion({ card: cards[2]!, mode: 'typing' });
    expect(q.kind === 'typing' && q.prompt).toBe('Powerhouse?\n\nThe […] makes ATP');
  });

  it('builds multiple choice with the right answer among distinct distractors', () => {
    for (let seed = 0; seed < 25; seed++) {
      const q = buildQuestion({
        card: cards[0]!,
        mode: 'multiple_choice',
        distractorPool: pool,
        rng: seededRng(`s${seed}`),
      });
      expect(q.kind).toBe('multiple_choice');
      if (q.kind !== 'multiple_choice') return;
      expect(q.options.length).toBeGreaterThanOrEqual(2);
      expect(q.options.length).toBeLessThanOrEqual(4);
      expect(new Set(q.options.map(normalizeAnswer)).size).toBe(q.options.length);
      const answer = q.options[q.correctIndex]!;
      expect(['nucleus', 'DNA']).toContain(answer);
      // the card's own other highlight must never appear as a wrong option
      expect(q.options.filter((o) => ['nucleus', 'DNA'].includes(o))).toEqual([answer]);
    }
  });

  it('degrades multiple choice to typing when there are no distractors', () => {
    const q = buildQuestion({ card: cards[0]!, mode: 'multiple_choice', distractorPool: [] });
    expect(q.kind).toBe('typing');
  });

  it('is deterministic for a given seed', () => {
    const make = () =>
      buildQuestion({
        card: cards[1]!,
        mode: 'mixed',
        distractorPool: pool,
        rng: seededRng('fixed'),
      });
    expect(make()).toEqual(make());
  });
});

describe('blankCount', () => {
  it('grows with stability and is capped by the highlight count', () => {
    expect(blankCount(0, undefined)).toBe(0);
    expect(blankCount(4, undefined)).toBe(1);
    expect(blankCount(4, { reps: 2, stability: 5 })).toBe(1);
    expect(blankCount(4, { reps: 3, stability: 12 })).toBe(3);
    expect(blankCount(4, { reps: 9, stability: 200 })).toBe(4);
  });
});

describe('grading', () => {
  it('normalises case, accents and punctuation', () => {
    expect(normalizeAnswer('  Café, au-LAIT! ')).toBe('cafe au lait');
  });

  it('accepts one typo only on longer answers and maps results to ratings', () => {
    const exact = gradeTyping(['mitochondria'], ['Mitochondria']);
    expect(ratingForResult(exact)).toBe(3);

    const oneTypo = gradeTyping(['mitochondria'], ['mitochondrib']);
    expect(oneTypo).toMatchObject({ correct: true, exact: false });
    expect(ratingForResult(oneTypo)).toBe(2);

    expect(gradeTyping(['mitochondria'], ['mitochondxxx']).correct).toBe(false);

    const short = gradeTyping(['cat'], ['cut']);
    expect(short.correct).toBe(false);
    expect(ratingForResult(short)).toBe(1);
  });

  it('requires every blank to be right', () => {
    expect(gradeTyping(['a', 'b'], ['a', 'x']).correct).toBe(false);
    expect(gradeTyping(['a', 'b'], ['a']).correct).toBe(false);
  });
});
