import { ZavorthAgentReviewService } from '../../../../src/domain/execution/application/ZavorthAgentReviewService.js';
import { GovernedReviewService } from '../../../../src/domain/execution/infrastructure/review/GovernedReviewService.js';
import type { ReviewCouncilModelCatalog } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

const catalog: ReviewCouncilModelCatalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', name: 'Beta Reasoner', reasoning: true }] },
  ],
};

function service(runtime: Record<string, unknown> = {}): ZavorthAgentReviewService {
  return new ZavorthAgentReviewService({ modelCatalog: catalog, ...runtime });
}

const baseRequest = {
  target: 'provided' as const,
  files: [{ path: 'src/auth.ts', status: 'modified' as const, additions: 12, deletions: 1 }],
  diffText: 'diff --git a/src/auth.ts b/src/auth.ts',
};

describe('ZavorthAgentReviewService council wiring', () => {
  it('runs the council from the repository registry when the operator passes the flag', async () => {
    const snapshot = await service().run({
      ...baseRequest,
      objective: 'Review the auth hardening change',
      council: true,
    });

    expect(snapshot.council).not.toBeNull();
    expect(snapshot.councilControl?.counters.reviewers).toBe(5);
    expect(snapshot.councilControl?.reviewers.every((reviewer) => reviewer.model !== 'unresolved')).toBe(true);
    expect(snapshot.council?.verdict).toBeDefined();
  });

  it('runs the council from natural language alone and honors assistant-resolved models', async () => {
    const snapshot = await service().run({
      ...baseRequest,
      objective: 'revise isso com o conselho',
      councilConfig: {
        resolvedModels: {
          correctness: { providerId: 'beta', modelId: 'beta-reasoner' },
          security: { providerId: 'alpha', modelId: 'alpha-reasoner' },
        },
      },
    });

    expect(snapshot.council).not.toBeNull();
    const correctness = snapshot.councilControl?.reviewers.find((reviewer) => reviewer.reviewerId === 'correctness');
    expect(correctness?.model).toBe('beta/beta-reasoner');
    expect(correctness?.resolution).toBe('llm-resolved');
  });

  it('keeps the plain review path when no council is requested', async () => {
    const snapshot = await service().run({
      ...baseRequest,
      objective: 'revise meu código',
    });

    expect(snapshot.council).toBeNull();
    expect(snapshot.review.reviewId).toMatch(/^gr_/);
  });

  it('runs the council on a pull request with its reviewers and verdict', async () => {
    const githubRun = jest.fn(async (input: Record<string, unknown>) => ({
      review: new GovernedReviewService().run({
        objective: String(input.objective),
        workspace: 'C:/repo',
        baseRef: 'main',
        diffSummary: 'PR diff',
        files: [{ path: 'src/auth.ts', status: 'modified', additions: 12, deletions: 1 }],
        agentPlan: input.agentPlan as never,
        rawFindings: [
          {
            title: 'Missing authorization guard',
            severity: 'critical',
            confidence: 90,
            file: 'src/auth.ts',
            line: 42,
            evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
            recommendation: 'Require the guard before refreshToken runs.',
            sourceAgentId: 'council-security',
          },
        ],
      }),
      summary: 'GitHub review completed.',
    }));
    const snapshot = await service({ githubService: { run: githubRun } }).run({
      objective: 'revise o PR com o conselho',
      target: 'github-pr',
      prTarget: '42',
      repo: 'owner/repo',
    });

    expect(githubRun).toHaveBeenCalledTimes(1);
    expect((githubRun.mock.calls[0][0].agentPlan as unknown[])?.length).toBe(5);
    expect(snapshot.council?.verdict).toBe('revise');
    expect(snapshot.councilControl?.counters.reviewers).toBe(5);
    expect(snapshot.summary).toContain('Council:');
  });

  it('renders the council block in the text surface', async () => {
    const snapshot = await service().run({
      ...baseRequest,
      objective: 'review with the council',
      rawFindings: [
        {
          title: 'Missing authorization guard',
          severity: 'critical',
          confidence: 90,
          file: 'src/auth.ts',
          line: 42,
          evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
          recommendation: 'Require the guard before refreshToken runs.',
          sourceAgentId: 'council-security',
        },
      ],
    });
    const text = service().renderText(snapshot);

    expect(text).toContain('Council:');
    expect(text).toContain('Blind Robustness Reviewer');
    expect(text).toContain('revise');
  });
});
