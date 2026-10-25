import { resolveCouncilAssignments } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilModelPolicy.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = [
  { id: 'alpha', models: [{ id: 'alpha-fast', reasoning: false }, { id: 'alpha-reasoner', reasoning: true }] },
  { id: 'beta', models: [{ id: 'beta-flash', reasoning: false }] },
];

const definitions = REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers;

describe('resolveCouncilAssignments', () => {
  it('uses the reference the assistant resolved and reports it', () => {
    const assignments = resolveCouncilAssignments({
      definitions,
      resolvedModels: {
        security: { providerId: 'beta', modelId: 'beta-flash' },
      },
      catalog,
    });

    expect(assignments.security).toEqual({
      providerId: 'beta',
      modelId: 'beta-flash',
      modelName: 'beta-flash',
      resolution: 'llm-resolved',
      reducedIndependence: false,
    });
  });

  it('marks operator pins distinctly from assistant resolution', () => {
    const assignments = resolveCouncilAssignments({
      definitions,
      resolvedModels: { security: { providerId: 'beta', modelId: 'beta-flash' } },
      pinnedModelIds: ['beta/beta-flash'],
      catalog,
    });

    expect(assignments.security.resolution).toBe('operator-pinned');
  });

  it('applies the deterministic catalog default when nothing was resolved', () => {
    const assignments = resolveCouncilAssignments({ definitions, catalog });

    for (const definition of definitions) {
      expect(assignments[definition.id]).toMatchObject({
        providerId: 'alpha',
        modelId: 'alpha-reasoner',
        resolution: 'default',
      });
    }
  });

  it('keeps a reviewer unresolved instead of throwing when the catalog is empty', () => {
    const assignments = resolveCouncilAssignments({ definitions, catalog: [] });

    expect(assignments.security).toEqual({
      providerId: '',
      modelId: '',
      modelName: '',
      resolution: 'unresolved',
      reducedIndependence: false,
    });
  });

  it('flags reduced independence when a reviewer resolves to the author model', () => {
    const assignments = resolveCouncilAssignments({
      definitions,
      resolvedModels: { policy: { providerId: 'gamma', modelId: 'gamma-reasoner' } },
      catalog: [
        ...catalog,
        { id: 'gamma', models: [{ id: 'gamma-reasoner', reasoning: true }] },
      ],
      authorModel: 'gamma/gamma-reasoner',
    });

    expect(assignments.policy.reducedIndependence).toBe(true);
    expect(assignments.security.reducedIndependence).toBe(false);
  });
});
