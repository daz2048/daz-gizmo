import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { parseBundle } from '@julia-studyfox/core';
import { HomePage } from '../src/HomePage.tsx';
import { buildBackupBundle } from '../src/features/importExport/backup.ts';
import { importBundle } from '../src/features/importExport/importBundle.ts';
import {
  cleanName,
  displayName,
  getProfileName,
  NAME_LIMITS,
  setProfileName,
  shortName,
} from '../src/features/profile/name.ts';
import { NameSettings } from '../src/features/profile/NameSettings.tsx';
import { ProfilePage } from '../src/features/profile/ProfilePage.tsx';
import { freshDb, NOW } from './helpers.ts';
import { renderWithApp } from './render.tsx';

describe('the name', () => {
  it('is tidied: no control or direction characters, single spaces, at most 40 characters', () => {
    expect(cleanName('  Anna \n  Maria\u0007 ')).toBe('Anna Maria');
    expect(cleanName('\u202Eanna')).toBe('anna');
    expect(cleanName('   ')).toBe('');
    expect([...new Intl.Segmenter().segment(cleanName('x'.repeat(60)))]).toHaveLength(
      NAME_LIMITS.max,
    );
  });

  it('is shortened for tight places without cutting an emoji in half', () => {
    expect(shortName('Anna')).toBe('Anna');
    expect(shortName('Maximilianus Aurelius')).toBe('Maximilianus…');
    expect(shortName('👩‍🎓'.repeat(13))).toBe(`${'👩‍🎓'.repeat(12)}…`);
    expect(displayName(undefined)).toEqual({
      name: 'Julia',
      short: 'Julia',
      initial: 'J',
      custom: false,
    });
    expect(displayName('ola')).toMatchObject({ initial: 'O', custom: true });
  });

  it('is saved from Settings, warns when only its start will show, and can go back to the default', async () => {
    const { db } = renderWithApp(<NameSettings />);
    const field = await screen.findByLabelText('Name');
    fireEvent.change(field, { target: { value: 'Konstantynopolitanczykowianeczka' } });
    expect(screen.getByTestId('name-warning').textContent).toContain('first 12 characters');
    expect(screen.getByTestId('name-warning').textContent).toContain('Konstantynop…');
    fireEvent.click(screen.getByRole('button', { name: 'Save name' }));
    await waitFor(async () =>
      expect(await getProfileName(db)).toBe('Konstantynopolitanczykowianeczka'),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Use the default' }));
    await waitFor(async () => expect(await getProfileName(db)).toBeUndefined());
  });

  it('greets you on Home and names your profile once set', async () => {
    const db = freshDb();
    renderWithApp(<HomePage />, { db });
    expect(screen.queryByTestId('greeting')).toBeNull();
    await setProfileName(db, 'Anna-Lena Kowalczyk');
    const greeting = await screen.findByTestId('greeting');
    // Screen readers get the name once; the waving letters are hidden from them.
    expect(greeting.textContent).toMatch(/^Hi, Anna-Lena Ko….*!$/);
    expect(screen.getByTestId('home-name').querySelector('.sr-only')?.textContent).toBe(
      'Anna-Lena Ko…',
    );
    expect(screen.getByTestId('home-name').querySelectorAll('.home-name-letter')).toHaveLength(13);

    renderWithApp(<ProfilePage />, { db });
    await waitFor(() =>
      expect(screen.getByTestId('profile-title').textContent).toBe('Anna-Lena Ko…’s profile'),
    );
  });

  it('travels in backups: a restore brings it back, a merge leaves the local one alone', async () => {
    const source = freshDb();
    await setProfileName(source, 'Zofia');
    const bundle = await buildBackupBundle(source, { now: NOW });
    expect(bundle.settings?.profile).toEqual({ name: 'Zofia' });
    expect(parseBundle(JSON.parse(JSON.stringify(bundle))).ok).toBe(true);

    const merged = freshDb();
    await setProfileName(merged, 'Ola');
    await importBundle(merged, bundle, { mode: 'merge', now: NOW });
    expect(await getProfileName(merged)).toBe('Ola');

    const restored = freshDb();
    await importBundle(restored, bundle, { mode: 'replace', now: NOW });
    expect(await getProfileName(restored)).toBe('Zofia');
  });
});
