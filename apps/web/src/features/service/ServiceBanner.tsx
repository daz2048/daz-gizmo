import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { i18n } from '../../i18n/index.ts';
import { useTick } from '../../lib/hooks.ts';
import { useDevService, type DataNotice, type Snapshot } from './useDevService.ts';

const DISMISSED_KEY = 'daz-gizmo.dismissedDataNotices';

function loadDismissed(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const box = 'border-b px-4 py-2 text-sm';
const tones = {
  amber:
    'border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100',
  red: 'border-red-300 bg-red-100 text-red-950 dark:border-red-700 dark:bg-red-950 dark:text-red-100',
  blue: 'border-sky-300 bg-sky-100 text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100',
};

function Notice(props: {
  tone: keyof typeof tones;
  label: string;
  testId: string;
  role?: 'alert' | 'status';
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <aside
      aria-label={props.label}
      data-testid={props.testId}
      role={props.role ?? 'status'}
      className={`${box} ${tones[props.tone]}`}
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <p>{props.children}</p>
        {props.actions ? <div className="flex gap-2">{props.actions}</div> : null}
      </div>
    </aside>
  );
}

export function describeDataNotice(n: DataNotice): string {
  const name = n.path.replace(/^data\//, '');
  if (n.status === 'unreadable') {
    return i18n.t('importExport:service.notice.unreadable', {
      name,
      problem: n.problem ?? i18n.t('importExport:service.notice.unknownProblem'),
    });
  }
  const key =
    `${n.kind === 'bundle' ? 'bundle' : 'backup'}${n.status === 'new' ? 'Added' : 'Changed'}` as const;
  return i18n.t(`importExport:service.notice.${key}`, {
    name,
    decks: i18n.t('importExport:counts.deck', { count: n.decks ?? 0 }),
    cards: i18n.t('importExport:counts.card', { count: n.cards ?? 0 }),
  });
}

export interface ServiceNoticesProps {
  snapshot: Snapshot;
  /** Milliseconds left on the restart countdown right now, or null when there is none. */
  remainingMs: number | null;
  dismissed: string[];
  onRestartNow: () => void;
  onSkip: () => void;
  onDismiss: (id: string) => void;
}

/** Presentational part of the dev-service notices; `ServiceBanner` feeds it live data. */
export function ServiceNotices(p: ServiceNoticesProps) {
  const { t } = useTranslation('importExport');
  const { snapshot: s } = p;
  const restart = s.restart;
  const seconds = p.remainingMs === null ? null : Math.ceil(p.remainingMs / 1000);
  const reasons = restart?.reasons.join('; ') ?? '';
  const data = s.data.filter((n) => !p.dismissed.includes(n.id));

  return (
    <>
      {s.phase === 'failed' ? (
        <Notice
          tone="red"
          label={t('service.failed.label')}
          testId="service-failed"
          role="alert"
          actions={
            <Button size="sm" variant="primary" onClick={p.onRestartNow}>
              {t('service.failed.retry')}
            </Button>
          }
        >
          <strong>{t('service.failed.title')}</strong> {s.lastError ?? t('service.failed.fallback')}
        </Notice>
      ) : s.phase === 'restarting' ? (
        <Notice tone="amber" label={t('service.restarting.label')} testId="service-restarting">
          <strong>{t('service.restarting.title')}</strong> {t('service.restarting.body')}
        </Notice>
      ) : restart && !restart.skipped && seconds !== null ? (
        <Notice
          tone="amber"
          label={t('service.countdown.label')}
          testId="service-countdown"
          role="alert"
          actions={
            <>
              <Button size="sm" variant="primary" onClick={p.onRestartNow}>
                {t('service.countdown.restartNow')}
              </Button>
              <Button size="sm" onClick={p.onSkip}>
                {t('service.countdown.skip')}
              </Button>
            </>
          }
        >
          <Trans
            t={t}
            i18nKey="service.countdown.message"
            values={{ reasons, seconds }}
            components={{ strong: <strong />, seconds: <span data-testid="service-seconds" /> }}
          />
        </Notice>
      ) : restart && !restart.skipped ? (
        <Notice tone="amber" label={t('service.settling.label')} testId="service-settling">
          <Trans
            t={t}
            i18nKey="service.settling.message"
            values={{ reasons }}
            components={{ strong: <strong /> }}
          />
        </Notice>
      ) : restart ? (
        <Notice
          tone="blue"
          label={t('service.skipped.label')}
          testId="service-skipped"
          actions={
            <Button size="sm" onClick={p.onRestartNow}>
              {t('service.skipped.restartNow')}
            </Button>
          }
        >
          <Trans
            t={t}
            i18nKey="service.skipped.message"
            values={{ reasons }}
            components={{ strong: <strong /> }}
          />
        </Notice>
      ) : null}

      {s.service ? (
        <Notice tone="blue" label={t('service.scriptChanged.label')} testId="service-note">
          {s.service}
        </Notice>
      ) : null}

      {data.map((n) => (
        <Notice
          key={n.id}
          tone={n.status === 'unreadable' ? 'red' : 'blue'}
          label={t('service.data.label')}
          testId="service-data"
          actions={
            <>
              {n.status !== 'unreadable' ? (
                <Link to="/settings" className="self-center underline">
                  {t('service.data.openSettings')}
                </Link>
              ) : null}
              <Button size="sm" onClick={() => p.onDismiss(n.id)}>
                {t('service.data.dismiss')}
              </Button>
            </>
          }
        >
          <strong>{describeDataNotice(n)}</strong>
          {n.status !== 'unreadable' ? ` ${t('service.data.confirmNote')}` : ''}
        </Notice>
      ))}
    </>
  );
}

/** Shows what the `./start-gizmo.sh` service is doing (restart countdown, new card files); renders nothing without it. */
export function ServiceBanner() {
  const service = useDevService();
  const [dismissed, setDismissed] = useState(loadDismissed);
  useTick(1000);
  if (!service) return null;

  const restart = service.snapshot.restart;
  const remainingMs =
    restart && !restart.skipped && restart.restartInMs !== null
      ? Math.max(0, restart.restartInMs - (Date.now() - service.receivedAt))
      : null;
  const dismiss = (id: string) => {
    const next = [...dismissed, id].slice(-50);
    setDismissed(next);
    try {
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(next));
    } catch {
      // Private mode: the notice just comes back after a reload.
    }
  };

  return (
    <ServiceNotices
      snapshot={service.snapshot}
      remainingMs={remainingMs}
      dismissed={dismissed}
      onRestartNow={service.restartNow}
      onSkip={service.skipRestart}
      onDismiss={dismiss}
    />
  );
}
