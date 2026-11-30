import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { buttonClass } from '../../components/Button.tsx';
import { loadStudySettings, type StudySettings } from '../settings/studySettings.ts';
import { getScheduler } from './scheduler.ts';
import { buildStudyQueue, type StudyQueue } from './queue.ts';
import { listDecks } from '../../db/repositories/decks.ts';
import { listFolders } from '../../db/repositories/folders.ts';
import { buildDeckTree, decksUnder } from '../decks/tree.ts';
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
      /** The deck's own title; absent when studying every deck. */
      title: string | undefined;
    };

export function StudyPage() {
  const { t } = useTranslation('study');
  const { deckId, folderId } = useParams();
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
        const folder = folderId
          ? buildDeckTree(await listFolders(db), await listDecks(db)).folders.get(folderId)
          : undefined;
        if (folderId && !folder) return !cancelled && setState({ status: 'missing' });
        const settings = await loadStudySettings(db);
        const [scheduler, queue] = await Promise.all([
          getScheduler(settings.desiredRetention),
          buildStudyQueue(db, {
            ...(deckId ? { deckId } : {}),
            ...(folder ? { deckIds: decksUnder(folder).map((d) => d.id) } : {}),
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
            title: deck?.title ?? folder?.title,
          });
      } catch (e) {
        if (!cancelled)
          setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, deckId, folderId, attempt]);

  const title = state.status === 'ready' ? (state.title ?? t('page.allDecks')) : '';

  if (state.status === 'loading') return <p aria-busy="true">{t('page.preparing')}</p>;
  if (state.status === 'error') {
    return (
      <p role="alert" className="text-red-600">
        {t('page.startError', { message: state.message })}
      </p>
    );
  }
  if (state.status === 'missing') {
    return (
      <p>
        {t('page.missing')}{' '}
        <Link className="underline" to="/">
          {t('page.backToDecks')}
        </Link>
      </p>
    );
  }

  if (state.queue.items.length === 0) {
    return (
      <div className="mx-auto max-w-lg text-center">
        <h1 className="mb-2 text-2xl font-semibold">{t('page.caughtUp.title')}</h1>
        <p className="mb-4 text-slate-600 dark:text-slate-400">
          {t('page.caughtUp.body', { title, limit: state.settings.newPerDay })}
        </p>
        <div className="flex justify-center gap-2">
          <Link to="/" className={buttonClass('primary')}>
            {t('page.backToDecks')}
          </Link>
          <Link to="/settings" className={buttonClass()}>
            {t('page.settings')}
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
      title={title}
      onExit={() => navigate(deckId ? `/decks/${deckId}` : folderId ? `/folders/${folderId}` : '/')}
      onRestart={() => setAttempt((n) => n + 1)}
    />
  );
}
