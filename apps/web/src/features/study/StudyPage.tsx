import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { buttonClass } from '../../components/Button.tsx';
import { loadStudySettings, type StudySettings } from '../settings/studySettings.ts';
import { getScheduler } from './scheduler.ts';
import { buildCardListQueue, buildStudyQueue, type StudyQueue } from './queue.ts';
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

/** What `/study/cards` expects in the router state: the cards to restudy and where they came from. */
export interface RestudyState {
  cardIds: string[];
  title: string;
  /** Where "End session" goes back to. */
  returnTo?: string;
}

const isRestudyState = (value: unknown): value is RestudyState =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as RestudyState).cardIds) &&
  typeof (value as RestudyState).title === 'string';

/** `restudy` studies the card list passed in the router state (from history) instead of what is due. */
export function StudyPage({ restudy = false }: { restudy?: boolean }) {
  const { t } = useTranslation('study');
  const { deckId, folderId } = useParams();
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();
  const restudyState = restudy && isRestudyState(location.state) ? location.state : undefined;
  const restudyIds = restudyState?.cardIds.join(',');
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    void (async () => {
      try {
        if (restudy) {
          const ids = restudyIds ? restudyIds.split(',') : [];
          const [settings, queue] = await Promise.all([
            loadStudySettings(db),
            buildCardListQueue(db, ids),
          ]);
          const scheduler = await getScheduler(settings.desiredRetention);
          if (!cancelled)
            setState({ status: 'ready', queue, settings, scheduler, title: restudyState?.title });
          return;
        }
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
    // `restudyState` is read only for its title, which comes with the same ids.
  }, [db, deckId, folderId, attempt, restudy, restudyIds]);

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

  if (state.queue.items.length === 0 && restudy) {
    return (
      <div className="mx-auto max-w-lg text-center">
        <h1 className="mb-2 text-2xl font-semibold">{t('page.restudyEmpty.title')}</h1>
        <p className="mb-4 text-slate-600 dark:text-slate-400">{t('page.restudyEmpty.body')}</p>
        <Link to={restudyState?.returnTo ?? '/history'} className={buttonClass('primary')}>
          {t('page.backToHistory')}
        </Link>
      </div>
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
      onExit={() =>
        navigate(
          restudy
            ? (restudyState?.returnTo ?? '/history')
            : deckId
              ? `/decks/${deckId}`
              : folderId
                ? `/folders/${folderId}`
                : '/',
        )
      }
      {...(restudy
        ? { exitLabel: t('page.backToHistory') }
        : { onRestart: () => setAttempt((n) => n + 1) })}
    />
  );
}
