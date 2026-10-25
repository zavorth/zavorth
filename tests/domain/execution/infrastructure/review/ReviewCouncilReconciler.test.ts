import { reconcileCouncilFindings } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilReconciler.js';
import type {
  GovernedReviewSeverity,
  GovernedReviewVerifiedFinding,
} from '../../../../../src/domain/execution/infrastructure/review/GovernedReviewTypes.js';

type VerificationStatus = GovernedReviewVerifiedFinding['verification']['status'];

function finding(input: {
  id: string;
  title: string;
  severity: GovernedReviewSeverity;
  sourceAgentId: string;
  file?: string;
  line?: number;
  status?: VerificationStatus;
  confidence?: number;
}): GovernedReviewVerifiedFinding {
  const status = input.status ?? 'accepted';
  return {
    id: input.id,
    title: input.title,
    severity: input.severity,
    confidence: input.confidence ?? 70,
    ...(input.file ? { file: input.file } : {}),
    ...(input.line ? { line: input.line } : {}),
    evidence: ['src/auth.ts:42'],
    recommendation: 'Guard the caller and add a regression test.',
    sourceAgentId: input.sourceAgentId,
    tags: [],
    metadata: {},
    verification: {
      source: 'ReviewFindingVerifier',
      status,
      originalConfidence: input.confidence ?? 70,
      adjustedConfidence: input.confidence ?? 70,
      acceptedThreshold: 80,
      humanReviewThreshold: 60,
      reasons: status === 'needs-human-review' ? ['evidence-not-located'] : ['accepted-threshold-met'],
    },
  };
}

const reviewerIdByRoleId = {
  'council-correctness': 'correctness',
  'council-security': 'security',
  'council-regression': 'regression',
  'council-policy': 'policy',
  'council-robustness': 'robustness',
  'council-migrations': 'migrations',
};

describe('reconcileCouncilFindings', () => {
  it('merges independent reviewers on the same location and raises confidence once', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Missing auth check', severity: 'high', sourceAgentId: 'council-correctness', file: 'src/auth.ts', line: 42, confidence: 82 }),
        finding({ id: 'f2', title: 'Missing auth check', severity: 'high', sourceAgentId: 'council-security', file: 'src/auth.ts', line: 42, confidence: 84 }),
      ],
      reviewerIdByRoleId,
    });

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].agreementCount).toBe(2);
    expect(result.groups[0].reviewerIds).toEqual(['correctness', 'security']);
    expect(result.groups[0].confidence).toBe(84 + 8);
    expect(result.challenges).toEqual([]);
    expect(result.verdict).toBe('revise');
  });

  it('supports reviewers the registry added, unchanged by the engine', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Missing rollback', severity: 'critical', sourceAgentId: 'council-migrations', file: 'migrations/001.sql', line: 3 }),
      ],
      reviewerIdByRoleId,
    });

    expect(result.groups[0].reviewerIds).toEqual(['migrations']);
    expect(result.verdict).toBe('revise');
  });

  it('challenges the outlier reviewer when independent reviewers disagree on severity', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Token compared with ==', severity: 'high', sourceAgentId: 'council-correctness', file: 'src/token.ts', line: 12, confidence: 82 }),
        finding({ id: 'f2', title: 'Token compared with ==', severity: 'high', sourceAgentId: 'council-security', file: 'src/token.ts', line: 12, confidence: 82 }),
        finding({ id: 'f3', title: 'Token compared with ==', severity: 'info', sourceAgentId: 'council-policy', file: 'src/token.ts', line: 12, confidence: 82 }),
      ],
      reviewerIdByRoleId,
    });

    const conflict = result.challenges.find((challenge) => challenge.reason === 'cross-reviewer-conflict');
    expect(conflict?.challengedRoleId).toBe('council-policy');
    expect(conflict?.counterEvidence).toContain('high');
  });

  it('challenges a finding the verifier could not confirm', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Possible SQL injection', severity: 'critical', sourceAgentId: 'council-security', file: 'src/db.ts', line: 88, status: 'needs-human-review', confidence: 65 }),
      ],
      reviewerIdByRoleId,
    });

    expect(result.challenges[0].reason).toBe('verifier-doubt');
    expect(result.challenges[0].challenge).toContain('Defend with code evidence or retract');
  });

  it('records verification dismissals with their reason and reviewer', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Phantom null deref', severity: 'high', sourceAgentId: 'council-correctness', file: 'src/a.ts', line: 1, status: 'discarded', confidence: 20 }),
      ],
      reviewerIdByRoleId,
    });

    expect(result.dismissed[0]).toMatchObject({ reviewerId: 'correctness' });
    expect(result.groups).toEqual([]);
    expect(result.verdict).toBe('approved');
  });

  it('blocks approval while a critical or high group survives and approves otherwise', () => {
    const blocking = reconcileCouncilFindings({
      findings: [finding({ id: 'f1', title: 'Data loss on rollback', severity: 'critical', sourceAgentId: 'council-policy', file: 'src/migrate.ts', line: 3 })],
      reviewerIdByRoleId,
    });
    const clean = reconcileCouncilFindings({
      findings: [finding({ id: 'f2', title: 'Comment drift', severity: 'low', sourceAgentId: 'council-policy', file: 'src/readme.md', line: 9 })],
      reviewerIdByRoleId,
    });

    expect(blocking.verdict).toBe('revise');
    expect(clean.verdict).toBe('approved');
  });

  it('carries the debate round budget into the reconciliation', () => {
    const result = reconcileCouncilFindings({
      findings: [finding({ id: 'f1', title: 'Possible SQL injection', severity: 'critical', sourceAgentId: 'council-security', file: 'src/db.ts', line: 88, status: 'needs-human-review', confidence: 65 })],
      reviewerIdByRoleId,
      maxDebateRounds: 3,
    });

    expect(result.maxDebateRounds).toBe(3);
    expect(result.summary).toContain('debate rounds allowed per challenge: 3');
  });
});
