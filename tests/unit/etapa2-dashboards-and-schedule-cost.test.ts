import { describe, expect, it } from '@jest/globals';
import {
  estimateRunsPerMonthFromCron,
  estimateScheduleCost,
} from '../../src/domain/execution/application/services/scheduler/ScheduleCostEstimator.js';
import { evaluateDashboardRefreshToolPolicy } from '../../src/domain/execution/application/services/scheduler/DashboardRefreshPolicy.js';

describe('Etapa 2 — Real Schedule Cost Estimator & Read-Only Dashboard Refresh Policy', () => {
  it('computes accurate monthly runs and non-hardcoded token/cost estimates from cron + prompt', () => {
    expect(estimateRunsPerMonthFromCron('0 * * * *')).toBe(720);
    expect(estimateRunsPerMonthFromCron('0 9 * * *')).toBe(30);
    expect(estimateRunsPerMonthFromCron('0 9 * * 1-5')).toBe(22);
    expect(estimateRunsPerMonthFromCron('0 9 * * 1')).toBe(4);

    const shortPrompt = estimateScheduleCost({
      cron: '0 9 * * 1-5',
      prompt: 'Check status',
    });
    const longPrompt = estimateScheduleCost({
      cron: '0 9 * * 1-5',
      prompt: 'Analyze all open PRs, diff metrics, and release notes. '.repeat(40),
    });

    expect(shortPrompt.runsPerMonth).toBe(22);
    expect(longPrompt.estimatedInputTokens).toBeGreaterThan(shortPrompt.estimatedInputTokens);
    expect(longPrompt.estimatedCostPerRunUsd).toBeGreaterThan(shortPrompt.estimatedCostPerRunUsd);
    expect(longPrompt.estimatedMonthlyCostUsd).toBeGreaterThan(0);
  });

  it('enforces strictly read-only tool policy on scheduled dashboard refresh runs', () => {
    expect(evaluateDashboardRefreshToolPolicy({ toolName: 'update_widget', isReadOnlyTool: false }).allowed).toBe(true);
    expect(evaluateDashboardRefreshToolPolicy({ toolName: 'web_fetch', isReadOnlyTool: true }).allowed).toBe(true);
    expect(evaluateDashboardRefreshToolPolicy({ toolName: 'send_message', isReadOnlyTool: true }).allowed).toBe(false);
    expect(evaluateDashboardRefreshToolPolicy({ toolName: 'handoff', isReadOnlyTool: false }).allowed).toBe(false);
    expect(evaluateDashboardRefreshToolPolicy({ toolName: 'github_create_issue', isReadOnlyTool: false }).allowed).toBe(false);
  });
});
