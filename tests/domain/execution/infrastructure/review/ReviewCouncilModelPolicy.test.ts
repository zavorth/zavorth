import {
  resolveCouncilModels,
  REVIEW_COUNCIL_LENSES,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilModelPolicy.js';
import type {
  ReviewCouncilModelCatalog,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

function catalogOf(providers: Array<{ id: string; models: Array<{ id: string; reasoning: boolean }> }>): ReviewCouncilModelCatalog {
  return { listProviders: () => providers };
}

describe('resolveCouncilModels', () => {
  it('runs every lens on the single available model when only one provider has one model', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([{ id: 'solo', models: [{ id: 'solo-model', reasoning: false }] }]),
      config: {},
    });

    for (const lens of REVIEW_COUNCIL_LENSES) {
      expect(result.assignments[lens]).toEqual({
        providerId: 'solo',
        modelId: 'solo-model',
        resolution: 'automatic',
        reasoningCapable: false,
        reducedIndependence: false,
      });
    }
    expect(result.unavailablePins).toEqual([]);
  });

  it('spreads lenses across providers automatically and prefers reasoning-capable models', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-fast', reasoning: false }, { id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-fast', reasoning: false }] },
      ]),
      config: {},
    });

    expect(result.assignments.correctness.modelId).toBe('alpha-reasoner');
    expect(result.assignments.security.providerId).toBe('alpha');
  });

  it('honors a council pin for every lens and reports the resolution', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
      ]),
      config: { councilModel: 'beta/beta-reasoner' },
    });

    for (const lens of REVIEW_COUNCIL_LENSES) {
      expect(result.assignments[lens].modelId).toBe('beta-reasoner');
      expect(result.assignments[lens].resolution).toBe('council-pin');
    }
  });

  it('lets a role pin override the council pin for that lens only', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
      ]),
      config: {
        councilModel: 'beta/beta-reasoner',
        roleModels: { security: 'alpha/alpha-reasoner' },
      },
    });

    expect(result.assignments.security).toMatchObject({
      providerId: 'alpha',
      modelId: 'alpha-reasoner',
      resolution: 'role-pin',
    });
    expect(result.assignments.correctness.resolution).toBe('council-pin');
  });

  it('falls back to automatic selection and reports a pin the catalog cannot satisfy', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([{ id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] }]),
      config: { councilModel: 'ghost/ghost-model' },
    });

    expect(result.assignments.correctness.modelId).toBe('alpha-reasoner');
    expect(result.assignments.correctness.resolution).toBe('automatic');
    expect(result.unavailablePins).toHaveLength(REVIEW_COUNCIL_LENSES.length);
    expect(result.unavailablePins[0]).toMatchObject({ scope: 'correctness', pin: 'ghost/ghost-model' });
  });

  it('resolves a bare model id against any provider that declares it', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
      ]),
      config: { councilModel: 'beta-reasoner' },
    });

    expect(result.assignments.correctness).toMatchObject({
      providerId: 'beta',
      modelId: 'beta-reasoner',
      resolution: 'council-pin',
    });
  });

  it('flags reduced independence when the reviewer resolves to the author model', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([{ id: 'solo', models: [{ id: 'solo-model', reasoning: true }] }]),
      config: { authorModel: 'solo/solo-model' },
    });

    expect(result.assignments.correctness.reducedIndependence).toBe(true);
    expect(result.assignments.security.reducedIndependence).toBe(true);
  });

  it('reports an unresolved assignment instead of throwing when the catalog is empty', () => {
    const result = resolveCouncilModels({ catalog: catalogOf([]), config: {} });

    expect(result.assignments.correctness).toEqual({
      providerId: '',
      modelId: '',
      resolution: 'automatic',
      reasoningCapable: false,
      reducedIndependence: false,
    });
  });
});
