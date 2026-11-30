import { fireEvent, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInfo } from '../src/features/releases/buildInfo.ts';
import { parseReleaseNotes, releases } from '../src/features/releases/releaseNotes.ts';
import { Route, Routes } from 'react-router-dom';
import { HomePage } from '../src/HomePage.tsx';
import { ReleaseNotesPage } from '../src/features/releases/ReleaseNotesPage.tsx';
import { renderWithApp } from './render.tsx';

const rootPackage = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
) as { version: string };

describe('CHANGELOG.md', () => {
  it('starts with the package.json version, and each merged PR adds one minor step', () => {
    expect(releases[0]?.version).toBe(rootPackage.version);
    expect(buildInfo.version).toBe(rootPackage.version);
    releases.forEach((r, i) => {
      expect(r.version, r.version).toBe(`0.${releases.length - i}.0`);
      expect(r.date, r.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.pr, r.version).toBeGreaterThan(0);
      expect(r.notes, r.version).toMatch(/^- /);
    });
  });

  it('reads the title, date, PR and notes of a release', () => {
    const [r] = parseReleaseNotes(
      '# x\n\n## 1.2.3 — Title\n\n_2026-01-02 · PR #7_\n\n- one\n  wrapped\n- two\n',
    );
    expect(r).toEqual({
      version: '1.2.3',
      title: 'Title',
      date: '2026-01-02',
      pr: 7,
      notes: '- one wrapped\n- two',
    });
  });
});

describe('version link', () => {
  it('shows the version on Home and opens the release notes with this version marked', async () => {
    renderWithApp(
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="releases" element={<ReleaseNotesPage />} />
      </Routes>,
    );
    const link = await screen.findByTestId('version-link');
    expect(link.textContent).toContain(`Version ${rootPackage.version}`);
    fireEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Release notes' })).toBeTruthy();
    const items = screen.getAllByTestId('release');
    expect(items).toHaveLength(releases.length);
    expect(items[0]?.textContent).toContain('This version');
    expect(items[0]?.textContent).toContain(`Pull request #${releases[0]?.pr}`);
  });
});
