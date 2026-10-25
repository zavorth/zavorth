import { ReviewCouncilService } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js';
import type { ReviewCouncilModelCatalog } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

const catalog: ReviewCouncilModelCatalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
  ],
};

function request(rawFindings: Parameters<typeof ReviewCouncilService.prototype.run>[0]['rawFindings']) {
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
    councilCatalog: catalog,
    councilConfig: { roleModels: { security: 'beta/beta-reasoner' } },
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

  it('reconciles findings from independent lenses into one verdict', () => {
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
    const merged = result.reconciliation.groups.find((group) => group.lenses.length > 1);
    expect(merged?.lenses).toEqual(expect.arrayContaining(['correctness', 'security']));
    expect(merged?.severity).toBe('critical');
    expect(result.plan.reviewers.find((reviewer) => reviewer.lens === 'security')?.model.providerId).toBe('beta');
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
    expect(result.reconciliation.survivingSeverities).not.toContain('critical');
  });

  it('degrades with a single model and never demands a second provider', () => {
    const soloCatalog: ReviewCouncilModelCatalog = {
      listProviders: () => [{ id: 'solo', models: [{ id: 'solo-model', reasoning: false }] }],
    };
    const result = new ReviewCouncilService().run({
      ...request([]),
      councilCatalog: soloCatalog,
      councilConfig: null,
    });

    expect(result.plan.degraded).toBe(false);
    for (const reviewer of result.plan.reviewers) {
      expect(reviewer.model.providerId).toBe('solo');
      expect(reviewer.model.modelId).toBe('solo-model');
    }
  });
});
