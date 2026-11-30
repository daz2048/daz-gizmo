import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ServiceNotices } from '../src/features/service/ServiceBanner.tsx';
import type { Snapshot } from '../src/features/service/useDevService.ts';
import { renderWithApp } from './render.tsx';

const base: Snapshot = {
  version: 'test',
  phase: 'running',
  pid: 1,
  startedAt: 0,
  restarts: 0,
  lastError: null,
  appUrl: 'http://localhost:5173',
  clients: 1,
  restart: null,
  service: null,
  data: [],
};

function show(
  snapshot: Partial<Snapshot>,
  remainingMs: number | null = null,
  dismissed: string[] = [],
) {
  const handlers = { onRestartNow: vi.fn(), onSkip: vi.fn(), onDismiss: vi.fn() };
  renderWithApp(
    <ServiceNotices
      snapshot={{ ...base, ...snapshot }}
      remainingMs={remainingMs}
      dismissed={dismissed}
      {...handlers}
    />,
  );
  return handlers;
}

describe('<ServiceNotices>', () => {
  it('renders nothing when the service has nothing to say', () => {
    show({});
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.querySelector('aside')).toBeNull();
  });

  it('counts down to a restart and offers Restart now and Skip', () => {
    const h = show(
      {
        restart: {
          reasons: ['dependencies changed (package.json)'],
          install: true,
          restartInMs: 42_000,
          skipped: false,
        },
      },
      41_200,
    );
    expect(screen.getByTestId('service-seconds').textContent).toBe('42');
    expect(screen.getByTestId('service-countdown').textContent).toMatch(/package\.json/);
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restart now' }));
    expect(h.onSkip).toHaveBeenCalledOnce();
    expect(h.onRestartNow).toHaveBeenCalledOnce();
  });

  it('keeps a skipped restart visible without a countdown', () => {
    show({
      restart: {
        reasons: ['build config changed'],
        install: false,
        restartInMs: null,
        skipped: true,
      },
    });
    expect(screen.getByTestId('service-skipped')).toBeTruthy();
    expect(screen.queryByTestId('service-countdown')).toBeNull();
  });

  it('announces new card files with counts and can dismiss them', () => {
    const notice = {
      id: 'data/bundles/x.json:abc',
      path: 'data/bundles/x.json',
      kind: 'bundle' as const,
      status: 'new' as const,
      decks: 1,
      cards: 2013,
      detectedAt: 0,
    };
    const h = show({ data: [notice] });
    expect(screen.getByTestId('service-data').textContent).toMatch(
      /Card file added: bundles\/x\.json \(1 deck, 2013 cards\)/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(h.onDismiss).toHaveBeenCalledWith(notice.id);
  });

  it('hides data notices that were dismissed before', () => {
    show(
      {
        data: [
          {
            id: 'a',
            path: 'data/backups/b.json',
            kind: 'backup',
            status: 'changed',
            decks: 1,
            cards: 1,
            detectedAt: 0,
          },
        ],
      },
      null,
      ['a'],
    );
    expect(screen.queryByTestId('service-data')).toBeNull();
  });

  it('reports a failed dev server', () => {
    show({ phase: 'failed', lastError: 'dev server crashed 5 times' });
    expect(screen.getByRole('alert').textContent).toMatch(/not running.*crashed 5 times/);
  });
});
