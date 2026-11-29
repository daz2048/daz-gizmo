import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createDeck, setSetting } from '../src/db/index.ts';
import { BackupBanner } from '../src/features/importExport/BackupBanner.tsx';
import { DAY, freshDb } from './helpers.ts';
import { renderWithApp } from './render.tsx';

describe('<BackupBanner>', () => {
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
});
