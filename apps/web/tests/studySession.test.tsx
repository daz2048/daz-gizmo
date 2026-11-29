import { createScheduler, type CardScheduler, type Question } from '@daz-gizmo/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import type { AppDb } from '../src/db/dexie.ts';
import { buildStudyQueue } from '../src/features/study/queue.ts';
import { StudySession } from '../src/features/study/StudySession.tsx';
import type { StudySettings } from '../src/features/settings/studySettings.ts';
import { judge } from '../src/features/study/QuestionPanel.tsx';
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
});
