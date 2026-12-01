import { useLiveQuery } from 'dexie-react-hooks';
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useDb } from '../../components/DbContext.tsx';
import { inputClass } from '../../components/Field.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { addDays, dayKey, startOfDay } from '../../lib/time.ts';
import { loadStreakSeed, seedDays } from '../stats/streakSeed.ts';

export interface CalendarCell {
  day: string;
  count: number;
  seeded: boolean;
  future: boolean;
}

/** Weekday of a day key, 0 = Sunday. */
const weekday = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();

/**
 * Whole Sunday-to-Saturday weeks from the week containing `first` to the week containing `last`, oldest first,
 * as a flat list (seven cells per week).
 */
export function calendarCells(
  first: string,
  last: string,
  counts: ReadonlyMap<string, number>,
  seeded: ReadonlySet<string>,
  today: string,
): CalendarCell[] {
  const start = addDays(first, -weekday(first));
  const end = addDays(last, 6 - weekday(last));
  const out: CalendarCell[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const count = counts.get(day) ?? 0;
    out.push({ day, count, seeded: count === 0 && seeded.has(day), future: day > today });
  }
  return out;
}

export function level(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count === 0) return 0;
  if (count < 10) return 1;
  if (count < 25) return 2;
  if (count < 50) return 3;
  return 4;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const LEVEL_CLASS = [
  'bg-slate-200 dark:bg-slate-800',
  'bg-indigo-200 dark:bg-indigo-900',
  'bg-indigo-400 dark:bg-indigo-700',
  'bg-indigo-600 dark:bg-indigo-500',
  'bg-indigo-800 dark:bg-indigo-300',
];

/** Squares small enough for a year are too small to tap, so touch screens choose a day with the native date picker. */
const isCoarsePointer = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

const longDate = (day: string) =>
  new Intl.DateTimeFormat(currentLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    Date.parse(`${day}T00:00:00Z`),
  );

