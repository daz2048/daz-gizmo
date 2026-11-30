import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  noteHidden,
  noticeVisible,
  RESTARTED_VISIBLE_MS,
  trackService,
} from '../src/features/service/restartNotice.ts';
import {
  ServiceNotices,
  type ServiceNoticesProps,
} from '../src/features/service/ServiceBanner.tsx';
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
  devServerPid: 2,
  lastRestart: null,
  service: null,
  serviceKey: null,
  relaunch: null,
  data: [],
};

function show(
  snapshot: Partial<Snapshot>,
  remainingMs: number | null = null,
  dismissed: string[] = [],
  extra: Partial<Pick<ServiceNoticesProps, 'restarted' | 'noteHidden'>> = {},
) {
  const handlers = {
    onRestartNow: vi.fn(),
    onSkip: vi.fn(),
    onDismiss: vi.fn(),
    onRefresh: vi.fn(),
    onDismissRestarted: vi.fn(),
    onRelaunch: vi.fn(),
    onNoteLater: vi.fn(),
    onNoteDismiss: vi.fn(),
  };
  renderWithApp(
    <ServiceNotices
      snapshot={{ ...base, ...snapshot }}
      remainingMs={remainingMs}
      dismissed={dismissed}
      restarted={extra.restarted ?? null}
      noteHidden={extra.noteHidden ?? false}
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

  it('says when and why the dev server restarted, with Refresh and Dismiss', () => {
    const h = show(
      {
        restarts: 1,
        lastRestart: {
          id: 1,
          trigger: 'command line',
          reasons: [],
          install: false,
          step: 'done',
          startedAt: 1_000,
          finishedAt: 5_200,
          error: null,
        },
      },
      null,
      [],
      { restarted: { kind: 'restart', previousPid: 1, visibleSince: 0, dismissed: false } },
    );
    expect(screen.getByTestId('service-restarted').textContent).toMatch(
      /Dev server restarted at .+ \(from the command line, took 4\.2 s\)\. Refresh the page/,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Refresh page' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(h.onRefresh).toHaveBeenCalledOnce();
    expect(h.onDismissRestarted).toHaveBeenCalledOnce();
  });

  it('lets the user relaunch, postpone or dismiss a service script change', () => {
    const changed = { service: 'service script changed (main.ts). Relaunch…', serviceKey: 'k' };
    const h = show(changed);
    expect(screen.getByTestId('service-note').textContent).toMatch(/Service update ready/);
    fireEvent.click(screen.getByRole('button', { name: 'Restart service' }));
    fireEvent.click(screen.getByRole('button', { name: 'Later' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(h.onRelaunch).toHaveBeenCalledOnce();
    expect(h.onNoteLater).toHaveBeenCalledOnce();
    expect(h.onNoteDismiss).toHaveBeenCalledOnce();
  });

  it('hides a postponed script note and reports a failed relaunch', () => {
    show({ service: 'changed', serviceKey: 'k' }, null, [], { noteHidden: true });
    expect(screen.queryByTestId('service-note')).toBeNull();
    show({ relaunch: { step: 'failed', error: 'the new service code does not load', at: 1 } });
    expect(screen.getByRole('alert').textContent).toMatch(
      /not relaunched.*does not load.*keeps running/,
    );
  });
});

describe('restart tracking', () => {
  const running = { ...base, pid: 10, restarts: 2 };

  it('sets a baseline first, then notices a restart once the app runs again', () => {
    const first = trackService(null, running, 0);
    expect(first.notice).toBeNull();
    const restarting = trackService(first, { ...running, restarts: 3, phase: 'starting' }, 100);
    expect(restarting.notice).toMatchObject({ kind: 'restart', visibleSince: null });
    expect(noticeVisible(restarting.notice, 100)).toBe(false);
    const back = trackService(restarting, { ...running, restarts: 3 }, 2_000);
    expect(noticeVisible(back.notice, 2_000)).toBe(true);
    expect(noticeVisible(back.notice, 2_000 + RESTARTED_VISIBLE_MS)).toBe(false);
  });

  it('calls a new service pid a relaunch', () => {
    const seen = trackService(
      trackService(null, running, 0),
      { ...running, pid: 11, restarts: 0 },
      5,
    );
    expect(seen.notice).toMatchObject({ kind: 'relaunch', previousPid: 10, visibleSince: 5 });
  });

  it('hides the script note only for the same change, and a snooze runs out', () => {
    expect(noteHidden('k', { key: 'k', until: null }, 0)).toBe(true);
    expect(noteHidden('k2', { key: 'k', until: null }, 0)).toBe(false);
    expect(noteHidden('k', { key: 'k', until: 100 }, 50)).toBe(true);
    expect(noteHidden('k', { key: 'k', until: 100 }, 150)).toBe(false);
  });
});
