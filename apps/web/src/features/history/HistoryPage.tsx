import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useSearchParams } from 'react-router-dom';
import { Button, buttonClass } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Badge } from '../../components/Field.tsx';
import { HistoryIcon } from '../../components/icons.tsx';
import { useTick } from '../../lib/hooks.ts';
import { addDays, dayKey, startOfDay } from '../../lib/time.ts';
import {
  deckFilterIds,
  formatClock,
  formatDay,
  formatDuration,
  formatPercent,
  useDeckDirectory,
  type DeckDirectory,
} from './format.ts';
import { DeckPicker, selectClass } from './DeckPicker.tsx';
import { InsightsStrip } from './Insights.tsx';
import { useRestudy } from './restudy.ts';
import {
  groupByDay,
  latestAnswerBefore,
  loadSessions,
  mistakesOf,
  narrowSession,
  totals,
  type StudySessionRecord,
} from './sessions.ts';
import { TroubleCards } from './TroubleCards.tsx';
import { YearCalendar } from './YearCalendar.tsx';

const RANGES = ['7', '30', '90', 'all'] as const;
type Range = (typeof RANGES)[number];
const isRange = (v: string | null): v is Range => RANGES.includes(v as Range);
const DAY_PARAM = /^\d{4}-\d{2}-\d{2}$/;

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center rounded-full px-4 py-1.5 text-sm font-semibold pointer-coarse:min-h-11 ${
    isActive
      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
  }`;

/** Past study sessions (derived from the review log), with filters, a year calendar, insights and trouble cards. */
export function HistoryPage({ view = 'sessions' }: { view?: 'sessions' | 'trouble' }) {
  const { t } = useTranslation('history');
  const decks = useDeckDirectory();
  const [params] = useSearchParams();
  const deck = params.get('deck');
  const keep = deck ? `?deck=${encodeURIComponent(deck)}` : '';
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <span className="grid size-12 place-items-center rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
          <HistoryIcon size={26} />
        </span>
        <div>
          <h1 className="text-2xl font-semibold">{t('title')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('intro')}</p>
        </div>
      </header>
      <nav aria-label={t('tabs.label')} className="flex gap-2">
        <NavLink to={`/history${keep}`} end className={tabClass}>
          {t('tabs.sessions')}
        </NavLink>
        <NavLink to={`/history/trouble${keep}`} className={tabClass}>
          {t('tabs.trouble')}
        </NavLink>
      </nav>
      {!decks ? (
        <p aria-busy="true">{t('timeline.loading')}</p>
      ) : view === 'trouble' ? (
        <TroubleCards decks={decks} />
      ) : (
        <SessionsView decks={decks} />
      )}
    </div>
  );
}

function SessionsView({ decks }: { decks: DeckDirectory }) {
  const { t } = useTranslation('history');
  const db = useDb();
  const restudy = useRestudy();
  const tick = useTick(60_000);
  const [params, setParams] = useSearchParams();
  const rangeParam = params.get('range');
  const range: Range = isRange(rangeParam) ? rangeParam : '30';
  const dayParam = params.get('day');
  const day = dayParam && DAY_PARAM.test(dayParam) ? dayParam : null;
  const onlyMistakes = params.get('mistakes') === '1';
  const deck = params.get('deck');

  // Re-reads the clock every minute so Today and the period's start stay right.
  const now = useMemo(() => Date.now(), [tick]);
  const today = dayKey(now);
  const [olderFrom, setOlderFrom] = useState<number | null>(null);
  useEffect(() => setOlderFrom(null), [range, day]);

  const [from, to] = day
    ? [startOfDay(day), startOfDay(addDays(day, 1))]
    : range === 'all'
      ? [0, Number.MAX_SAFE_INTEGER]
      : [olderFrom ?? startOfDay(addDays(today, -(Number(range) - 1))), Number.MAX_SAFE_INTEGER];

  const data = useLiveQuery(async () => {
    const sessions = await loadSessions(db, from, to);
    const oldest = Math.min(from, ...sessions.map((s) => s.answers[0]?.reviewedAt ?? from));
    const [older, anyHistory] = await Promise.all([
      day || range === 'all' ? null : latestAnswerBefore(db, oldest),
      db.reviewLogs.count().then((n) => n > 0),
    ]);
    return { sessions, older, anyHistory };
  }, [db, from, to, day, range]);

  const shown = useMemo(() => {
    if (!data) return [];
    const ids = deckFilterIds(decks.tree, deck);
    return data.sessions
      .map((s) => (ids ? narrowSession(s, (l) => ids.has(l.deckId)) : s))
      .filter((s): s is StudySessionRecord => s !== null)
      .filter((s) => !day || dayKey(s.start) === day)
      .filter((s) => !onlyMistakes || s.mistakes.length > 0);
  }, [data, decks, deck, day, onlyMistakes]);

  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        if (value === null) p.delete(key);
        else p.set(key, value);
        return p;
      },
      { replace: true },
    );

  if (data && !data.anyHistory) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
        <h2 className="mb-1 text-lg font-semibold">{t('timeline.empty.title')}</h2>
        <p className="mb-4 text-slate-600 dark:text-slate-400">{t('timeline.empty.body')}</p>
        <Link to="/study" className={buttonClass('primary')}>
          {t('timeline.empty.action')}
        </Link>
      </div>
    );
  }

  const sum = totals(shown);
  const days = groupByDay(shown);
  const yesterday = addDays(today, -1);

  return (
    <div className="space-y-5">
      <InsightsStrip now={now} decks={decks} />
      <YearCalendar
        now={now}
        selected={day}
        onSelect={(d) =>
          setParams((p) => {
            if (p.get('day') === d) p.delete('day');
            else p.set('day', d);
            return p;
          })
        }
      />

      <section
        aria-label={t('filters.label')}
        className="flex flex-wrap items-end gap-3 rounded-xl bg-slate-100 p-3 dark:bg-slate-800/60"
      >
        <DeckPicker decks={decks} />
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t('filters.range')}</span>
          <select
            className={selectClass}
            value={range}
            disabled={day !== null}
            onChange={(e) => setParam('range', e.target.value === '30' ? null : e.target.value)}
          >
            {RANGES.map((r) => (
              <option key={r} value={r}>
                {t(`filters.ranges.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 py-1.5 text-sm pointer-coarse:min-h-11">
          <input
            type="checkbox"
            className="size-4 accent-indigo-600"
            checked={onlyMistakes}
            onChange={(e) => setParam('mistakes', e.target.checked ? '1' : null)}
          />
          {t('filters.onlyMistakes')}
        </label>
        {day && (
          <span className="flex items-center gap-2 text-sm">
            <Badge>{t('filters.day', { day: formatDay(day, today, yesterday) })}</Badge>
            <Button size="sm" variant="ghost" onClick={() => setParam('day', null)}>
              {t('filters.clearDay')}
            </Button>
          </span>
        )}
      </section>

      {!data ? (
        <p aria-busy="true">{t('timeline.loading')}</p>
      ) : (
        <>
          <dl
            aria-label={t('totals.label')}
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            data-testid="history-totals"
          >
            <Total label={t('totals.sessions')} value={String(sum.sessions)} />
            <Total label={t('totals.answers')} value={String(sum.answers)} />
            <Total label={t('totals.accuracy')} value={formatPercent(sum.accuracy)} />
            <Total label={t('totals.time')} value={formatDuration(sum.activeMs)} />
          </dl>

          {days.length === 0 ? (
            <p className="text-slate-600 dark:text-slate-400">{t('timeline.noMatches')}</p>
          ) : (
            <ol className="space-y-6" data-testid="history-days">
              {days.map(({ day: key, sessions }) => {
                const dayTotals = totals(sessions);
                const mistakes = mistakesOf(sessions);
                const label = formatDay(key, today, yesterday);
                return (
                  <li key={key}>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <h2 className="text-lg font-semibold">{label}</h2>
                        <p className="text-sm text-slate-600 dark:text-slate-400">
                          {t('day.summary', {
                            count: dayTotals.sessions,
                            answers: dayTotals.answers,
                            accuracy: formatPercent(dayTotals.accuracy),
                          })}
                        </p>
                      </div>
                      {mistakes.length > 0 && (
                        <Button
                          size="sm"
                          onClick={() => restudy(mistakes, t('day.restudyTitle', { day: label }))}
                        >
                          {t('day.restudy', { count: mistakes.length })}
                        </Button>
                      )}
                    </div>
                    <ul className="space-y-2">
                      {sessions.map((s) => (
                        <SessionRow key={s.key} session={s} decks={decks} />
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          )}

          {data.older !== null && (
            <div className="text-center">
              <Button
                onClick={() => setOlderFrom(startOfDay(addDays(dayKey(data.older as number), -29)))}
              >
                {t('timeline.showOlder')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-xl font-semibold">{value}</dd>
    </div>
  );
}

const MAX_DECK_CHIPS = 3;

function SessionRow({ session, decks }: { session: StudySessionRecord; decks: DeckDirectory }) {
  const { t } = useTranslation('history');
  const time = t('session.timeRange', {
    start: formatClock(session.start),
    end: formatClock(session.end),
  });
  const extra = session.decks.length - MAX_DECK_CHIPS;
  return (
    <li data-testid="history-session">
      <Link
        to={`/history/session/${session.key}`}
        aria-label={t('session.open', { time })}
        className="block rounded-xl border border-slate-200 bg-white p-3 hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">{time}</span>
          <span className="text-sm text-slate-600 dark:text-slate-400">
            {formatDuration(session.activeMs)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {session.decks.slice(0, MAX_DECK_CHIPS).map((d) => (
            <Badge key={d.deckId}>{decks.title(d.deckId)}</Badge>
          ))}
          {extra > 0 && <Badge>{t('session.moreDecks', { count: extra })}</Badge>}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span>
            {[
              t('session.answers', { count: session.answers.length }),
              t('session.cards', { count: session.cardIds.length }),
              ...(session.newCards > 0 ? [t('session.newCards', { count: session.newCards })] : []),
            ].join(' · ')}
          </span>
          <span className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2 w-20 overflow-hidden rounded-full bg-red-200 dark:bg-red-900/60"
            >
              <span
                className="block h-full bg-emerald-500"
                style={{ width: `${Math.round((session.accuracy ?? 0) * 100)}%` }}
              />
            </span>
            {t('session.accuracy', { accuracy: formatPercent(session.accuracy) })}
          </span>
          {session.mistakes.length > 0 ? (
            <Badge tone="warn">{t('session.toRestudy', { count: session.mistakes.length })}</Badge>
          ) : (
            <Badge tone="new">{t('session.allCorrect')}</Badge>
          )}
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {session.kinds.map((k) => t(`kinds.${k}`)).join(' · ')}
        </p>
      </Link>
    </li>
  );
}
