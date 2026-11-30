import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ComingSoonPage } from '../src/features/comingSoon/ComingSoonPage.tsx';
import {
  COMING_SOON,
  comingSoonPath,
  comingSoonTitle,
  isComingSoonSlug,
} from '../src/features/comingSoon/features.ts';
import { buildInfo } from '../src/features/releases/buildInfo.ts';
import { ISSUES_URL, REPO_URL, newIssueUrl } from '../src/lib/project.ts';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/coming-soon/:feature" element={<ComingSoonPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('coming soon registry', () => {
  it('gives every item its own address and a readable title', () => {
    const slugs = Object.keys(COMING_SOON);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(isComingSoonSlug(slug)).toBe(true);
      expect(comingSoonPath(slug as keyof typeof COMING_SOON)).toBe(`/coming-soon/${slug}`);
      expect(comingSoonTitle(slug).length).toBeGreaterThan(2);
    }
  });

  it('still gives an unknown or inherited name a sensible title', () => {
    expect(isComingSoonSlug('toString')).toBe(false);
    expect(comingSoonTitle('some-new_thing')).toBe('Some new thing');
    expect(comingSoonTitle(undefined)).toBe('This page');
  });
});

describe('<ComingSoonPage>', () => {
  it('says the feature is in progress and points to GitHub issues', () => {
    renderAt('/coming-soon/social');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Social is not ready yet');
    expect(screen.getByText(/come back later, or leave a comment on GitHub issues/)).toBeTruthy();
    const suggest = screen.getByRole('link', { name: 'Suggest this on GitHub' });
    expect(suggest.getAttribute('href')).toBe(newIssueUrl('Social'));
    expect(suggest.getAttribute('target')).toBe('_blank');
    expect(suggest.getAttribute('rel')).toContain('noopener');
    expect(screen.getByRole('link', { name: 'See all issues' }).getAttribute('href')).toBe(
      ISSUES_URL,
    );
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('/');
  });

  it('shows the running version and commit so a stale build can be spotted', () => {
    renderAt('/coming-soon/profile');
    const diagnostics = screen.getByTestId('build-diagnostics');
    expect(diagnostics.textContent).toContain(buildInfo.version);
    expect(diagnostics.textContent).toContain(buildInfo.commit || 'unknown');
    expect(diagnostics.textContent).toContain('/coming-soon/profile');
  });

  it('prefills a new issue that names the feature', () => {
    const url = new URL(newIssueUrl('Study groups'));
    expect(`${url.origin}${url.pathname}`).toBe(`${REPO_URL}/issues/new`);
    expect(url.searchParams.get('title')).toBe('Feature request: Study groups');
    expect(url.searchParams.get('body')).toContain('Study groups');
  });
});
