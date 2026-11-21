import { summarizeTestReports } from '../../scripts/test-metrics.mjs';

function report({
  runId,
  createdAt,
  mode = 'full',
  shard = null,
  status = 'passed',
  durationMs = 600_000,
}: {
  runId: string;
  createdAt: string;
  mode?: string;
  shard?: string | null;
  status?: string;
  durationMs?: number;
}) {
  return {
    createdAt,
    context: { runId },
    totalDurationMs: durationMs,
    selection: { mode, shard },
    groups: [{ id: 'platform', status, durationMs }],
  };
}

describe('test metrics summary', () => {
  it('summarizes reports and orders the slowest groups first', () => {
    const reports = [
      report({ runId: '1', createdAt: '2026-11-20T01:00:00Z', durationMs: 100_000 }),
      report({ runId: '2', createdAt: '2026-11-21T01:00:00Z', durationMs: 300_000 }),
    ];

    const summary = summarizeTestReports(reports, '2026-11-21T02:00:00Z');

    expect(summary.totals).toEqual({
      reports: 2,
      groups: 2,
      failedGroups: 0,
      fullFallbacks: 0,
      totalDurationMs: 400_000,
    });
    expect(summary.slowest.map((row: { durationMs: number }) => row.durationMs)).toEqual([300_000, 100_000]);
  });

  it('records status transitions and duration trends across comparable runs', () => {
    const reports = [
      report({ runId: '1', createdAt: '2026-11-19T01:00:00Z', durationMs: 600_000 }),
      report({ runId: '2', createdAt: '2026-11-20T01:00:00Z', status: 'failed', durationMs: 900_000 }),
      report({ runId: '3', createdAt: '2026-11-21T01:00:00Z', durationMs: 1_200_000 }),
    ];

    const summary = summarizeTestReports(reports);

    expect(summary.statusTransitions).toEqual([
      {
        groupId: 'platform',
        shard: null,
        from: { runId: '1', status: 'passed' },
        to: { runId: '2', status: 'failed' },
      },
      {
        groupId: 'platform',
        shard: null,
        from: { runId: '2', status: 'failed' },
        to: { runId: '3', status: 'passed' },
      },
    ]);
    expect(summary.durationTrends.map((trend: { deltaPercent: number }) => trend.deltaPercent)).toEqual([
      50,
      33.3,
    ]);
  });

  it('keeps affected reports out of historical comparisons', () => {
    const reports = [
      report({ runId: '1', createdAt: '2026-11-20T01:00:00Z', mode: 'affected' }),
      report({ runId: '2', createdAt: '2026-11-21T01:00:00Z', mode: 'affected', status: 'failed' }),
    ];

    const summary = summarizeTestReports(reports);

    expect(summary.totals.failedGroups).toBe(1);
    expect(summary.statusTransitions).toEqual([]);
    expect(summary.durationTrends).toEqual([]);
  });

  it('counts full fallbacks and compares matching shard executions', () => {
    const reports = [
      report({ runId: '1', createdAt: '2026-11-20T01:00:00Z', mode: 'full-fallback', shard: '1/2' }),
      report({ runId: '2', createdAt: '2026-11-21T01:00:00Z', shard: '1/2', durationMs: 900_000 }),
    ];

    const summary = summarizeTestReports(reports);

    expect(summary.totals.fullFallbacks).toBe(1);
    expect(summary.durationTrends).toHaveLength(1);
    expect(summary.durationTrends[0]).toMatchObject({ shard: '1/2', deltaMs: 300_000 });
  });

  it('handles reports without groups', () => {
    expect(summarizeTestReports([{ groups: [], totalDurationMs: 10 }])).toMatchObject({
      totals: { reports: 1, groups: 0, totalDurationMs: 10 },
      slowest: [],
      statusTransitions: [],
      durationTrends: [],
    });
  });
});
