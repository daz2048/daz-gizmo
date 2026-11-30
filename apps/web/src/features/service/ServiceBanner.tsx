import { useEffect, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { i18n } from '../../i18n/index.ts';
import { formatSeconds, formatTime } from '../../lib/format.ts';
import { useTick } from '../../lib/hooks.ts';
import {
  loadNoteChoice,
  loadSeen,
  NOTE_SNOOZE_MS,
  noteHidden,
  noticeVisible,
  saveNoteChoice,
  saveSeen,
  trackService,
  type RestartedNotice,
  type SeenService,
} from './restartNotice.ts';
import {
  useDevService,
  type DataNotice,
  type RestartRecord,
  type Snapshot,
} from './useDevService.ts';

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
  green:
    'border-emerald-300 bg-emerald-100 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100',
};

const TRIGGERS = {
  'command line': 'commandLine',
  'web UI': 'webUi',
  countdown: 'filesChanged',
  'no-ui': 'filesChanged',
  recovery: 'recovery',
} as const;

function describeTrigger(trigger: string): string {
  const key = TRIGGERS[trigger as keyof typeof TRIGGERS];
  return key ? i18n.t(`importExport:service.restarted.trigger.${key}`) : trigger;
}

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
  /** A restart or relaunch this tab noticed, while its notice should still show. */
  restarted: RestartedNotice | null;
  /** The user chose Later or Dismiss for the current "service scripts changed" note. */
  noteHidden: boolean;
  onRestartNow: () => void;
  onSkip: () => void;
  onDismiss: (id: string) => void;
  onRefresh: () => void;
  onDismissRestarted: () => void;
  onRelaunch: () => void;
  onNoteLater: () => void;
  onNoteDismiss: () => void;
}

function RestartedMessage(p: { notice: RestartedNotice; record: RestartRecord | null }) {
  const { t } = useTranslation('importExport');
  const r = p.record;
  if (p.notice.kind === 'relaunch') {
    return (
      <Trans
        t={t}
        i18nKey="service.restarted.relaunched"
        values={{ time: formatTime(p.notice.visibleSince ?? Date.now()) }}
        components={{ strong: <strong /> }}
      />
    );
  }
  if (!r || r.finishedAt === null) {
    return <Trans t={t} i18nKey="service.restarted.plain" components={{ strong: <strong /> }} />;
  }
  return (
    <Trans
      t={t}
      i18nKey="service.restarted.message"
      values={{
        time: formatTime(r.finishedAt),
        trigger: describeTrigger(r.trigger),
        seconds: formatSeconds(r.finishedAt - r.startedAt),
      }}
      components={{ strong: <strong /> }}
    />
  );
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
      ) : p.restarted && s.phase === 'running' ? (
        <Notice
          tone="green"
          label={t('service.restarted.label')}
          testId="service-restarted"
          actions={
            <>
              <Button size="sm" variant="primary" onClick={p.onRefresh}>
                {t('service.restarted.refresh')}
              </Button>
              <Button size="sm" onClick={p.onDismissRestarted}>
                {t('service.restarted.dismiss')}
              </Button>
            </>
          }
        >
          <RestartedMessage notice={p.restarted} record={s.lastRestart} />
        </Notice>
      ) : null}

      {s.relaunch && s.relaunch.step !== 'failed' ? (
        <Notice tone="amber" label={t('service.relaunching.label')} testId="service-relaunching">
          <strong>{t('service.relaunching.title')}</strong> {t('service.relaunching.body')}
        </Notice>
      ) : s.relaunch?.step === 'failed' && !p.noteHidden ? (
        <Notice
          tone="red"
          label={t('service.relaunchFailed.label')}
          testId="service-relaunch-failed"
          role="alert"
          actions={
            <>
              <Button size="sm" variant="primary" onClick={p.onRelaunch}>
                {t('service.relaunchFailed.retry')}
              </Button>
              <Button size="sm" onClick={p.onNoteDismiss}>
                {t('service.scriptChanged.dismiss')}
              </Button>
            </>
          }
        >
          <strong>{t('service.relaunchFailed.title')}</strong> {s.relaunch.error}{' '}
          {t('service.relaunchFailed.body')}
        </Notice>
      ) : s.service && !p.noteHidden ? (
        <Notice
          tone="blue"
          label={t('service.scriptChanged.label')}
          testId="service-note"
          actions={
            <>
              <Button size="sm" variant="primary" onClick={p.onRelaunch}>
                {t('service.scriptChanged.relaunch')}
              </Button>
              <Button size="sm" onClick={p.onNoteLater}>
                {t('service.scriptChanged.later')}
              </Button>
              <Button size="sm" onClick={p.onNoteDismiss}>
                {t('service.scriptChanged.dismiss')}
              </Button>
            </>
          }
        >
          <strong>{t('service.scriptChanged.title')}</strong> {s.service}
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
  const [seen, setSeen] = useState<SeenService | null>(() => loadSeen(Date.now()));
  const [noteChoice, setNoteChoice] = useState(loadNoteChoice);
  useTick(1000);

  const snapshot = service?.snapshot;
  useEffect(() => {
    if (!snapshot) return;
    setSeen((prev) => {
      const next = trackService(prev, snapshot, Date.now());
      saveSeen(next);
      return next;
    });
  }, [snapshot]);

  if (!service) return null;
  const now = Date.now();
  const restarted = noticeVisible(seen?.notice ?? null, now) ? (seen?.notice ?? null) : null;
  const { serviceKey, relaunch } = service.snapshot;
  const noteKey = serviceKey ?? (relaunch?.step === 'failed' ? `relaunch:${relaunch.at}` : null);
  const chooseNote = (until: number | null) => {
    const key = noteKey;
    if (!key) return;
    const choice = { key, until };
    setNoteChoice(choice);
    saveNoteChoice(choice);
  };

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
      restarted={restarted}
      noteHidden={noteHidden(noteKey, noteChoice, now)}
      onRestartNow={service.restartNow}
      onSkip={service.skipRestart}
      onDismiss={dismiss}
      onRefresh={() => window.location.reload()}
      onDismissRestarted={() =>
        setSeen((prev) => {
          if (!prev?.notice) return prev;
          const next = { ...prev, notice: { ...prev.notice, dismissed: true } };
          saveSeen(next);
          return next;
        })
      }
      onRelaunch={service.relaunchService}
      onNoteLater={() => chooseNote(Date.now() + NOTE_SNOOZE_MS)}
      onNoteDismiss={() => chooseNote(null)}
    />
  );
}
