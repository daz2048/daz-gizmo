import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useDb } from '../../components/DbContext.tsx';
import { useToast } from '../../components/Toast.tsx';
import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { FlameIcon, StreakGemIcon } from '../../components/icons.tsx';
import { currentLocale } from '../../i18n/index.ts';
import type { HomeStats, StreakDay } from './stats.ts';
import { useGemsEnabled, useLedger } from '../gems/hooks.ts';
import { repairDay } from '../gems/wallet.ts';
import { dayTier, tierProgress } from './streakTiers.ts';

const RING_RADIUS = 26;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const dayOfMonth = (key: string) => Number(key.slice(8));

function weekdayLabels(): string[] {
  const format = new Intl.DateTimeFormat(currentLocale(), { weekday: 'short', timeZone: 'UTC' });
  // 2026-11-29 is a Sunday.
  return Array.from({ length: 7 }, (_, i) => format.format(Date.UTC(2026, 10, 29 + i)));
}

const missed = (day: StreakDay) =>
  !day.future && !day.today && day.count === 0 && !day.seeded && !day.protection;

function DayCell({ day, onRepair }: { day: StreakDay; onRepair?: (day: string) => void }) {
  const { t } = useTranslation('stats');
  const tier = dayTier(day.count);
  const label = day.seeded
    ? t('streak.daySeeded', { day: day.day })
    : day.protection === 'freeze'
      ? t('streak.dayFrozen', { day: day.day })
      : day.protection === 'repair'
        ? t('streak.dayRepaired', { day: day.day })
        : t('dayReviews', { day: day.day, count: day.count });
  if (onRepair && missed(day)) {
    return (
      <button
        type="button"
        aria-label={t('streak.repairDay', { day: day.day })}
        title={t('streak.repairDay', { day: day.day })}
        onClick={() => onRepair(day.day)}
        className="grid size-10 place-items-center rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900"
        data-testid="repair-day"
      >
        <span className="size-3 rounded-full bg-slate-300 ring-2 ring-indigo-300 dark:bg-slate-700" />
      </button>
    );
  }
  let content;
  if (day.future) {
    content = (
      <span className="grid size-9 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        {dayOfMonth(day.day)}
      </span>
    );
  } else if (day.seeded) {
    content = <FlameIcon size={32} />;
  } else if (day.protection) {
    content = (
      <span aria-hidden="true" className="text-2xl leading-none">
        {day.protection === 'freeze' ? '❄️' : '🔧'}
      </span>
    );
  } else if (tier) {
    content = <StreakGemIcon tier={tier} size={32} />;
  } else {
    content = <span className="size-3 rounded-full bg-slate-300 dark:bg-slate-700" />;
  }
  return (
    <span
      role={day.future ? undefined : 'img'}
      aria-label={day.future ? undefined : label}
      title={day.future ? undefined : label}
      className={`grid size-10 place-items-center ${day.today ? 'rounded-full ring-2 ring-indigo-500' : ''}`}
    >
      {content}
    </span>
  );
}

export function StreakDialog({ stats, onClose }: { stats: HomeStats; onClose: () => void }) {
  const { t } = useTranslation('stats');
  const db = useDb();
  const toast = useToast();
  const gemsOn = useGemsEnabled() === true;
  const ledger = useLedger();
  const [repairing, setRepairing] = useState<string | null>(null);
  const repairs = ledger?.inventory.repair ?? 0;
  const onRepair = gemsOn && repairs > 0 ? setRepairing : undefined;
  const confirmRepair = async (day: string) => {
    setRepairing(null);
    const ok = await repairDay(db, day, Date.now());
    toast(ok ? t('streak.repaired', { day }) : t('streak.repairFailed'), ok ? 'success' : 'error');
  };
  const progress = tierProgress(stats.reviewsToday);
  const weeks = Array.from({ length: stats.calendar.length / 7 }, (_, i) =>
    stats.calendar.slice(i * 7, i * 7 + 7),
  );
  const current = weeks.at(-1) ?? [];
  const earlier = weeks.slice(0, -1);
  const today = stats.calendar.find((d) => d.today);
  const month = today
    ? new Intl.DateTimeFormat(currentLocale(), { month: 'long', timeZone: 'UTC' }).format(
        Date.parse(`${today.day}T00:00:00Z`),
      )
    : '';

  return (
    <Dialog
      title={t('streak.title', { count: stats.streak })}
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose} data-autofocus>
          {t('streak.close')}
        </Button>
      }
    >
      <div
        className="flex items-center gap-4 rounded-xl bg-slate-100 p-3 dark:bg-slate-800"
        data-testid="streak-progress"
      >
        <div className="relative size-16 shrink-0">
          <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
            <circle
              cx="32"
              cy="32"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="6"
              className="stroke-slate-300 dark:stroke-slate-600"
            />
            <circle
              cx="32"
              cy="32"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="6"
              strokeLinecap="round"
              className="stroke-indigo-500"
              strokeDasharray={RING_LENGTH}
              strokeDashoffset={RING_LENGTH * (1 - progress.fraction)}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center">
            {progress.tier ? (
              <StreakGemIcon tier={progress.tier} size={32} />
            ) : (
              <span className="size-3 rounded-full bg-slate-400" />
            )}
          </span>
        </div>
        <div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {progress.tier
              ? t('streak.todayTier', { tier: t(`streak.tiers.${progress.tier}`) })
              : t('streak.noneYet')}
          </p>
          <p className="font-semibold" data-testid="streak-next">
            {progress.next
              ? t('streak.toNext', {
                  count: progress.next.remaining,
                  tier: t(`streak.tiers.${progress.next.id}`),
                })
              : t('streak.topTier')}
          </p>
        </div>
      </div>

      <div role="group" aria-label={t('streak.calendarLabel')} className="space-y-1">
        {earlier.map((week) => (
          <div
            key={week[0]?.day}
            className="flex items-center justify-between rounded-full bg-indigo-50 px-3 py-1.5 dark:bg-indigo-950"
          >
            {week.map((day) => (
              <DayCell key={day.day} day={day} onRepair={onRepair} />
            ))}
          </div>
        ))}
        <p className="pt-2 text-sm font-semibold">{month}</p>
        <div className="flex justify-between px-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
          {weekdayLabels().map((name) => (
            <span key={name} className="w-10 text-center">
              {name}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between px-3 py-1.5">
          {current.map((day) => (
            <DayCell key={day.day} day={day} onRepair={onRepair} />
          ))}
        </div>
      </div>
      {repairing && (
        <div
          role="group"
          aria-label={t('streak.repairTitle')}
          className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 p-3 dark:bg-indigo-950"
        >
          <p className="flex-1 text-sm">
            {t('streak.repairConfirm', { day: repairing, count: repairs })}
          </p>
          <Button size="sm" variant="primary" onClick={() => void confirmRepair(repairing)}>
            {t('streak.repair')}
          </Button>
          <Button size="sm" onClick={() => setRepairing(null)}>
            {t('streak.cancel')}
          </Button>
        </div>
      )}
      {gemsOn && ledger && (
        <p className="text-sm text-slate-600 dark:text-slate-400" data-testid="streak-protection">
          {t('streak.protection', {
            freezes: ledger.inventory.freeze,
            repairs,
          })}{' '}
          {repairs > 0 && stats.calendar.some(missed) && t('streak.repairHelp')}{' '}
          <Link
            to="/gems"
            onClick={onClose}
            className="font-semibold text-indigo-700 underline dark:text-indigo-300"
          >
            {t('streak.getMore')}
          </Link>
        </p>
      )}
    </Dialog>
  );
}
