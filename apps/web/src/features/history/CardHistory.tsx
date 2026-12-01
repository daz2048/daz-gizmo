import { cardFace } from '@julia-studyfox/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import type { ReviewLogRow } from '../../db/types.ts';
import { formatDateTime, formatInterval, formatSeconds } from '../../lib/format.ts';
import { DAY_MS } from '../../lib/time.ts';
import { HighlightedSnippet } from '../cards/HighlightedSnippet.tsx';
import { formatPercent } from './format.ts';

const CHART_W = 600;
const CHART_H = 110;
const PAD = 6;

/** Stability after each review (how many days the card is expected to stay remembered), as a small line chart. */
function StabilityChart({ logs }: { logs: ReviewLogRow[] }) {
  const { t } = useTranslation('history');
  if (logs.length < 2) return null;
  const first = logs[0] as ReviewLogRow;
  const span = Math.max(1, (logs.at(-1) as ReviewLogRow).reviewedAt - first.reviewedAt);
  const top = Math.max(1, ...logs.map((l) => l.stability));
  const points = logs.map((l) => ({
    x: PAD + ((l.reviewedAt - first.reviewedAt) / span) * (CHART_W - 2 * PAD),
    y: CHART_H - PAD - (l.stability / top) * (CHART_H - 2 * PAD),
    ok: l.correct,
  }));
  return (
    <figure>
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="h-auto w-full"
        role="img"
        aria-label={t('card.chart')}
        data-testid="stability-chart"
      >
        <polyline
          points={points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          strokeWidth="2.5"
          className="stroke-indigo-500"
        />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r="4"
            className={p.ok ? 'fill-emerald-500' : 'fill-red-500'}
          />
        ))}
      </svg>
      <figcaption className="text-xs text-slate-500 dark:text-slate-400">
        {t('card.chart')}
      </figcaption>
    </figure>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-100 p-2 dark:bg-slate-800">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

/** Everything that happened to one card: each review, where its schedule stands and how well it is remembered. */
export function CardHistoryDialog({ cardId, onClose }: { cardId: string; onClose: () => void }) {
  const { t } = useTranslation(['history', 'study']);
  const db = useDb();
  const data = useLiveQuery(async () => {
    const [card, schedule, logs] = await Promise.all([
      db.cards.get(cardId),
      db.schedule.get(cardId),
      db.reviewLogs.where('cardId').equals(cardId).toArray(),
    ]);
    logs.sort((a, b) => a.reviewedAt - b.reviewedAt);
    return { card, schedule, logs };
  }, [db, cardId]);
  const now = Date.now();

  let body;
  if (!data) {
    body = <p aria-busy="true">{t('card.loading')}</p>;
  } else {
    const { card, schedule, logs } = data;
    const correct = logs.filter((l) => l.correct).length;
    const lapses = logs.filter((l) => l.state !== 0 && l.rating === 1).length;
    body = (
      <>
        <p className="font-medium">
          {card ? <HighlightedSnippet md={cardFace(card).front} /> : t('deleted.card')}
        </p>
        {logs.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">{t('card.never')}</p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Fact label={t('card.reviews')} value={String(logs.length)} />
              <Fact label={t('card.accuracy')} value={formatPercent(correct / logs.length)} />
              <Fact label={t('card.lapses')} value={String(lapses)} />
              <Fact
                label={t('card.state')}
                value={t(`card.states.${schedule?.state ?? 0}` as 'card.states.0')}
              />
              {schedule && schedule.state !== 0 && (
                <Fact
                  label={t('card.due')}
                  value={
                    schedule.due <= now
                      ? t('card.dueNow')
                      : t('card.dueIn', { interval: formatInterval(schedule.due - now) })
                  }
                />
              )}
            </dl>
            {schedule && schedule.state !== 0 && schedule.stability > 0 && (
              <p className="text-sm" data-testid="card-memory">
                {t('card.memory', { interval: formatInterval(schedule.stability * DAY_MS) })}
              </p>
            )}
            <StabilityChart logs={logs} />
            <h3 className="text-sm font-semibold">{t('card.list')}</h3>
            <ol className="max-h-72 space-y-1 overflow-y-auto text-sm" data-testid="card-reviews">
              {[...logs].reverse().map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-200 px-2 py-1 dark:border-slate-700"
                >
                  <span className="text-slate-600 dark:text-slate-400">
                    {formatDateTime(log.reviewedAt)}
                  </span>
                  <span>{t(`kinds.${log.questionKind}`)}</span>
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
                  <span className="text-slate-600 dark:text-slate-400">
                    {t('detail.took', { seconds: formatSeconds(log.durationMs) })}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </>
    );
  }

  return (
    <Dialog
      wide
      title={t('card.title')}
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose} data-autofocus>
          {t('card.close')}
        </Button>
      }
    >
      {body}
    </Dialog>
  );
}

export const RATING_KEYS = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' } as const;
