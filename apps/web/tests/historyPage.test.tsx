import { fireEvent, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { createCard, createDeck } from '../src/db/index.ts';
import type { AppDb } from '../src/db/dexie.ts';
import { HistoryPage } from '../src/features/history/HistoryPage.tsx';
import { SessionDetailPage } from '../src/features/history/SessionDetail.tsx';
import { StudyPage } from '../src/features/study/StudyPage.tsx';
import { renderWithApp } from './render.tsx';
import { freshDb, reviewLog } from './helpers.ts';

const MIN = 60_000;

function renderHistory(db: AppDb | undefined, route = '/history') {
  return renderWithApp(
    <Routes>
      <Route path="/history" element={<HistoryPage />} />
      <Route path="/history/trouble" element={<HistoryPage view="trouble" />} />
      <Route path="/history/session/:sessionKey" element={<SessionDetailPage />} />
      <Route path="/study/cards" element={<StudyPage restudy />} />
    </Routes>,
    { ...(db ? { db } : {}), route },
  );
}

/** Two decks; this morning one session over both with a miss, and two days ago one perfect session. */
async function seed(db: AppDb) {
  const bio = await createDeck(db, { title: 'Biology' });
  const chem = await createDeck(db, { title: 'Chemistry' });
  const card = (deckId: string, q: string) =>
    createCard(db, deckId, {
      type: 'qa',
      content: { question: { md: q }, answer: { md: '==yes==' } },
    });
  const cell = await card(bio.id, 'What is a cell?');
  const atom = await card(chem.id, 'What is an atom?');
  const today = new Date();
  today.setHours(9, 0, 0, 0);
  const t0 = today.getTime();
  const twoDaysAgo = t0 - 2 * 86_400_000;
  await db.reviewLogs.bulkAdd([
    reviewLog('a1', cell.id, bio.id, { reviewedAt: t0, state: 2 }),
    reviewLog('a2', atom.id, chem.id, {
      reviewedAt: t0 + MIN,
      correct: false,
      rating: 1,
      state: 2,
    }),
    reviewLog('a3', atom.id, chem.id, {
      reviewedAt: t0 + 2 * MIN,
      correct: false,
      rating: 1,
      state: 1,
    }),
    reviewLog('b1', cell.id, bio.id, { reviewedAt: twoDaysAgo }),
  ]);
  return { bio, chem, cell, atom, t0 };
}

describe('<HistoryPage>', () => {
  it('invites you to study when there is no history yet', async () => {
    renderHistory(undefined);
    expect(await screen.findByRole('heading', { name: 'No study sessions yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Start studying' }).getAttribute('href')).toBe(
      '/study',
    );
  });

  it('lists sessions by day with totals, and narrows them to one deck', async () => {
    const db = freshDb();
    const { chem } = await seed(db);
    renderHistory(db);
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeTruthy();
    const sessions = await screen.findAllByTestId('history-session');
    expect(sessions).toHaveLength(2);
    expect(within(sessions[0]!).getByText('Biology')).toBeTruthy();
    expect(within(sessions[0]!).getByText('Chemistry')).toBeTruthy();
    expect(within(sessions[0]!).getByText('1 to restudy')).toBeTruthy();
    expect(within(sessions[1]!).getByText('All correct')).toBeTruthy();
    const totals = screen.getByTestId('history-totals');
    expect(within(totals).getByText('4')).toBeTruthy();
    expect(within(totals).getByText('50%')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Deck or folder'), { target: { value: chem.id } });
    expect(await screen.findAllByTestId('history-session')).toHaveLength(1);
    expect(within(screen.getByTestId('history-totals')).getByText('0%')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Only sessions with mistakes'));
    fireEvent.change(screen.getByLabelText('Deck or folder'), { target: { value: '' } });
    expect(await screen.findAllByTestId('history-session')).toHaveLength(1);
  });

  it('opens a session answer by answer and restudies its mistakes', async () => {
    const db = freshDb();
    const { t0 } = await seed(db);
    renderHistory(db, `/history/session/${t0}`);
    const answers = await screen.findAllByTestId('session-answer');
    expect(answers.map((a) => a.dataset['correct'])).toEqual(['true', 'false', 'false']);
    expect(within(answers[2]!).getByText('Repeat')).toBeTruthy();
    expect(within(answers[1]!).getByText(/Wrong · Again/)).toBeTruthy();

    fireEvent.click(within(answers[1]!).getByRole('button', { name: /^History/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Card history' });
    const reviews = await within(dialog).findByTestId('card-reviews');
    expect(within(reviews).getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

    fireEvent.click(screen.getByRole('button', { name: 'Restudy 1 mistake' }));
    await screen.findByRole('button', { name: 'End session' });
    expect(screen.getByText(/Mistakes from the session on/)).toBeTruthy();
    expect(screen.getByText('What is an atom?')).toBeTruthy();
  });

  it('says so when a session is not in the history', async () => {
    renderHistory(undefined, '/history/session/123');
    expect(await screen.findByText('That session is not in your history.')).toBeTruthy();
  });

  it('shows the cards missed most, with a button to study them', async () => {
    const db = freshDb();
    await seed(db);
    renderHistory(db, '/history/trouble');
    const rows = await screen.findAllByTestId('trouble-card');
    expect(rows).toHaveLength(1);
    expect(within(rows[0]!).getByText('What is an atom?')).toBeTruthy();
    expect(within(rows[0]!).getByText('Missed 2 of 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Study this card' }));
    await screen.findByRole('button', { name: 'End session' });
    expect(screen.getByText('What is an atom?')).toBeTruthy();
  });
});
