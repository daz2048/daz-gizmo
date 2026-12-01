import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { useDb } from '../../components/DbContext.tsx';
import { listReviewLogsSince } from '../../db/repositories/schedule.ts';
import { formatSeconds } from '../../lib/format.ts';
import { addDays, dayKey, startOfDay } from '../../lib/time.ts';
import { formatDuration, formatPercent, type DeckDirectory } from './format.ts';
import { computeInsights, INSIGHT_WINDOW_DAYS } from './insights.ts';

/** A few plain sentences about how studying is going; each only appears once there is enough data behind it. */
export function InsightsStrip({ now, decks }: { now: number; decks: DeckDirectory }) {
  const { t } = useTranslation('history');
  const db = useDb();
  const today = dayKey(now);
  const insights = useLiveQuery(
    async () =>
      computeInsights(
        await listReviewLogsSince(db, startOfDay(addDays(today, -(INSIGHT_WINDOW_DAYS - 1)))),
        now,
      ),
    [db, today],
  );
  if (!insights) return null;

  const lines: { key: string; text: string }[] = [];
  const { week, bestBand, slowestKind, hardestKind, improvedDeck } = insights;
  if (week) {
    const change =
      week.current.answers > week.previous.answers
        ? t('insights.weekUp', { answers: week.previous.answers })
        : week.current.answers < week.previous.answers
          ? t('insights.weekDown', { answers: week.previous.answers })
          : t('insights.weekSame');
    lines.push({
      key: 'week',
      text: `${t('insights.week', {
        answers: week.current.answers,
        accuracy: formatPercent(week.current.accuracy),
        time: formatDuration(week.current.activeMs),
      })} ${change}`,
    });
  }
  if (bestBand)
    lines.push({
      key: 'band',
      text: t('insights.bestBand', {
        band: t(`insights.bands.${bestBand.band}`),
        accuracy: formatPercent(bestBand.accuracy),
      }),
    });
  if (slowestKind)
    lines.push({
      key: 'slowest',
      text: t('insights.slowestKind', {
        kind: t(`kinds.${slowestKind.kind}`),
        seconds: formatSeconds(slowestKind.medianMs),
      }),
    });
  if (hardestKind)
    lines.push({
      key: 'hardest',
      text: t('insights.hardestKind', {
        kind: t(`kinds.${hardestKind.kind}`),
        accuracy: formatPercent(hardestKind.accuracy),
      }),
    });
  if (improvedDeck)
    lines.push({
      key: 'improved',
      text: t('insights.improvedDeck', {
        deck: decks.title(improvedDeck.deckId),
        before: formatPercent(improvedDeck.before),
        after: formatPercent(improvedDeck.after),
      }),
    });

  return (
    <section aria-labelledby="insights-heading" data-testid="insights">
      <h2 id="insights-heading" className="mb-2 text-sm font-semibold">
        {t('insights.label')}
      </h2>
      {lines.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">{t('insights.none')}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {lines.map((line) => (
            <li
              key={line.key}
              data-testid={`insight-${line.key}`}
              className="rounded-xl border border-slate-200 bg-white p-3 text-sm dark:border-slate-800 dark:bg-slate-900"
            >
              {line.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
