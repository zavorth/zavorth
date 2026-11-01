import { ReviewCouncilTool } from '../../../../src/domain/ecosystem/tools/ReviewCouncilTool.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', name: 'Beta Reasoner', reasoning: true }] },
  ],
};

/** Runs the real council service with the default registry so model assignment is exercised end to end. */
const runRealCouncil = async (input: Record<string, unknown>): Promise<string> => {
  const { ReviewCouncilService } = await import('../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js');
  return new ReviewCouncilService().run({
    ...input,
    reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
  }) as never;
};

describe('ReviewCouncilTool catalog default', () => {
  it('hands the catalog to the council so a natural-language run is not degraded', async () => {
    const run = jest.fn(runRealCouncil);
    const tool = new ReviewCouncilTool({ service: { run }, catalog });

    const text = await tool.execute({ request: 'antes de commitar, revisa isso com o conselho' });

    // The council applies its documented deterministic default (first
    // reasoning model in the catalog) when the caller - the agent acting
    // on a plain operator request - resolves no explicit references.
    expect(run.mock.calls[0][0].councilCatalog).toEqual(catalog);
    expect(text).toContain('alpha/alpha-reasoner [default]');
    expect(text).not.toContain('[unresolved]');
  });

  it('keeps an explicitly confirmed reference above the catalog default', async () => {
    const run = jest.fn(runRealCouncil);
    const tool = new ReviewCouncilTool({ service: { run }, catalog });

    const text = await tool.execute({
      request: 'revise a mudança de auth com o conselho',
      models: { security: 'beta/beta-reasoner' },
    });

    expect(text).toContain('Security Reviewer: beta/beta-reasoner');
    expect(text).toContain('Correctness Reviewer: alpha/alpha-reasoner [default]');
    expect(text).not.toContain('[unresolved]');
  });
});
