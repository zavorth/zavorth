import { evaluateTimeRatchet, buildBaselineFromReport } from '../../scripts/test-time-ratchet.mjs';

const baseline = {
  defaultFastBudgetSeconds: 300,
  fastBudgetSeconds: { api: 120 },
};

describe('test time ratchet', () => {
  describe('evaluateTimeRatchet', () => {
    it('flags a fast group that exceeds its budget', () => {
      const report = {
        groups: [{ id: 'security', lane: 'fast', status: 'passed', durationMs: 400_000 }],
      };
      const violations = evaluateTimeRatchet(report, baseline);
      expect(violations).toEqual([{ id: 'security', measuredSeconds: 400, budgetSeconds: 300 }]);
    });

    it('passes fast groups within budget', () => {
      const report = {
        groups: [{ id: 'security', lane: 'fast', status: 'passed', durationMs: 120_000 }],
      };
      expect(evaluateTimeRatchet(report, baseline)).toEqual([]);
    });

    it('ignores slow-lane groups regardless of duration', () => {
      const report = {
        groups: [{ id: 'runtime-agent', lane: 'slow', status: 'passed', durationMs: 3_000_000 }],
      };
      expect(evaluateTimeRatchet(report, baseline)).toEqual([]);
    });

    it('checks a slow group when a full-run budget is declared', () => {
      const report = {
        groups: [{ id: 'runtime-agent', lane: 'slow', status: 'passed', durationMs: 3_100_000 }],
      };
      const budgets = { ...baseline, slowBudgetSeconds: { 'runtime-agent': 3000 } };

      expect(evaluateTimeRatchet(report, budgets)).toEqual([
        { id: 'runtime-agent', measuredSeconds: 3100, budgetSeconds: 3000 },
      ]);
    });

    it('uses the shard budget instead of the full slow budget', () => {
      const report = {
        selection: { shard: '1/2' },
        groups: [{ id: 'platform', lane: 'slow', status: 'passed', durationMs: 1_600_000 }],
      };
      const budgets = {
        ...baseline,
        slowBudgetSeconds: { platform: 2400 },
        shardBudgetSeconds: { platform: 1500 },
      };

      expect(evaluateTimeRatchet(report, budgets)).toEqual([
        { id: 'platform', measuredSeconds: 1600, budgetSeconds: 1500 },
      ]);
    });

    it('uses the per-group override budget when present', () => {
      const report = {
        groups: [{ id: 'api', lane: 'fast', status: 'passed', durationMs: 200_000 }],
      };
      const violations = evaluateTimeRatchet(report, baseline);
      expect(violations).toEqual([{ id: 'api', measuredSeconds: 200, budgetSeconds: 120 }]);
    });

    it('falls back to the default budget for groups without an override', () => {
      const report = {
        groups: [{ id: 'channels', lane: 'fast', status: 'passed', durationMs: 250_000 }],
      };
      expect(evaluateTimeRatchet(report, baseline)).toEqual([]);
    });

    it('handles a report with no groups', () => {
      expect(evaluateTimeRatchet({}, baseline)).toEqual([]);
    });
  });

  describe('buildBaselineFromReport', () => {
    it('adds headroom and rounds budgets up to 30s steps', () => {
      const report = {
        groups: [{ id: 'api', lane: 'fast', status: 'passed', durationMs: 77_000 }],
      };
      const next = buildBaselineFromReport(report, baseline);
      // 77s * 1.25 = 96.25s -> ceil to the next 30s step = 120s.
      expect(next.fastBudgetSeconds.api).toBe(120);
    });

    it('only assigns budgets to fast-lane groups', () => {
      const report = {
        groups: [
          { id: 'api', lane: 'fast', status: 'passed', durationMs: 60_000 },
          { id: 'e2e', lane: 'slow', status: 'passed', durationMs: 900_000 },
        ],
      };
      const next = buildBaselineFromReport(report, baseline);
      expect(Object.keys(next.fastBudgetSeconds)).toEqual(['api']);
    });

    it('preserves the existing default budget', () => {
      const next = buildBaselineFromReport({ groups: [] }, baseline);
      expect(next.defaultFastBudgetSeconds).toBe(300);
    });

    it('preserves slow and shard budgets when refreshing fast measurements', () => {
      const budgets = {
        ...baseline,
        slowBudgetSeconds: { platform: 2400 },
        shardBudgetSeconds: { platform: 1500 },
      };

      const next = buildBaselineFromReport({ groups: [] }, budgets);

      expect(next.slowBudgetSeconds).toEqual({ platform: 2400 });
      expect(next.shardBudgetSeconds).toEqual({ platform: 1500 });
    });

    it('falls back to a 300s default when no baseline exists', () => {
      const next = buildBaselineFromReport({ groups: [] }, null);
      expect(next.defaultFastBudgetSeconds).toBe(300);
    });
  });
});
