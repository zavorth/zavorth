import { GovernanceMetricsLedger, resetSharedGovernanceMetricsForTests, sharedGovernanceMetrics } from '../../../src/domain/observability/governanceMetrics.js';

describe('GovernanceMetricsLedger', () => {
  it('reports null rates without data', () => {
    const snapshot = new GovernanceMetricsLedger().snapshot();
    expect(snapshot.policy.total).toBe(0);
    expect(snapshot.policy.allowRate).toBeNull();
    expect(snapshot.patch.successRate).toBeNull();
    expect(snapshot.condenser.savedRatio).toBeNull();
    expect(snapshot.isolation.avgProvisionMs).toBeNull();
    expect(snapshot.feedback.falsePositiveRate).toBeNull();
  });

  it('aggregates policy outcomes and suspensions', () => {
    const ledger = new GovernanceMetricsLedger();
    ledger.recordPolicyDecision('allow', false);
    ledger.recordPolicyDecision('allow', false);
    ledger.recordPolicyDecision('hard_deny', true);
    ledger.recordPolicyDecision('soft_deny', false);
    ledger.recordFastReject();
    const policy = ledger.snapshot().policy;
    expect(policy.total).toBe(4);
    expect(policy.allow).toBe(2);
    expect(policy.allowRate).toBe(0.5);
    expect(policy.hardDenyRate).toBe(0.25);
    expect(policy.fastReject).toBe(1);
    expect(policy.suspensions).toBe(1);
  });

  it('tracks patch first-try rate per strategy', () => {
    const ledger = new GovernanceMetricsLedger();
    ledger.recordPatchOutcome({ strategy: 'hashline-anchor', success: true, attemptsUsed: 1 });
    ledger.recordPatchOutcome({ strategy: 'context-fuzzy', success: true, attemptsUsed: 2 });
    ledger.recordPatchOutcome({ strategy: 'hybrid-patch', success: false, attemptsUsed: 3 });
    const patch = ledger.snapshot().patch;
    expect(patch.total).toBe(3);
    expect(patch.successRate).toBeCloseTo(0.6667, 4);
    expect(patch.firstTry).toBe(1);
    expect(patch.byStrategy['hashline-anchor']).toEqual({ attempts: 1, success: 1 });
  });

  it('measures condenser savings and isolation mix', () => {
    const ledger = new GovernanceMetricsLedger();
    ledger.recordCondenser({ charsBefore: 1000, charsAfter: 100 });
    ledger.recordIsolation({ backend: 'copy', fallbackFrom: null, durationMs: 120 });
    ledger.recordIsolation({ backend: 'copy', fallbackFrom: 'git-worktree', durationMs: 80 });
    ledger.recordExecutionTier('container');
    const snapshot = ledger.snapshot();
    expect(snapshot.condenser.savedRatio).toBe(0.9);
    expect(snapshot.isolation.provisions).toBe(2);
    expect(snapshot.isolation.byBackend).toEqual({ copy: 2 });
    expect(snapshot.isolation.fallbacks).toBe(1);
    expect(snapshot.isolation.avgProvisionMs).toBe(100);
    expect(snapshot.execution.byTier).toEqual({ container: 1 });
  });

  it('measures operator feedback without storing payloads', () => {
    const ledger = new GovernanceMetricsLedger();
    ledger.recordFeedback(true);
    ledger.recordFeedback(true);
    ledger.recordFeedback(false);
    expect(ledger.snapshot().feedback.falsePositiveRate).toBeCloseTo(0.3333, 4);
  });

  it('resets cleanly and isolates the shared instance per reset', () => {
    const ledger = new GovernanceMetricsLedger();
    ledger.recordPolicyDecision('allow', false);
    ledger.reset();
    expect(ledger.snapshot().policy.total).toBe(0);
    resetSharedGovernanceMetricsForTests();
    const shared = sharedGovernanceMetrics();
    shared.recordPolicyDecision('hard_deny', false);
    expect(sharedGovernanceMetrics().snapshot().policy.hardDeny).toBe(1);
    resetSharedGovernanceMetricsForTests();
    expect(sharedGovernanceMetrics().snapshot().policy.total).toBe(0);
  });
});