/** A year of review counts, one square per day. Choosing a day shows its sessions. */
export function YearCalendar({
  selected,
  onSelect,
  now,
}: {
  selected: string | null;
  onSelect: (day: string) => void;
  now: number;
}) {
  const { t } = useTranslation('history');
  const db = useDb();
  const today = dayKey(now);
  const [coarse] = useState(isCoarsePointer);
  const [period, setPeriod] = useState<'last' | number>('last');
  const [first, last] =
    period === 'last' ? [addDays(today, -364), today] : [`${period}-01-01`, `${period}-12-31`];

  const data = useLiveQuery(async () => {
    const [times, oldest, seed] = await Promise.all([
      db.reviewLogs
        .where('reviewedAt')
        .between(startOfDay(first), startOfDay(addDays(last, 1)), true, false)
        .keys() as Promise<number[]>,
      db.reviewLogs.orderBy('reviewedAt').first(),
      loadStreakSeed(db),
    ]);
    const counts = new Map<string, number>();
    for (const time of times) {
      const key = dayKey(time);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return {
      counts,
      oldestYear: oldest ? Number(dayKey(oldest.reviewedAt).slice(0, 4)) : null,
      seeded: seedDays(seed),
    };
  }, [db, first, last]);

  const cells = useMemo(
    () => (data ? calendarCells(first, last, data.counts, data.seeded, today) : []),
    [data, first, last, today],
  );
  const inRange = (c: CalendarCell) => c.day >= first && c.day <= last && !c.future;
  const wanted = cells.findIndex((c) => c.day === (selected ?? today) && inRange(c));
  const initial = wanted >= 0 ? wanted : cells.findLastIndex(inRange);
  const [focus, setFocus] = useState<number | null>(null);
  const active = focus !== null && focus < cells.length ? focus : initial;
  const grid = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // On a narrow screen the recent weeks matter most, so the calendar opens scrolled to its end.
  useLayoutEffect(() => {
    const node = scroller.current;
    if (node) node.scrollLeft = node.scrollWidth;
  }, [cells.length, period]);

  const move = (e: KeyboardEvent, index: number) => {
    const step = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    let next: number | undefined;
    if (step !== undefined) next = index + step;
    else if (e.key === 'Home') next = index - (index % 7);
    else if (e.key === 'End') next = index - (index % 7) + 6;
    if (next === undefined) return;
    e.preventDefault();
    const target = cells[next];
    if (!target || !inRange(target)) return;
    setFocus(next);
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${target.day}"]`)?.focus();
  };

  const thisYear = Number(today.slice(0, 4));
  const years = data?.oldestYear
    ? Array.from({ length: thisYear - data.oldestYear + 1 }, (_, i) => thisYear - i)
    : [];
  let reviews = 0;
  let days = 0;
  for (const c of cells) {
    if (!inRange(c)) continue;
    reviews += c.count;
    if (c.count > 0) days++;
  }

  const weeks = cells.length / 7;
  const monthFormat = new Intl.DateTimeFormat(currentLocale(), { month: 'short', timeZone: 'UTC' });
  const monthLabels = Array.from({ length: weeks }, (_, w) => {
    const first = cells.slice(w * 7, w * 7 + 7).find((c) => c.day.endsWith('-01'));
    return first ? monthFormat.format(Date.parse(`${first.day}T00:00:00Z`)) : '';
  });

  return (
    <section
      aria-labelledby="calendar-heading"
      className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 id="calendar-heading" className="text-sm font-semibold">
          {t('calendar.label')}
        </h2>
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">{t('calendar.year')}</span>
          <select
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm pointer-coarse:min-h-11 dark:border-slate-600 dark:bg-slate-800"
            value={String(period)}
            onChange={(e) => {
              setFocus(null);
              setPeriod(e.target.value === 'last' ? 'last' : Number(e.target.value));
            }}
          >
            <option value="last">{t('calendar.lastYear')}</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div ref={scroller} className="overflow-x-auto pb-1">
        <div className="w-max">
          <div
            aria-hidden="true"
            className="mb-1 grid grid-flow-col gap-[3px] text-[10px] text-slate-500"
            style={{ gridTemplateColumns: `repeat(${weeks}, 0.75rem)` }}
          >
            {monthLabels.map((label, i) => (
              <span key={i} className="whitespace-nowrap">
                {label}
              </span>
            ))}
          </div>
          <div
            ref={grid}
            role="group"
            aria-label={t('calendar.label')}
            aria-describedby={coarse ? undefined : 'calendar-hint'}
            data-testid="year-calendar"
            className="grid grid-flow-col grid-rows-7 gap-[3px]"
          >
            {cells.map((cell, index) => {
              if (!inRange(cell))
                return <span key={cell.day} aria-hidden="true" className="size-3" />;
              const label = cell.seeded
                ? t('calendar.daySeeded', { date: longDate(cell.day) })
                : t('calendar.day', { date: longDate(cell.day), count: cell.count });
              const colour = `size-3 rounded-sm ${
                cell.seeded ? 'bg-amber-300 dark:bg-amber-600' : LEVEL_CLASS[level(cell.count)]
              } ${cell.day === selected ? 'ring-2 ring-offset-1 ring-slate-900 dark:ring-white dark:ring-offset-slate-900' : ''} ${
                cell.day === today ? 'outline outline-1 outline-slate-500' : ''
              }`;
              if (coarse)
                return (
                  <span
                    key={cell.day}
                    role="img"
                    aria-label={label}
                    title={label}
                    className={colour}
                  />
                );
              return (
                <button
                  key={cell.day}
                  type="button"
                  data-day={cell.day}
                  tabIndex={index === active ? 0 : -1}
                  aria-label={label}
                  aria-pressed={cell.day === selected}
                  title={label}
                  onClick={() => {
                    setFocus(index);
                    onSelect(cell.day);
                  }}
                  onKeyDown={(e) => move(e, index)}
                  className={colour}
                />
              );
            })}
          </div>
        </div>
      </div>
      {coarse && (
        <label className="mt-2 block text-sm">
          <span className="mb-1 block font-medium">{t('calendar.pickDay')}</span>
          <input
            type="date"
            className={inputClass}
            min={first}
            max={last < today ? last : today}
            value={selected ?? ''}
            onChange={(e) => {
              if (DAY_KEY.test(e.target.value)) onSelect(e.target.value);
            }}
          />
        </label>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
        <span data-testid="calendar-summary">
          {t('calendar.summary', { reviews, count: days })}
        </span>
        <span aria-hidden="true" className="flex items-center gap-1">
          {t('calendar.less')}
          {LEVEL_CLASS.map((c) => (
            <span key={c} className={`size-3 rounded-sm ${c}`} />
          ))}
          {t('calendar.more')}
        </span>
      </div>
      <p id="calendar-hint" className="sr-only">
        {t('calendar.hint')}
      </p>
    </section>
  );
}
