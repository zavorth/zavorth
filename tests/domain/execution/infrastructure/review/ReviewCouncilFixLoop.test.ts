import {
  decideCouncilFixRound,
  REVIEW_COUNCIL_MAX_FIX_ROUNDS,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilFixLoop.js';
import type {
  GovernedReviewVerifiedFinding,
} from '../../../../../src/domain/execution/infrastructure/review/GovernedReviewTypes.js';
import type { ReviewCouncilReconciliation } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

function reconciliation(severities: Array<'critical' | 'high' | 'medium' | 'low' | 'info'>): ReviewCouncilReconciliation {
  const groups = severities.map((severity, index) => ({
    id: `group-${index}`,
    file: `src/file-${index}.ts`,
    line: index + 1,
    title: `Finding ${index}`,
    severity,
    confidence: 80,
    reviewerIds: ['correctness'],
    agreementCount: 1,
    findings: [] as GovernedReviewVerifiedFinding[],
  }));
  return {
    groups,
    challenges: [],
    dismissed: [],
    survivingSeverities: severities,
    verdict: severities.some((severity) => severity === 'critical' || severity === 'high') ? 'revise' : 'approved',
    maxDebateRounds: 1,
    summary: 'test reconciliation',
  };
}

describe('decideCouncilFixRound', () => {
  it('completes when the council approves', () => {
    const decision = decideCouncilFixRound({
      round: 1,
      reconciliation: reconciliation(['low', 'info']),
      previousSurvivingSeverities: null,
      approvalAvailable: true,
    });

    expect(decision.action).toBe('complete');
  });

  it('requests fixes on a first revise round when approval is available', () => {
    const decision = decideCouncilFixRound({
      round: 1,
      reconciliation: reconciliation(['critical', 'medium']),
      previousSurvivingSeverities: null,
      approvalAvailable: true,
    });

    expect(decision.action).toBe('request-fixes');
    expect(decision.blockingCount).toBe(1);
  });

  it('keeps requesting fixes while severity declines', () => {
    const decision = decideCouncilFixRound({
      round: 2,
      reconciliation: reconciliation(['high']),
      previousSurvivingSeverities: ['critical', 'high'],
      approvalAvailable: true,
    });

    expect(decision.action).toBe('request-fixes');
  });

  it('stops when severity does not decline because the fix missed the cause', () => {
    const decision = decideCouncilFixRound({
      round: 2,
      reconciliation: reconciliation(['critical']),
      previousSurvivingSeverities: ['critical'],
      approvalAvailable: true,
    });

    expect(decision.action).toBe('stop');
    expect(decision.reason).toContain('missed the cause');
  });

  it('stops at the maximum round budget', () => {
    const decision = decideCouncilFixRound({
      round: REVIEW_COUNCIL_MAX_FIX_ROUNDS,
      reconciliation: reconciliation(['high']),
      previousSurvivingSeverities: ['critical'],
      approvalAvailable: true,
    });

    expect(decision.action).toBe('stop');
    expect(decision.reason).toContain('maximum council rounds');
  });

  it('stops without approval instead of applying fixes silently', () => {
    const decision = decideCouncilFixRound({
      round: 1,
      reconciliation: reconciliation(['critical']),
      previousSurvivingSeverities: null,
      approvalAvailable: false,
    });

    expect(decision.action).toBe('stop');
    expect(decision.reason).toContain('no operator approval');
  });
});
