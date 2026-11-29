import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { buttonClass } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { useTick } from '../../lib/hooks.ts';
import { pluralise } from '../../lib/format.ts';
import { loadHomeStats, type HomeStats } from './stats.ts';

export function useHomeStats(): HomeStats | undefined {
  const db = useDb();
  const tick = useTick(60_000);
  return useLiveQuery(() => loadHomeStats(db, Date.now()), [db, tick]);
}

function Tile({
  label,
  value,
  hint,
  testId,
}: {
  label: string;
  value: number;
  hint?: string;
  testId: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="text-3xl font-semibold" data-testid={testId}>
        {value}
      </dd>
      {hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

const level = (count: number, max: number) => {
  if (count === 0) return 'bg-slate-200 dark:bg-slate-800';
  const ratio = count / max;
  if (ratio > 0.66) return 'bg-emerald-600';
  if (ratio > 0.33) return 'bg-emerald-500';
  return 'bg-emerald-400';
};

export function StatsPanel({ stats }: { stats: HomeStats | undefined }) {
  if (!stats) return <p aria-busy="true">Loading stats…</p>;
  const max = Math.max(1, ...stats.heatmap.map((d) => d.count));
  const total = stats.heatmap.reduce((n, d) => n + d.count, 0);
  return (
    <section aria-labelledby="stats-heading" className="mb-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="stats-heading" className="text-xl font-semibold">
          Today
        </h2>
        <Link to="/study" className={buttonClass('primary')}>
          Study all decks
        </Link>
      </div>
      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Tile label="Due today" value={stats.dueNow} testId="stat-due" />
        <Tile
          label="New available"
          value={stats.newAvailable}
          testId="stat-new"
          hint="within today’s limit"
        />
        <Tile
          label="Day streak"
          value={stats.streak}
          testId="stat-streak"
          hint={
            stats.reviewedToday
              ? 'extended today'
              : stats.streak > 0
                ? 'review today to keep it'
                : undefined
          }
        />
      </dl>
      <figure>
        <figcaption className="mb-1 text-sm text-slate-600 dark:text-slate-400">
          Reviews in the last 30 days ({pluralise(total, 'review')})
        </figcaption>
        <ol className="flex flex-wrap gap-1" aria-label="Reviews per day, oldest first">
          {stats.heatmap.map((d) => (
            <li
              key={d.day}
              title={`${d.day}: ${pluralise(d.count, 'review')}`}
              aria-label={`${d.day}: ${pluralise(d.count, 'review')}`}
              data-testid="heatmap-day"
              className={`size-4 rounded-sm ${level(d.count, max)}`}
            />
          ))}
        </ol>
      </figure>
    </section>
  );
}
