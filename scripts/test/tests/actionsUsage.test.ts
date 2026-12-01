import { describe, expect, it } from 'vitest';
import { collectUsage, formatReport, type Fetch } from '../../ci/actions-usage.ts';

const job = (start: string, end: string | null) => ({
  started_at: `2026-12-01T${start}Z`,
  completed_at: end === null ? null : `2026-12-01T${end}Z`,
});

/** A fake gh api: two Pages runs and one CI run, plus a job still in progress. */
function fakeApi(isPrivate: boolean): { fetch: Fetch; paths: string[] } {
  const paths: string[] = [];
  const bodies: Record<string, unknown> = {
    'repos/o/r': { private: isPrivate },
    'repos/o/r/actions/runs?created=2026-12-01..2026-12-31&per_page=100&page=1': {
      total_count: 3,
      workflow_runs: [
        { id: 1, name: 'Pages' },
        { id: 2, name: 'CI' },
        { id: 3, name: 'Pages' },
      ],
    },
    'repos/o/r/actions/runs/1/jobs?filter=all&per_page=100': {
      jobs: [job('10:00:00', '10:01:40'), job('10:01:45', '10:01:55')],
    },
    'repos/o/r/actions/runs/2/jobs?filter=all&per_page=100': {
      jobs: [job('11:00:00', '11:03:00'), job('11:03:00', '11:03:00')],
    },
    'repos/o/r/actions/runs/3/jobs?filter=all&per_page=100': { jobs: [job('12:00:00', null)] },
  };
  return {
    paths,
    fetch: (path) => {
      paths.push(path);
      if (!(path in bodies)) throw new Error(`unexpected ${path}`);
      return Promise.resolve(bodies[path]);
    },
  };
}

const NOW = new Date('2026-12-11T00:00:00Z');

describe('actions:usage', () => {
  it('totals runner minutes and rounds each job up as a private repository is billed', async () => {
    const report = await collectUsage(fakeApi(true).fetch, 'o/r', '2026-12', 2000, NOW);
    expect(report.workflows.map((w) => [w.workflow, w.runs, w.jobs, w.billedIfPrivate])).toEqual([
      // 1m40s and 10s round up to 2 + 1; the job still running counts 0.
      ['Pages', 2, 3, 3],
      ['CI', 1, 2, 3],
    ]);
    expect(report.runnerMinutes).toBeCloseTo(290 / 60, 5);
    expect(report.billed).toBe(6);
    expect(report.projected).toBe(19);
  });

  it('bills nothing on a public repository and never warns', async () => {
    const report = await collectUsage(fakeApi(false).fetch, 'o/r', '2026-12', 8, NOW);
    expect(report.billed).toBe(0);
    expect(report.billedIfPrivate).toBe(6);
    expect(formatReport(report).atRisk).toBe(false);
  });

  it('warns on a private repository from 75% of the limit, by the month-end projection too', async () => {
    const atLimit = (limit: number) =>
      collectUsage(fakeApi(true).fetch, 'o/r', '2026-12', limit, NOW).then(formatReport);
    expect((await atLimit(8)).atRisk).toBe(true);
    // Billed 6 is below 75% of 25, but the projection of 19 reaches it.
    expect((await atLimit(25)).atRisk).toBe(true);
    const safe = await atLimit(26);
    expect(safe.atRisk).toBe(false);
    expect(safe.lines.join('\n')).toContain('Billed this month: 6 min (23% of 26)');
  });

  it('does not project a past month', async () => {
    const report = await collectUsage(
      fakeApi(true).fetch,
      'o/r',
      '2026-12',
      2000,
      new Date('2027-01-05T00:00:00Z'),
    );
    expect(report.projected).toBeNull();
  });

  it('rejects a malformed month before calling GitHub', async () => {
    const api = fakeApi(true);
    await expect(collectUsage(api.fetch, 'o/r', '2026-13', 2000)).rejects.toThrow('YYYY-MM');
    expect(api.paths).toEqual([]);
  });
});
