import { ReviewCouncilTool } from '../../../../src/domain/ecosystem/tools/ReviewCouncilTool.js';
import { ReviewCouncilService } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', name: 'Beta Reasoner', reasoning: true }] },
  ],
};

function serviceWithRegistry() {
  const service = new ReviewCouncilService();
  const original = service.run.bind(service);
  service.run = (input) => original({ ...input, reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers });
  return service;
}

describe('ReviewCouncilTool', () => {
  it('rejects a missing request', async () => {
    const tool = new ReviewCouncilTool({ service: { run: () => { throw new Error('should not run'); } } });
    await expect(tool.execute({})).resolves.toContain('required');
  });

  it('confirms assistant-resolved model references and reports the verdict', async () => {
    const run = jest.fn((input) => new ReviewCouncilService().run({
      ...input,
      reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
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
    }) as never);
    const tool = new ReviewCouncilTool({ service: { run }, catalog });

    const text = await tool.execute({
      request: 'revise a mudança de auth com o conselho',
      models: { security: 'beta/beta-reasoner' },
    });

    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0].councilConfig).toEqual({ resolvedModels: { security: { providerId: 'beta', modelId: 'beta-reasoner' } } });
    expect(text).toContain('Review Council');
    expect(text).toContain('Verdict: revise');
    expect(text).toContain('beta/beta-reasoner');
  });

  it('degrades a reference the catalog cannot confirm and says so', async () => {
    const tool = new ReviewCouncilTool({ service: serviceWithRegistry(), catalog });

    const text = await tool.execute({
      request: 'run the council',
      models: { security: 'ghost/ghost-model' },
    });

    expect(text).toContain('not present in the provider catalog');
    expect(text).toContain('catalog default');
  });

  it('returns the fix brief when the operator asks for fixes', async () => {
    const tool = new ReviewCouncilTool({
      service: {
        run: (input) => new ReviewCouncilService().run({
          ...input,
          reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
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
      },
      catalog,
    });

    const text = await tool.execute({
      request: 'review the auth change with the council',
      fix: true,
    });

    expect(text).toContain('Fix brief:');
    expect(text).toContain('Require the guard before refreshToken runs.');
  });

  it('exposes a tool contract the agent can call from any surface', () => {
    const tool = new ReviewCouncilTool();

    expect(tool.name).toBe('review_council');
    expect(tool.parameters.required).toEqual(['request']);
    expect(tool.description).toContain('blind');
  });
});
