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
  evidence?: string[];
}): GovernedReviewVerifiedFinding {
  const status = input.status ?? 'accepted';
  return {
    id: input.id,
    title: input.title,
    severity: input.severity,
    confidence: input.confidence ?? 70,
    ...(input.file ? { file: input.file } : {}),
    ...(input.line ? { line: input.line } : {}),
    evidence: input.evidence ?? ['src/auth.ts:42'],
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

const lensByRoleId = {
  'council-correctness': 'correctness' as const,
  'council-security': 'security' as const,
  'council-regression': 'regression' as const,
  'council-policy': 'policy' as const,
  'council-robustness': 'robustness' as const,
};

describe('reconcileCouncilFindings', () => {
  it('merges independent flags on the same location and raises confidence once', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Missing auth check', severity: 'high', sourceAgentId: 'council-correctness', file: 'src/auth.ts', line: 42, confidence: 82 }),
        finding({ id: 'f2', title: 'Missing auth check', severity: 'high', sourceAgentId: 'council-security', file: 'src/auth.ts', line: 42, confidence: 84 }),
      ],
      lensByRoleId,
    });

    expect(result.groups).toHaveLength(1);
    expect(result.groups[0].agreementCount).toBe(2);
    expect(result.groups[0].lenses).toEqual(['correctness', 'security']);
    expect(result.groups[0].confidence).toBe(84 + 8);
    expect(result.challenges).toEqual([]);
    expect(result.verdict).toBe('revise');
  });

  it('keeps findings on different locations as separate groups', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Race on cache write', severity: 'medium', sourceAgentId: 'council-correctness', file: 'src/cache.ts', line: 10 }),
        finding({ id: 'f2', title: 'Unbounded retry loop', severity: 'low', sourceAgentId: 'council-robustness', file: 'src/net.ts', line: 7 }),
      ],
      lensByRoleId,
    });

    expect(result.groups).toHaveLength(2);
    expect(result.groups.map((group) => group.severity)).toEqual(['medium', 'low']);
    expect(result.verdict).toBe('approved');
  });

  it('challenges the outlier lens when independent lenses disagree on severity', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Token compared with ==', severity: 'high', sourceAgentId: 'council-correctness', file: 'src/token.ts', line: 12, confidence: 82 }),
        finding({ id: 'f2', title: 'Token compared with ==', severity: 'high', sourceAgentId: 'council-security', file: 'src/token.ts', line: 12, confidence: 82 }),
        finding({ id: 'f3', title: 'Token compared with ==', severity: 'info', sourceAgentId: 'council-policy', file: 'src/token.ts', line: 12, confidence: 82 }),
      ],
      lensByRoleId,
    });

    const conflict = result.challenges.find((challenge) => challenge.reason === 'cross-lens-conflict');
    expect(conflict).toBeDefined();
    expect(conflict?.challengedRoleId).toBe('council-policy');
    expect(conflict?.counterEvidence).toContain('high');
    expect(result.groups[0].severity).toBe('high');
  });

  it('challenges a finding the verifier could not confirm', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Possible SQL injection', severity: 'critical', sourceAgentId: 'council-security', file: 'src/db.ts', line: 88, status: 'needs-human-review', confidence: 65 }),
      ],
      lensByRoleId,
    });

    expect(result.challenges).toHaveLength(1);
    expect(result.challenges[0].reason).toBe('verifier-doubt');
    expect(result.challenges[0].challenge).toContain('Defend with code evidence or retract');
  });

  it('records verification dismissals with their reason instead of dropping them silently', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Phantom null deref', severity: 'high', sourceAgentId: 'council-correctness', file: 'src/a.ts', line: 1, status: 'discarded', confidence: 20 }),
      ],
      lensByRoleId,
    });

    expect(result.dismissed).toHaveLength(1);
    expect(result.dismissed[0].reason).toBe('accepted-threshold-met');
    expect(result.groups).toEqual([]);
    expect(result.verdict).toBe('approved');
  });

  it('blocks approval while a critical or high group survives and approves otherwise', () => {
    const blocking = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Data loss on rollback', severity: 'critical', sourceAgentId: 'council-policy', file: 'src/migrate.ts', line: 3 }),
      ],
      lensByRoleId,
    });
    const clean = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f2', title: 'Comment drift', severity: 'low', sourceAgentId: 'council-policy', file: 'src/readme.md', line: 9 }),
      ],
      lensByRoleId,
    });

    expect(blocking.verdict).toBe('revise');
    expect(blocking.survivingSeverities).toEqual(['critical']);
    expect(clean.verdict).toBe('approved');
  });

  it('carries the debate round budget into the reconciliation', () => {
    const result = reconcileCouncilFindings({
      findings: [
        finding({ id: 'f1', title: 'Possible SQL injection', severity: 'critical', sourceAgentId: 'council-security', file: 'src/db.ts', line: 88, status: 'needs-human-review', confidence: 65 }),
      ],
      lensByRoleId,
      maxDebateRounds: 3,
    });

    expect(result.maxDebateRounds).toBe(3);
    expect(result.summary).toContain('debate rounds allowed per challenge: 3');
  });
});
