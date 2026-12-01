import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { useToast } from '../../components/Toast.tsx';
import { getSetting, setSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useTick } from '../../lib/hooks.ts';
import { backupErrorMessage, backupStatus, createBackup, hasWorkWorthBackingUp } from './backup.ts';
import { describeCounts } from './describeCounts.ts';

export function useLastBackup(): number | null | undefined {
  const db = useDb();
  return useLiveQuery(() => getSetting<number | null>(db, SETTING_KEYS.lastBackupAt, null), [db]);
}

/** When a backup was last read back and checked; `null` if never. */
export function useLastVerifiedBackup(): number | null | undefined {
  const db = useDb();
  return useLiveQuery(
    () => getSetting<number | null>(db, SETTING_KEYS.backupLastVerifiedAt, null),
    [db],
  );
}

/** Runs a backup and reports the outcome; shared by the banner and Settings. */
export function useBackupAction() {
  const db = useDb();
  const toast = useToast();
  const { t } = useTranslation('importExport');
  const [busy, setBusy] = useState(false);

  const run = async (includeMedia = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await createBackup(db, { includeMedia });
      if (result.status === 'cancelled') return;
      if (result.status === 'unchanged') {
        toast(t('backup.unchanged'), 'info');
        return;
      }
      const { decks, cards } = result.counts;
      const items = describeCounts({ decks, cards });
      const { fileName } = result;
      toast(
        result.status === 'downloaded'
          ? t('backup.doneDownloaded', { items, fileName })
          : t('backup.doneSaved', { items, fileName }),
        'success',
      );
    } catch (e) {
      toast(t('backup.failed', { message: backupErrorMessage(e) }), 'error');
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

const REMIND_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/** Reminds about missing or old backups unless temporarily snoozed on this device. */
export function BackupBanner() {
  const { t } = useTranslation('importExport');
  const db = useDb();
  const toast = useToast();
  const tick = useTick(60_000);
  const written = useLastBackup();
  const verified = useLastVerifiedBackup();
  // A verified backup is evidence; a written one is only a claim, trusted when nothing was verified.
  const last = verified === undefined || written === undefined ? undefined : (verified ?? written);
  const dismissedAt = useLiveQuery(
    () => getSetting<number | null>(db, SETTING_KEYS.backupReminderDismissedAt, null),
    [db],
  );
  const hasData = useLiveQuery(async () => (await db.decks.count()) > 0, [db]);
  // Only needed before the first backup; after that, the stale reminder applies to any data.
  const worthFirstBackup = useLiveQuery(
    () => (last === null ? hasWorkWorthBackingUp(db) : Promise.resolve(true)),
    [db, last],
  );
  const { run, busy } = useBackupAction();
  const [snoozing, setSnoozing] = useState(false);
  void tick;

  const snooze = async () => {
    if (snoozing) return;
    setSnoozing(true);
    try {
      await setSetting(db, SETTING_KEYS.backupReminderDismissedAt, Date.now());
    } catch (e) {
      toast(
        t('backup.banner.remindFailed', { message: e instanceof Error ? e.message : String(e) }),
        'error',
      );
    } finally {
      setSnoozing(false);
    }
  };

  if (last === undefined || dismissedAt === undefined || !hasData || !worthFirstBackup) return null;
  const now = Date.now();
  const status = backupStatus(last, now);
  if (status === 'fresh') return null;
  if (
    typeof dismissedAt === 'number' &&
    Number.isFinite(dismissedAt) &&
    dismissedAt <= now &&
    now - dismissedAt < REMIND_AFTER_MS
  )
    return null;

  return (
    <aside
      aria-label={t('backup.banner.label')}
      data-testid="backup-banner"
      className="border-b border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
        <p>
          <strong>
            {status === 'never' ? t('backup.banner.never') : t('backup.banner.stale')}
          </strong>{' '}
          {status === 'stale' && last !== null ? `(${formatDateTime(last)}) ` : ''}
          {t('backup.banner.body')}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void run()}>
            {t('backup.banner.backUpNow')}
          </Button>
          <Button size="sm" disabled={snoozing} onClick={() => void snooze()}>
            {t('backup.banner.remindLater')}
          </Button>
          <Link to="/settings" className="self-center py-1 underline pointer-coarse:py-3">
            {t('backup.banner.options')}
          </Link>
        </div>
      </div>
    </aside>
  );
}
