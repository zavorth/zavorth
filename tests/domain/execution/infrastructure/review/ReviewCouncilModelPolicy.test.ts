import { resolveCouncilAssignments } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilModelPolicy.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = [
  { id: 'alpha', models: [{ id: 'alpha-fast', reasoning: false }, { id: 'alpha-reasoner', reasoning: true }] },
  { id: 'beta', models: [{ id: 'beta-flash', reasoning: false }] },
];

const definitions = REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers;

describe('resolveCouncilAssignments default model', () => {
  it('falls back to the first catalog reasoning model when nothing else is known', () => {
    const assignments = resolveCouncilAssignments({ definitions, catalog });

    expect(assignments.correctness).toEqual(expect.objectContaining({
      providerId: 'alpha',
      modelId: 'alpha-reasoner',
      resolution: 'default',
    }));
  });

  it('prefers the model the runtime is actually configured to use', () => {
    const assignments = resolveCouncilAssignments({
      definitions,
      catalog,
      preferredDefault: { providerId: 'alpha', modelId: 'alpha-reasoner' },
    });

    expect(assignments.correctness).toEqual(expect.objectContaining({
      providerId: 'alpha',
      modelId: 'alpha-reasoner',
      resolution: 'default',
    }));
    expect(assignments.security.modelId).toBe('alpha-reasoner');
  });

  it('uses the configured model even when the catalog spells the provider differently', () => {
    // The provider registry says "gemini"; the model catalog says "google".
    // The runtime that must call the reviewer is the source of truth, so the
    // preference travels as configured instead of being silently swapped.
    const assignments = resolveCouncilAssignments({
      definitions,
      catalog,
      preferredDefault: { providerId: 'gemini', modelId: 'gemini-2.5-flash' },
    });

    expect(assignments.correctness).toEqual(expect.objectContaining({
      providerId: 'gemini',
      modelId: 'gemini-2.5-flash',
      resolution: 'default',
    }));
  });

  it('ignores an empty preference and keeps the catalog default', () => {
    const assignments = resolveCouncilAssignments({
      definitions,
      catalog,
      preferredDefault: { providerId: '', modelId: '' },
    });

    expect(assignments.correctness.modelId).toBe('alpha-reasoner');
  });

  it('keeps an explicit reference above the preferred default', () => {
    const assignments = resolveCouncilAssignments({
      definitions,
      catalog,
      resolvedModels: { security: { providerId: 'beta', modelId: 'beta-flash' } },
      preferredDefault: { providerId: 'alpha', modelId: 'alpha-reasoner' },
    });

    expect(assignments.security.modelId).toBe('beta-flash');
    expect(assignments.correctness.modelId).toBe('alpha-reasoner');
  });
});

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
