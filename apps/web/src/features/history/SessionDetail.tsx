import { cardFace } from '@julia-studyfox/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Badge } from '../../components/Field.tsx';
import { BackIcon } from '../../components/icons.tsx';
import { formatInterval, formatSeconds } from '../../lib/format.ts';
import { dayKey } from '../../lib/time.ts';
import { HighlightedSnippet } from '../cards/HighlightedSnippet.tsx';
import { CardHistoryDialog, RATING_KEYS } from './CardHistory.tsx';
import {
  cardLabel,
  formatClock,
  formatDay,
  formatDuration,
  formatPercent,
  useDeckDirectory,
} from './format.ts';
import { useRestudy } from './restudy.ts';
import { loadSessionAt } from './sessions.ts';

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-xl font-semibold">{value}</dd>
    </div>
  );
}

/** One session, answer by answer: what was asked, how it went, how long it took and when the card comes back. */
export function SessionDetailPage() {
  const { t } = useTranslation(['history', 'study']);
  const { sessionKey = '' } = useParams();
  const db = useDb();
  const decks = useDeckDirectory();
  const restudy = useRestudy();
  const [historyOf, setHistoryOf] = useState<string | null>(null);
  const at = /^\d+$/.test(sessionKey) ? Number(sessionKey) : NaN;

  const data = useLiveQuery(async () => {
    if (!Number.isFinite(at)) return { session: null, cards: new Map() };
    const session = await loadSessionAt(db, at);
    const cards = new Map(
      session
        ? (await db.cards.bulkGet(session.cardIds))
            .filter((c) => c !== undefined)
            .map((c) => [c.id, c])
        : [],
    );
    return { session, cards };
  }, [db, at]);

  const back = (
    <Link
      to="/history"
      className="inline-flex items-center gap-1 text-sm font-semibold underline pointer-coarse:min-h-11"
    >
      <BackIcon size={16} />
      {t('detail.back')}
    </Link>
  );

  if (!data || !decks) return <p aria-busy="true">{t('timeline.loading')}</p>;
  const { session, cards } = data;
  if (!session) {
    return (
      <div className="space-y-3">
        {back}
        <p>{t('detail.missing')}</p>
      </div>
    );
  }

  const date = formatDay(dayKey(session.start));
  const seen = new Set<string>();

  return (
    <div className="space-y-5">
      {back}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('detail.title', { date })}</h1>
          <p className="text-slate-600 dark:text-slate-400">
            {t('session.timeRange', {
              start: formatClock(session.start),
              end: formatClock(session.end),
            })}
          </p>
        </div>
        {session.mistakes.length > 0 && (
          <Button
            variant="primary"
            onClick={() => restudy(session.mistakes, t('detail.restudyTitle', { date }))}
          >
            {t('detail.restudy', { count: session.mistakes.length })}
          </Button>
        )}
      </header>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="session-stats">
        <Stat label={t('totals.answers')} value={String(session.answers.length)} />
        <Stat label={t('totals.accuracy')} value={formatPercent(session.accuracy)} />
        <Stat label={t('totals.cards')} value={String(session.cardIds.length)} />
        <Stat label={t('totals.time')} value={formatDuration(session.activeMs)} />
      </dl>

      <section aria-labelledby="session-decks">
        <h2 id="session-decks" className="mb-2 text-sm font-semibold">
          {t('detail.decks')}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {session.decks.map((d) => (
            <li
              key={d.deckId}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="font-semibold">{decks.title(d.deckId)}</span>{' '}
              <span className="text-slate-600 dark:text-slate-400">
                {t('detail.deckLine', {
                  answers: d.answers,
                  accuracy: formatPercent(d.correct / d.answers),
                })}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="session-answers">
        <h2 id="session-answers" className="mb-2 text-sm font-semibold">
          {t('detail.answers')}
        </h2>
        <ol className="space-y-2" data-testid="session-answers">
          {session.answers.map((log, i) => {
            const card = cards.get(log.cardId);
            const front = card ? cardFace(card).front : null;
            const repeat = seen.has(log.cardId);
            seen.add(log.cardId);
            return (
              <li
                key={log.id}
                data-testid="session-answer"
                data-correct={log.correct}
                className={`flex flex-wrap items-start gap-3 rounded-xl border bg-white p-3 dark:bg-slate-900 ${
                  log.correct
                    ? 'border-slate-200 dark:border-slate-800'
                    : 'border-red-300 dark:border-red-900'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold text-white ${
                    log.correct ? 'bg-emerald-600' : 'bg-red-600'
                  }`}
                >
                  {log.correct ? '✓' : '✗'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    <span className="sr-only">{i + 1}. </span>
                    {front !== null ? (
                      <HighlightedSnippet md={front} max={140} />
                    ) : (
                      t('deleted.card')
                    )}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                    <span
                      className={
                        log.correct
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }
                    >
                      {log.correct ? t('detail.correct') : t('detail.wrong')} ·{' '}
                      {t(`study:ratings.${RATING_KEYS[log.rating]}`)}
                    </span>
                    <span>{t(`kinds.${log.questionKind}`)}</span>
                    <span>{decks.title(log.deckId)}</span>
                    <span>{t('detail.took', { seconds: formatSeconds(log.durationMs) })}</span>
                    <span>
                      {t('detail.nextIn', { interval: formatInterval(log.due - log.reviewedAt) })}
                    </span>
                    {repeat && <Badge>{t('detail.retry')}</Badge>}
                  </div>
                </div>
                {card && (
                  <Button size="sm" variant="ghost" onClick={() => setHistoryOf(card.id)}>
                    {t('detail.cardHistory')}
                    <span className="sr-only">
                      {' '}
                      {t('detail.cardSuffix', { label: cardLabel(front ?? '') })}
                    </span>
                  </Button>
                )}
              </li>
            );
          })}
        </ol>
      </section>
      {historyOf && <CardHistoryDialog cardId={historyOf} onClose={() => setHistoryOf(null)} />}
    </div>
  );
}
