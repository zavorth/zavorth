import { ReviewCouncilService } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js';
import {
  mergeReviewerRegistry,
  REVIEW_COUNCIL_DEFAULT_REGISTRY,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const definitions = REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers;

function request(
  rawFindings: Parameters<typeof ReviewCouncilService.prototype.run>[0]['rawFindings'],
  overrides: Partial<Parameters<typeof ReviewCouncilService.prototype.run>[0]> = {},
) {
  return {
    objective: 'Review the auth hardening change before merge.',
    workspace: 'C:/repo',
    baseRef: 'main',
    diffSummary: 'src/auth.ts adds a bearer check',
    files: [
      { path: 'src/auth.ts', status: 'modified' as const, additions: 20, deletions: 2, language: 'ts' },
      { path: 'src/token.ts', status: 'modified' as const, additions: 8, deletions: 1, language: 'ts' },
    ],
    instructions: ['All public endpoints require an authorization guard.'],
    rawFindings,
    reviewers: definitions,
    ...overrides,
  };
}

describe('ReviewCouncilService', () => {
  it('plans the council through the governed review pipeline and compiles five read-only roles', () => {
    const result = new ReviewCouncilService().run(request([]));

    expect(result.plan.reviewers).toHaveLength(5);
    expect(result.agentPlan).toHaveLength(5);
    expect(result.agentPlan.every((role) => role.readOnly)).toBe(true);
    expect(result.receipts.map((receipt) => receipt.kind)).toEqual(['council-planned', 'council-reconciled']);
    expect(result.reviewId).toMatch(/^gr_/);
  });

  it('reconciles findings from independent reviewers into one verdict', () => {
    const result = new ReviewCouncilService().run(request([
      {
        title: 'Missing authorization guard on token refresh',
        severity: 'critical',
        confidence: 90,
        file: 'src/auth.ts',
        line: 42,
        evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
        recommendation: 'Require the guard before refreshToken runs.',
        sourceAgentId: 'council-correctness',
      },
      {
        title: 'Missing authorization guard on token refresh',
        severity: 'critical',
        confidence: 92,
        file: 'src/auth.ts',
        line: 42,
        evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
        recommendation: 'Require the guard before refreshToken runs.',
        sourceAgentId: 'council-security',
      },
      {
        title: 'Retry loop has no bound on malformed tokens',
        severity: 'medium',
        confidence: 70,
        file: 'src/token.ts',
        line: 8,
        evidence: ['src/token.ts:8 loops while token parses'],
        recommendation: 'Cap retries and fail closed.',
        sourceAgentId: 'council-robustness',
      },
    ]));

    expect(result.verdict).toBe('revise');
    expect(result.reconciliation.groups.length).toBeGreaterThanOrEqual(2);
    const merged = result.reconciliation.groups.find((group) => group.agreementCount > 1);
    expect(merged?.reviewerIds).toEqual(expect.arrayContaining(['correctness', 'security']));
    expect(merged?.severity).toBe('critical');
    expect(result.summary).toContain('Council:');
  });

  it('approves when only low severity findings survive verification', () => {
    const result = new ReviewCouncilService().run(request([
      {
        title: 'Doc comment drift after rename',
        severity: 'info',
        confidence: 60,
        file: 'src/auth.ts',
        line: 3,
        evidence: ['src/auth.ts:3 comment names the old helper'],
        recommendation: 'Update the comment to name the current helper.',
        sourceAgentId: 'council-policy',
      },
    ]));

    expect(result.verdict).toBe('approved');
    expect(result.fix.action).toBe('complete');
  });

  it('produces a structured fix brief when findings survive and approval is available', () => {
    const result = new ReviewCouncilService().run(request([
      {
        title: 'Missing authorization guard on token refresh',
        severity: 'critical',
        confidence: 90,
        file: 'src/auth.ts',
        line: 42,
        evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
        recommendation: 'Require the guard before refreshToken runs.',
        sourceAgentId: 'council-security',
      },
    ], {
      fixRound: { round: 1, previousSurvivingSeverities: null, approvalAvailable: true },
    }));

    expect(result.fix.action).toBe('request-fixes');
    expect(result.fixBrief).toHaveLength(1);
    expect(result.fixBrief[0]).toMatchObject({
      reviewerId: 'security',
      file: 'src/auth.ts',
      line: 42,
      severity: 'critical',
      recommendation: 'Require the guard before refreshToken runs.',
    });
  });

  it('has no fix brief when the council approves', () => {
    const result = new ReviewCouncilService().run(request([], {
      fixRound: { round: 1, previousSurvivingSeverities: null, approvalAvailable: true },
    }));

    expect(result.fix.action).toBe('complete');
    expect(result.fixBrief).toEqual([]);
  });

  it('runs a workspace-extended roster with resolved models, unchanged engine', () => {
    const reviewers = mergeReviewerRegistry(REVIEW_COUNCIL_DEFAULT_REGISTRY, {
      version: 1,
      reviewers: [{ id: 'migrations', name: 'Migration Reviewer', objective: 'Check migrations for irreversible steps.', kind: 'policy-review' }],
    });
    const result = new ReviewCouncilService().run(request([], {
      reviewers,
      councilConfig: { resolvedModels: { migrations: { providerId: 'beta', modelId: 'beta-reasoner' } } },
    }));

    expect(result.plan.reviewers).toHaveLength(6);
    const migration = result.plan.reviewers.find((reviewer) => reviewer.reviewerId === 'migrations');
    expect(migration?.model).toMatchObject({ providerId: 'beta', resolution: 'llm-resolved' });
    expect(result.plan.agentPlan.some((role) => role.id === 'council-migrations')).toBe(true);
  });
});
