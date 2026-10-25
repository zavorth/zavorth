import {
  resolveCouncilModels,
  parseModelPreference,
  REVIEW_COUNCIL_LENSES,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilModelPolicy.js';
import type {
  ReviewCouncilModelCatalog,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

function catalogOf(providers: Array<{ id: string; models: Array<{ id: string; name?: string; reasoning: boolean }> }>): ReviewCouncilModelCatalog {
  return { listProviders: () => providers };
}

describe('parseModelPreference', () => {
  it('reads plain strings, auto keywords, and object forms', () => {
    expect(parseModelPreference('opus')).toEqual({ kind: 'model', model: 'opus' });
    expect(parseModelPreference('auto')).toEqual({ kind: 'auto' });
    expect(parseModelPreference('automático')).toEqual({ kind: 'auto' });
    expect(parseModelPreference(null)).toEqual({ kind: 'auto' });
    expect(parseModelPreference({ kind: 'auto' })).toEqual({ kind: 'auto' });
    expect(parseModelPreference({ kind: 'model', model: 'kimi' })).toEqual({ kind: 'model', model: 'kimi' });
  });
});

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
        modelName: 'solo-model',
        resolution: 'automatic',
        reasoningCapable: false,
        reducedIndependence: false,
      });
    }
    expect(result.unavailablePins).toEqual([]);
  });

  it('accepts a bare model name without the provider and matches display names', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
      ]),
      config: { council: 'Alpha Reasoner' },
    });

    expect(result.assignments.correctness).toMatchObject({
      providerId: 'alpha',
      modelId: 'alpha-reasoner',
      resolution: 'council-pin',
    });
  });

  it('spreads lenses across distinct models when the catalog offers more than one', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
        { id: 'gamma', models: [{ id: 'gamma-reasoner', reasoning: true }] },
      ]),
      config: {},
    });

    const distinct = new Set(REVIEW_COUNCIL_LENSES.map((lens) => result.assignments[lens].modelId));
    expect(distinct.size).toBeGreaterThan(1);
    for (const lens of REVIEW_COUNCIL_LENSES) {
      expect(result.assignments[lens].resolution).toBe('automatic');
      expect(result.assignments[lens].reasoningCapable).toBe(true);
    }
  });

  it('honors a council preference for every lens and reports the resolution', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
      ]),
      config: { council: 'beta/beta-reasoner' },
    });

    for (const lens of REVIEW_COUNCIL_LENSES) {
      expect(result.assignments[lens].modelId).toBe('beta-reasoner');
      expect(result.assignments[lens].resolution).toBe('council-pin');
    }
  });

  it('lets a lens preference override the council preference for that lens only', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([
        { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
        { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
      ]),
      config: {
        council: 'beta/beta-reasoner',
        roles: { security: 'alpha/alpha-reasoner' },
      },
    });

    expect(result.assignments.security).toMatchObject({
      providerId: 'alpha',
      modelId: 'alpha-reasoner',
      resolution: 'role-pin',
    });
    expect(result.assignments.correctness.resolution).toBe('council-pin');
  });

  it('falls back to automatic selection and reports a hint the catalog cannot satisfy', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([{ id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] }]),
      config: { council: 'ghost-model' },
    });

    expect(result.assignments.correctness.modelId).toBe('alpha-reasoner');
    expect(result.assignments.correctness.resolution).toBe('automatic');
    expect(result.unavailablePins).toHaveLength(REVIEW_COUNCIL_LENSES.length);
    expect(result.unavailablePins[0]).toMatchObject({ scope: 'correctness', pin: 'ghost-model' });
  });

  it('flags reduced independence when the reviewer resolves to the author model', () => {
    const result = resolveCouncilModels({
      catalog: catalogOf([{ id: 'solo', models: [{ id: 'solo-model', reasoning: true }] }]),
      config: { author: 'solo/solo-model' },
    });

    expect(result.assignments.correctness.reducedIndependence).toBe(true);
  });

  it('reports an unresolved assignment instead of throwing when the catalog is empty', () => {
    const result = resolveCouncilModels({ catalog: catalogOf([]), config: {} });

    expect(result.assignments.correctness).toEqual({
      providerId: '',
      modelId: '',
      modelName: '',
      resolution: 'automatic',
      reasoningCapable: false,
      reducedIndependence: false,
    });
  });
});
