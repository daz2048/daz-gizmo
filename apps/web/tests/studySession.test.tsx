import {
  createScheduler,
  seededRng,
  type CardScheduler,
  type Question,
} from '@julia-studyfox/core';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import type { CardDraft } from '../src/db/repositories/cards.ts';
import type { AppDb } from '../src/db/dexie.ts';
import { buildStudyQueue } from '../src/features/study/queue.ts';
import { StudySession } from '../src/features/study/StudySession.tsx';
import type { StudySettings } from '../src/features/settings/studySettings.ts';
import { judge } from '../src/features/study/QuestionPanel.tsx';
import { ensureGemSeed } from '../src/features/gems/wallet.ts';
import { freshDb, NOW } from './helpers.ts';
import { renderWithApp } from './render.tsx';

let scheduler: CardScheduler;
beforeAll(async () => {
  scheduler = await createScheduler();
});

const settings = (questionMode: StudySettings['questionMode']): StudySettings => ({
  newPerDay: 20,
  questionMode,
  desiredRetention: 0.9,
});

async function startSession(questionMode: StudySettings['questionMode'], db: AppDb = freshDb()) {
  const deck = await createDeck(db, { title: 'Biology' });
  for (const [q, a] of [
    ['Powerhouse?', 'The ==mitochondria== makes energy'],
    ['Holds DNA?', 'The ==nucleus== holds DNA'],
  ] as const) {
    await createCard(db, deck.id, {
      type: 'qa',
      content: { question: { md: q }, answer: { md: a } },
    });
  }
  const queue = await buildStudyQueue(db, { now: NOW, newPerDay: 20 });
  const onExit = vi.fn();
  renderWithApp(
    <StudySession
      queue={queue}
      settings={settings(questionMode)}
      scheduler={scheduler}
      title="Biology"
      now={() => NOW}
      onExit={onExit}
    />,
    { db },
  );
  return { db, onExit };
}

const press = (key: string, init: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.body, { key, ...init });
const progress = () => screen.getByTestId('study-progress').textContent;

describe('StudySession keyboard flow (flashcards)', () => {
  it('flips with Space, rates with 1-4, requeues Again, and undoes with Ctrl+Z', async () => {
    const { db } = await startSession('flashcard');
    expect(progress()).toMatch(/^0 of 2/);

    press(' ');
    expect(screen.getByRole('group', { name: /how well/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Again/ }).textContent).toMatch(/1m/);

    press('3');
    await waitFor(() => expect(progress()).toMatch(/^1 of 2/));
    expect(await db.reviewLogs.count()).toBe(1);

    press(' ');
    press('1');
    await waitFor(() => expect(progress()).toMatch(/^2 of 3/));
    expect(await db.reviewLogs.count()).toBe(2);

    press('z', { ctrlKey: true });
    await waitFor(() => expect(progress()).toMatch(/^1 of 2/));
    expect(await db.reviewLogs.count()).toBe(1);
    expect(await db.schedule.count()).toBe(1);

    press(' ');
    press('4');
    await waitFor(() => expect(screen.getByTestId('session-summary')).toBeTruthy());
    expect(screen.getByTestId('session-summary').textContent).toMatch(/Answered2/);
    expect(await db.reviewLogs.count()).toBe(2);
  });

  it('ignores number keys until the card has been flipped', async () => {
    const { db } = await startSession('flashcard');
    press('3');
    await act(async () => {});
    expect(progress()).toMatch(/^0 of 2/);
    expect(await db.reviewLogs.count()).toBe(0);
  });

  it('Cmd+Z also undoes, and End session shows the summary', async () => {
    const { db } = await startSession('flashcard');
    press(' ');
    press('3');
    await waitFor(() => expect(progress()).toMatch(/^1 of 2/));
    press('z', { metaKey: true });
    await waitFor(() => expect(progress()).toMatch(/^0 of 2/));
    expect(await db.reviewLogs.count()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'End session' }));
    expect(screen.getByTestId('session-summary').textContent).toMatch(/Session ended/);
  });
});

