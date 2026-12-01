import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDeck, getSetting, setSetting, SETTING_KEYS } from '../src/db/index.ts';
import { BackupBanner } from '../src/features/importExport/BackupBanner.tsx';
import { DAY, freshDb } from './helpers.ts';
import { renderWithApp } from './render.tsx';

describe('<BackupBanner>', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stays hidden while there is nothing worth backing up', async () => {
    renderWithApp(<BackupBanner />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('backup-banner')).toBeNull();
  });

  it('nags when data exists and no backup was ever made', async () => {
    const db = freshDb();
    await createDeck(db, { title: 'D' });
    renderWithApp(<BackupBanner />, { db });
    expect((await screen.findByTestId('backup-banner')).textContent).toMatch(/never backed up/i);
    expect(screen.getByRole('button', { name: 'Back up now' })).toBeTruthy();
  });

  it('nags again once the last backup is more than a week old, and not before', async () => {
    const db = freshDb();
    await createDeck(db, { title: 'D' });
    await setSetting(db, 'lastBackupAt', Date.now() - 6 * DAY);
    renderWithApp(<BackupBanner />, { db });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('backup-banner')).toBeNull();

    await setSetting(db, 'lastBackupAt', Date.now() - 8 * DAY);
    await waitFor(() =>
      expect(screen.getByTestId('backup-banner').textContent).toMatch(/over a week old/i),
    );

    await setSetting(db, 'lastBackupAt', Date.now());
    await waitFor(() => expect(screen.queryByTestId('backup-banner')).toBeNull());
  });

  it('trusts the last verified backup over a newer unverified one', async () => {
    const db = freshDb();
    await createDeck(db, { title: 'D' });
    await setSetting(db, SETTING_KEYS.lastBackupAt, Date.now());
    await setSetting(db, SETTING_KEYS.backupLastVerifiedAt, Date.now() - 8 * DAY);
    renderWithApp(<BackupBanner />, { db });
    expect((await screen.findByTestId('backup-banner')).textContent).toMatch(/over a week old/i);

    await setSetting(db, SETTING_KEYS.backupLastVerifiedAt, Date.now());
    await waitFor(() => expect(screen.queryByTestId('backup-banner')).toBeNull());
  });

  it.each(['never', 'stale'] as const)(
    'snoozes a %s reminder without recording a backup',
    async (status) => {
      const db = freshDb();
      await createDeck(db, { title: 'D' });
      const lastBackup = status === 'stale' ? Date.now() - 8 * DAY : null;
      if (lastBackup !== null) await setSetting(db, SETTING_KEYS.lastBackupAt, lastBackup);
      renderWithApp(<BackupBanner />, { db });
      fireEvent.click(await screen.findByRole('button', { name: 'Remind me in 3 days' }));
      await waitFor(() => expect(screen.queryByTestId('backup-banner')).toBeNull());
      expect(await getSetting(db, SETTING_KEYS.lastBackupAt, null)).toBe(lastBackup);
      expect(await getSetting(db, SETTING_KEYS.backupReminderDismissedAt, null)).toEqual(
        expect.any(Number),
      );
    },
  );

  it('shows the reminder at the three-day boundary and if the clock moves backwards', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const db = freshDb();
    await createDeck(db, { title: 'D' });
    renderWithApp(<BackupBanner />, { db });
    expect(await screen.findByTestId('backup-banner')).toBeTruthy();

    await setSetting(db, SETTING_KEYS.backupReminderDismissedAt, now - 3 * DAY + 1);
    await waitFor(() => expect(screen.queryByTestId('backup-banner')).toBeNull());
    await setSetting(db, SETTING_KEYS.backupReminderDismissedAt, now - 3 * DAY);
    expect(await screen.findByTestId('backup-banner')).toBeTruthy();

    await setSetting(db, SETTING_KEYS.backupReminderDismissedAt, now);
    await waitFor(() => expect(screen.queryByTestId('backup-banner')).toBeNull());
    await setSetting(db, SETTING_KEYS.backupReminderDismissedAt, now + DAY);
    expect(await screen.findByTestId('backup-banner')).toBeTruthy();
  });

  it('keeps the reminder visible and reports a snooze save failure', async () => {
    const db = freshDb();
    await createDeck(db, { title: 'D' });
    renderWithApp(<BackupBanner />, { db });
    const remind = await screen.findByRole('button', { name: 'Remind me in 3 days' });
    vi.spyOn(db.settings, 'put').mockRejectedValueOnce(new Error('disk full'));
    fireEvent.click(remind);
    expect(
      await screen.findByText(/Could not postpone the backup reminder: disk full/),
    ).toBeTruthy();
    expect(screen.getByTestId('backup-banner')).toBeTruthy();
  });
});
