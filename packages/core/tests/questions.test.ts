import { describe, expect, it } from 'vitest';
import {
  blankCount,
  buildQuestion,
  gradeMatch,
  gradeMultiSelect,
  gradeOrder,
  gradeTyping,
  highlightPool,
  MAX_MATCH_PAIRS,
  normalizeAnswer,
  ratingForResult,
  ratingForScore,
  seededRng,
  type Question,
} from '../src/index.ts';
import { fill, match, multiSelect, order, qa, trueFalse } from './fixtures.ts';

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

  it('grades multi-select as an exact set', () => {
    expect(gradeMultiSelect([0, 2], [2, 0])).toBe(true);
    expect(gradeMultiSelect([0, 2], [0])).toBe(false);
    expect(gradeMultiSelect([0, 2], [0, 1, 2])).toBe(false);
  });

  it('scores order by position, comparing items by text', () => {
    const solution = ['a', 'b', 'c', 'a'];
    const items = ['c', 'a', 'a', 'b'];
    expect(gradeOrder(solution, items, [1, 3, 0, 2])).toMatchObject({ correct: true, right: 4 });
    expect(gradeOrder(solution, items, [2, 3, 0, 1])).toMatchObject({ correct: true, right: 4 });
    const swapped = gradeOrder(solution, items, [3, 1, 0, 2]);
    expect(swapped).toMatchObject({ correct: false, right: 2, total: 4 });
    expect(swapped.perItem).toEqual([false, false, true, true]);
  });

  it('scores match per pair and treats a missing choice as wrong', () => {
    const rights = ['x', 'y', 'z'];
    const grade = gradeMatch(['y', 'z', 'x'], rights, [1, null, 0]);
    expect(grade).toMatchObject({ correct: false, right: 2, total: 3 });
    expect(grade.perItem).toEqual([true, false, true]);
    expect(gradeMatch(['y', 'z', 'x'], rights, [1, 2, 0]).correct).toBe(true);
  });

  it('maps a score to Good, Hard or Again', () => {
    expect(ratingForScore(4, 4)).toBe(3);
    expect(ratingForScore(2, 4)).toBe(2);
    expect(ratingForScore(1, 4)).toBe(1);
    expect(ratingForScore(0, 3)).toBe(1);
  });
});

describe('native question kinds', () => {
  const rights = (q: Question) => (q.kind === 'match_pairs' ? q.rights : []);

  it('asks true/false cards directly and reveals the answer', () => {
    const q = buildQuestion({
      card: trueFalse('t', 'd', 'The sun is a star', true),
      mode: 'typing',
    });
    expect(q).toMatchObject({ kind: 'true_false', statement: 'The sun is a star', answer: true });
    expect(q.kind === 'true_false' && q.reveal).toBe('The sun is a star\n\n**True**');
  });

  it('shuffles multi-select options and tracks the right indices', () => {
    const card = multiSelect('m', 'd', 'Primes?', [
      ['2', true],
      ['4', false],
      ['5', true],
      ['9', false],
    ]);
    for (let seed = 0; seed < 20; seed++) {
      const q = buildQuestion({ card, mode: 'mixed', rng: seededRng(`m${seed}`) });
      if (q.kind !== 'multi_select') throw new Error(`unexpected ${q.kind}`);
      expect(q.options.filter((_, i) => q.correct.includes(i)).sort()).toEqual(['2', '5']);
      expect(q.reveal).toContain('- ✅ 2');
      expect(q.reveal).toContain('- ❌ 9');
    }
  });

  it('never presents an order question already in the right order', () => {
    const card = order('o', 'd', 'Sort', ['one', 'two', 'three']);
    for (let seed = 0; seed < 40; seed++) {
      const q = buildQuestion({ card, mode: 'multiple_choice', rng: seededRng(`o${seed}`) });
      if (q.kind !== 'order_items') throw new Error(`unexpected ${q.kind}`);
      expect(q.solution).toEqual(['one', 'two', 'three']);
      expect([...q.items].sort()).toEqual([...q.solution].sort());
      expect(q.items).not.toEqual(q.solution);
    }
  });

  it('never presents match pairs already lined up, and keeps the card order of the left side', () => {
    const card = match('p', 'd', [
      ['a', '1'],
      ['b', '2'],
      ['c', '3'],
    ]);
    for (let seed = 0; seed < 40; seed++) {
      const q = buildQuestion({ card, mode: 'typing', rng: seededRng(`p${seed}`) });
      if (q.kind !== 'match_pairs') throw new Error(`unexpected ${q.kind}`);
      expect(q.prompt).toBe('Match the pairs');
      expect(q.lefts).toEqual(['a', 'b', 'c']);
      expect(q.solution).toEqual(['1', '2', '3']);
      expect(q.rights).not.toEqual(q.solution);
    }
  });

  it('limits a large match card to a random subset of pairs', () => {
    const pairs = Array.from({ length: 12 }, (_, i): [string, string] => [`l${i}`, `r${i}`]);
    const q = buildQuestion({ card: match('big', 'd', pairs), mode: 'mixed', rng: seededRng('x') });
    expect(q.kind === 'match_pairs' && q.lefts).toHaveLength(MAX_MATCH_PAIRS);
    expect(rights(q)).toHaveLength(MAX_MATCH_PAIRS);
    expect(
      q.kind === 'match_pairs' && q.lefts.every((l, i) => q.solution[i] === l.replace('l', 'r')),
    ).toBe(true);
  });

  it('falls back to a flashcard in flashcards-only mode or when the card is too small', () => {
    const tf = trueFalse('t', 'd', 'Water is wet', true);
    expect(buildQuestion({ card: tf, mode: 'flashcard' }).kind).toBe('flashcard');
    const tooFew = [
      multiSelect('m1', 'd', 'Q', [['only', true]]),
      multiSelect('m2', 'd', 'Q', [
        ['a', false],
        ['b', false],
      ]),
      order('o1', 'd', 'Q', ['one']),
      order('o2', 'd', 'Q', ['same', 'same']),
      match('p1', 'd', [['a', '1']]),
      match('p2', 'd', [
        ['a', 'same'],
        ['b', 'same'],
      ]),
    ];
    for (const card of tooFew) {
      expect(buildQuestion({ card, mode: 'mixed' }).kind, card.id).toBe('flashcard');
    }
  });

  it('is deterministic for a given seed', () => {
    const card = match('p', 'd', [
      ['a', '1'],
      ['b', '2'],
      ['c', '3'],
    ]);
    const make = () => buildQuestion({ card, mode: 'mixed', rng: seededRng('fixed') });
    expect(make()).toEqual(make());
  });
});
