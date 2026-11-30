import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { buttonClass } from '../../components/Button.tsx';
import { loadStudySettings, type StudySettings } from '../settings/studySettings.ts';
import { getScheduler } from './scheduler.ts';
import { buildStudyQueue, type StudyQueue } from './queue.ts';
import { StudySession } from './StudySession.tsx';
import type { CardScheduler } from '@julia-studyfox/core';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'missing' }
  | {
      status: 'ready';
      queue: StudyQueue;
      settings: StudySettings;
      scheduler: CardScheduler;
      title: string;
    };

export function StudyPage() {
  const { deckId } = useParams();
  const db = useDb();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    void (async () => {
      try {
        const deck = deckId ? await db.decks.get(deckId) : undefined;
        if (deckId && !deck) return !cancelled && setState({ status: 'missing' });
        const settings = await loadStudySettings(db);
        const [scheduler, queue] = await Promise.all([
          getScheduler(settings.desiredRetention),
          buildStudyQueue(db, {
            ...(deckId ? { deckId } : {}),
            newPerDay: settings.newPerDay,
            now: Date.now(),
          }),
        ]);
        if (!cancelled)
          setState({
            status: 'ready',
            queue,
            settings,
            scheduler,
            title: deck?.title ?? 'All decks',
          });
      } catch (e) {
        if (!cancelled)
          setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, deckId, attempt]);

  if (state.status === 'loading') return <p aria-busy="true">Preparing your session…</p>;
  if (state.status === 'error') {
    return (
      <p role="alert" className="text-red-600">
        Could not start the session: {state.message}
      </p>
    );
  }
  if (state.status === 'missing') {
    return (
      <p>
        That deck does not exist.{' '}
        <Link className="underline" to="/">
          Back to decks
        </Link>
      </p>
    );
  }

  if (state.queue.items.length === 0) {
    return (
      <div className="mx-auto max-w-lg text-center">
        <h1 className="mb-2 text-2xl font-semibold">All caught up</h1>
        <p className="mb-4 text-slate-600 dark:text-slate-400">
          {state.title}: nothing is due and there are no new cards left for today (limit{' '}
          {state.settings.newPerDay} a day). Come back later, or raise the limit in Settings.
        </p>
        <div className="flex justify-center gap-2">
          <Link to="/" className={buttonClass('primary')}>
            Back to decks
          </Link>
          <Link to="/settings" className={buttonClass()}>
            Settings
          </Link>
        </div>
      </div>
    );
  }

  return (
    <StudySession
      queue={state.queue}
      settings={state.settings}
      scheduler={state.scheduler}
      title={state.title}
      onExit={() => navigate(deckId ? `/decks/${deckId}` : '/')}
      onRestart={() => setAttempt((n) => n + 1)}
    />
  );
}