describe('StudySession typing flow', () => {
  it('grades typed answers, shows the reveal with highlights, and continues with Enter', async () => {
    const { db } = await startSession('typing');
    const input = screen.getByLabelText('Fill in the blank');
    fireEvent.change(input, { target: { value: 'Mitochondria' } });
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));

    const feedback = await screen.findByTestId('feedback');
    expect(feedback.textContent).toMatch(/Correct/);
    expect(feedback.querySelector('mark.hl')?.textContent).toBe('mitochondria');
    expect((await db.reviewLogs.toArray())[0]).toMatchObject({
      questionKind: 'typing',
      rating: 3,
      correct: true,
    });

    press('Enter');
    await waitFor(() => expect(screen.queryByTestId('feedback')).toBeNull());
    expect(progress()).toMatch(/^1 of 2/);

    fireEvent.click(screen.getByRole('button', { name: /I don’t know/ }));
    expect((await screen.findByTestId('feedback')).textContent).toMatch(/Incorrect.*nucleus/);
    expect((await db.reviewLogs.toArray()).map((l) => l.rating).sort()).toEqual([1, 3]);
  });

  it('Ctrl+Z in an empty answer box undoes the previous answer, in a filled one it edits text', async () => {
    const { db } = await startSession('typing');
    fireEvent.change(screen.getByLabelText('Fill in the blank'), {
      target: { value: 'mitochondria' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    await screen.findByTestId('feedback');
    press('Enter');

    const input = screen.getByLabelText('Fill in the blank');
    fireEvent.change(input, { target: { value: 'half typed' } });
    fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
    await act(async () => {});
    expect(await db.reviewLogs.count()).toBe(1);

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
    await waitFor(async () => expect(await db.reviewLogs.count()).toBe(0));
    expect(progress()).toMatch(/^0 of 2/);
  });
});

describe('StudySession gems and hints', () => {
  it('earns a gem for a right first try; a hint shows letters, is used up and earns none', async () => {
    const db = freshDb();
    await ensureGemSeed(db, NOW);
    await db.gemLedger.add({ id: 'h', at: NOW, kind: 'purchase', gems: -75, item: 'hint', qty: 5 });
    await startSession('typing', db);
    fireEvent.change(screen.getByLabelText('Fill in the blank'), {
      target: { value: 'mitochondria' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect((await screen.findByTestId('gem-earned')).textContent).toBe('+1 gem');
    press('Enter');

    fireEvent.click(await screen.findByRole('button', { name: 'Hint (5 left)' }));
    expect((await screen.findByTestId('typing-hint')).textContent).toBe('Starts with “n”');
    await screen.findByRole('button', { name: 'Hint (4 left)' });
    fireEvent.change(screen.getByLabelText('Fill in the blank'), { target: { value: 'nucleus' } });
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect((await screen.findByTestId('feedback')).textContent).toMatch(/Correct/);
    expect(screen.queryByTestId('gem-earned')).toBeNull();
    expect((await db.reviewLogs.toArray()).filter((l) => l.hinted)).toHaveLength(1);
  });
});

describe('StudySession multiple choice', () => {
  it('rates a right choice Good and a wrong one Again, and answers with number keys', async () => {
    const { db } = await startSession('multiple_choice');
    const options = screen.getAllByRole('button').filter((b) => b.querySelector('kbd'));
    expect(options.length).toBeGreaterThanOrEqual(2);
    press('1');
    await screen.findByTestId('feedback');
    const [log] = await db.reviewLogs.toArray();
    expect(log).toMatchObject({ questionKind: 'multiple_choice' });
    expect([1, 3]).toContain(log?.rating);
    expect(log?.correct).toBe(log?.rating === 3);
  });
});

describe('judge', () => {
  it('maps typed results through core grading and choices to 3 or 1', () => {
    const typing: Question = {
      kind: 'typing',
      cardId: 'c',
      prompt: '',
      answers: ['mitochondria'],
      reveal: '',
    };
    expect(judge(typing, { kind: 'typing', typed: ['mitochondria'] })).toMatchObject({
      rating: 3,
      correct: true,
    });
    expect(judge(typing, { kind: 'typing', typed: ['mitochondrial'] })).toMatchObject({
      rating: 2,
      correct: true,
      exact: false,
    });
    expect(judge(typing, { kind: 'typing', typed: ['ribosome'] })).toMatchObject({
      rating: 1,
      correct: false,
    });
    const choice: Question = {
      kind: 'multiple_choice',
      cardId: 'c',
      prompt: '',
      options: ['a', 'b'],
      correctIndex: 1,
      reveal: '',
    };
    expect(judge(choice, { kind: 'multiple_choice', chosen: 1 })).toMatchObject({
      rating: 3,
      correct: true,
    });
    expect(judge(choice, { kind: 'multiple_choice', chosen: 0 })).toMatchObject({
      rating: 1,
      correct: false,
    });
    expect(() => judge(choice, { kind: 'typing', typed: [] })).toThrow();
  });

  it('rates order and match by the share right: all Good, half Hard, less Again', () => {
    const order: Question = {
      kind: 'order_items',
      cardId: 'c',
      prompt: '',
      items: ['b', 'a', 'd', 'c'],
      solution: ['a', 'b', 'c', 'd'],
      reveal: '',
    };
    expect(judge(order, { kind: 'order_items', arrangement: [1, 0, 3, 2] })).toMatchObject({
      rating: 3,
      correct: true,
    });
    expect(judge(order, { kind: 'order_items', arrangement: [0, 1, 3, 2] })).toMatchObject({
      rating: 2,
      correct: false,
      score: { right: 2, total: 4 },
    });
    expect(judge(order, { kind: 'order_items', arrangement: [0, 1, 2, 3] })).toMatchObject({
      rating: 1,
      correct: false,
      score: { right: 0, total: 4 },
    });

    const pairs: Question = {
      kind: 'match_pairs',
      cardId: 'c',
      prompt: '',
      lefts: ['1', '2'],
      rights: ['y', 'x'],
      solution: ['x', 'y'],
      reveal: '',
    };
    expect(judge(pairs, { kind: 'match_pairs', chosen: [1, 0] }).rating).toBe(3);
    expect(judge(pairs, { kind: 'match_pairs', chosen: [1, null] })).toMatchObject({
      rating: 2,
      correct: false,
    });
    expect(judge(pairs, { kind: 'match_pairs', chosen: [null, null] }).rating).toBe(1);
  });
});

async function startWithCards(
  drafts: CardDraft[],
  questionMode: StudySettings['questionMode'],
  db: AppDb = freshDb(),
) {
  const deck = await createDeck(db, { title: 'Mixed' });
  for (const draft of drafts) await createCard(db, deck.id, draft);
  const queue = await buildStudyQueue(db, { now: NOW, newPerDay: 20 });
  renderWithApp(
    <StudySession
      queue={queue}
      settings={settings(questionMode)}
      scheduler={scheduler}
      title="Mixed"
      now={() => NOW}
      rng={seededRng('study')}
      onExit={vi.fn()}
    />,
    { db },
  );
  return db;
}

const rich = (md: string) => ({ md });
const kindOnScreen = () =>
  document.querySelector('[data-question-kind]')?.getAttribute('data-question-kind');
const lastLog = async (db: AppDb) => (await db.reviewLogs.toArray()).at(-1);

describe('StudySession true/false and multi-select', () => {
  const tf = (answer: boolean): CardDraft => ({
    type: 'true_false',
    content: { statement: rich('The Sun is a star'), answer },
  });

  it('answers true/false with T or F and logs the kind', async () => {
    const db = await startWithCards([tf(true)], 'mixed');
    expect(kindOnScreen()).toBe('true_false');
    press('t');
    expect((await screen.findByTestId('feedback')).textContent).toMatch(/Correct/);
    expect(await lastLog(db)).toMatchObject({
      questionKind: 'true_false',
      rating: 3,
      correct: true,
    });
  });

  it('marks the wrong answer Again and says what was true', async () => {
    const db = await startWithCards([tf(true)], 'typing');
    press('f');
    const feedback = await screen.findByTestId('feedback');
    expect(feedback.textContent).toMatch(/Incorrect/);
    expect(feedback.textContent).toMatch(/The statement is true/);
    expect(await lastLog(db)).toMatchObject({ rating: 1, correct: false });
  });

  it('keeps true/false cards as flip cards in flashcards-only mode', async () => {
    await startWithCards([tf(true)], 'flashcard');
    expect(kindOnScreen()).toBe('flashcard');
  });

  const planets: CardDraft = {
    type: 'multi_select',
    content: {
      question: rich('Which are gas giants?'),
      options: [
        { text: rich('Jupiter'), correct: true },
        { text: rich('Mars'), correct: false },
        { text: rich('Saturn'), correct: true },
        { text: rich('Venus'), correct: false },
      ],
    },
  };

  it('needs exactly the right set: ticking with keys, checking with Enter', async () => {
    const db = await startWithCards([planets], 'mixed');
    expect(kindOnScreen()).toBe('multi_select');
    const check = screen.getByRole('button', { name: /Check/ }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: /Jupiter/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Saturn/ }));
    expect(check.disabled).toBe(false);
    press('Enter');
    expect((await screen.findByTestId('feedback')).textContent).toMatch(/Correct/);
    expect(await lastLog(db)).toMatchObject({ questionKind: 'multi_select', rating: 3 });
  });

  it('is wrong when one right option is missing, and "I don’t know" counts as Again', async () => {
    const db = await startWithCards([planets], 'mixed');
    fireEvent.click(screen.getByRole('checkbox', { name: /Jupiter/ }));
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    const feedback = await screen.findByTestId('feedback');
    expect(feedback.textContent).toMatch(/Incorrect/);
    expect(feedback.textContent).toMatch(/You selected 1 of 4/);
    expect(await lastLog(db)).toMatchObject({ rating: 1, correct: false });
  });
});

describe('StudySession order and match', () => {
  const sequence: CardDraft = {
    type: 'order_items',
    content: {
      prompt: rich('Planets from the Sun'),
      items: ['Mercury', 'Venus', 'Earth', 'Mars'].map(rich),
    },
  };

  const shown = () =>
    within(screen.getByRole('list', { name: 'Items in your order' }))
      .getAllByRole('listitem')
      .map((li) => li.querySelector('p')?.textContent);

  /** Reorders with the up buttons until the list reads as `target`. */
  function arrange(target: string[]) {
    target.forEach((text, position) => {
      let at = shown().indexOf(text);
      while (at > position) {
        fireEvent.click(screen.getByRole('button', { name: `Move item ${at + 1} up` }));
        at--;
      }
    });
    expect(shown()).toEqual(target);
  }

  it('is Good when the order is right', async () => {
    const db = await startWithCards([sequence], 'mixed');
    expect(kindOnScreen()).toBe('order_items');
    expect(shown()).not.toEqual(['Mercury', 'Venus', 'Earth', 'Mars']);
    arrange(['Mercury', 'Venus', 'Earth', 'Mars']);
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect((await screen.findByTestId('feedback')).textContent).toMatch(/Correct/);
    expect(await lastLog(db)).toMatchObject({ questionKind: 'order_items', rating: 3 });
  });

  it('is Hard with a "partly correct" result when half the items are in place', async () => {
    const db = await startWithCards([sequence], 'mixed');
    arrange(['Venus', 'Mercury', 'Earth', 'Mars']);
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    const feedback = await screen.findByTestId('feedback');
    expect(feedback.textContent).toMatch(/Partly correct/);
    expect(feedback.textContent).toMatch(/2 of 4 in the right place/);
    expect(await lastLog(db)).toMatchObject({ rating: 2, correct: false });
  });

  it('matches pairs with selects and is Good when all are right', async () => {
    const pairs: CardDraft = {
      type: 'match_pairs',
      content: {
        prompt: rich('Capital cities'),
        pairs: [
          { left: rich('France'), right: rich('Paris') },
          { left: rich('Spain'), right: rich('Madrid') },
          { left: rich('Italy'), right: rich('Rome') },
        ],
      },
    };
    const db = await startWithCards([pairs], 'multiple_choice');
    expect(kindOnScreen()).toBe('match_pairs');
    const selects = screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect(selects).toHaveLength(3);
    const answers = ['Paris', 'Madrid', 'Rome'];
    selects.forEach((select, i) => {
      const option = [...select.options].find((o) => o.textContent === answers[i])!;
      fireEvent.change(select, { target: { value: option.value } });
    });
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    expect((await screen.findByTestId('feedback')).textContent).toMatch(/Correct/);
    expect(await lastLog(db)).toMatchObject({ questionKind: 'match_pairs', rating: 3 });
  });

  it('counts a pair left unanswered as wrong', async () => {
    const pairs: CardDraft = {
      type: 'match_pairs',
      content: {
        pairs: [
          { left: rich('France'), right: rich('Paris') },
          { left: rich('Spain'), right: rich('Madrid') },
        ],
      },
    };
    const db = await startWithCards([pairs], 'mixed');
    const [first] = screen.getAllByRole('combobox') as HTMLSelectElement[];
    const paris = [...first!.options].find((o) => o.textContent === 'Paris')!;
    fireEvent.change(first!, { target: { value: paris.value } });
    fireEvent.click(screen.getByRole('button', { name: /Check/ }));
    const feedback = await screen.findByTestId('feedback');
    expect(feedback.textContent).toMatch(/Partly correct/);
    expect(feedback.textContent).toMatch(/1 of 2 pairs matched/);
    expect(await lastLog(db)).toMatchObject({ rating: 2, correct: false });
  });
});

describe('StudySession style switch', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: /Style/ }));
  const choose = (value: string) =>
    fireEvent.change(screen.getByLabelText('Question style'), { target: { value } });

  it('rebuilds the question on screen in the chosen style, for this session only', async () => {
    const { db } = await startSession('flashcard');
    expect(kindOnScreen()).toBe('flashcard');
    open();
    choose('typing');
    expect(kindOnScreen()).toBe('typing');
    expect(screen.getByLabelText('Fill in the blank')).toBeTruthy();
    // the saved default is untouched
    expect(await db.settings.count()).toBe(0);
  });

  it('leaves a question that has been answered alone and applies to the next one', async () => {
    await startSession('typing');
    fireEvent.click(screen.getByRole('button', { name: /I don’t know/ }));
    const feedback = await screen.findByTestId('feedback');
    open();
    choose('flashcard');
    expect(screen.getByTestId('feedback')).toBe(feedback);
    press('Enter');
    await waitFor(() => expect(kindOnScreen()).toBe('flashcard'));
  });

  it('closes on Escape and returns focus to the Style button', async () => {
    await startSession('flashcard');
    open();
    const style = screen.getByRole('button', { name: /Style/ });
    expect(style.getAttribute('aria-expanded')).toBe('true');
    press('Escape');
    expect(style.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByLabelText('Question style')).toBeNull();
    expect(document.activeElement).toBe(style);
  });
});
