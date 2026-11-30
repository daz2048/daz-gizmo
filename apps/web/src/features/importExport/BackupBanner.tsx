import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button.tsx';
import { useDb } from '../../components/DbContext.tsx';
import { useToast } from '../../components/Toast.tsx';
import { getSetting, SETTING_KEYS } from '../../db/repositories/settings.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useTick } from '../../lib/hooks.ts';
import { backupStatus, createBackup } from './backup.ts';
import { describeCounts } from './describeCounts.ts';

export function useLastBackup(): number | null | undefined {
  const db = useDb();
  return useLiveQuery(() => getSetting<number | null>(db, SETTING_KEYS.lastBackupAt, null), [db]);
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
      toast(t('backup.failed', { message: e instanceof Error ? e.message : String(e) }), 'error');
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

/** Stays visible until a backup exists that is less than a week old. */
export function BackupBanner() {
  const { t } = useTranslation('importExport');
  const db = useDb();
  const tick = useTick(60_000);
  const last = useLastBackup();
  const hasData = useLiveQuery(async () => (await db.decks.count()) > 0, [db]);
  const { run, busy } = useBackupAction();
  void tick;

  if (last === undefined || !hasData) return null;
  const status = backupStatus(last, Date.now());
  if (status === 'fresh') return null;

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
        <div className="flex gap-2">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void run()}>
            {t('backup.banner.backUpNow')}
          </Button>
          <Link to="/settings" className="self-center py-1 underline pointer-coarse:py-3">
            {t('backup.banner.options')}
          </Link>
        </div>
      </div>
    </aside>
  );
}
