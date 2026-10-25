import { planReviewCouncil } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilPlanner.js';
import {
  mergeReviewerRegistry,
  REVIEW_COUNCIL_DEFAULT_REGISTRY,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';
import type { ReviewCouncilModelCatalog } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

const catalog: ReviewCouncilModelCatalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
  ],
};

describe('planReviewCouncil', () => {
  it('plans one read-only reviewer per registry entry with unique role ids', () => {
    const plan = planReviewCouncil({ definitions: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers });

    expect(plan.reviewers).toHaveLength(5);
    expect(plan.agentPlan).toHaveLength(5);
    expect(new Set(plan.agentPlan.map((role) => role.id)).size).toBe(5);
    for (const role of plan.agentPlan) {
      expect(role.readOnly).toBe(true);
      expect(role.requiresApprovalBeforeMutation).toBe(true);
      expect(role.policyTags).toContain('review-council');
    }
  });

  it('marks only the blind reviewer as intent-free', () => {
    const plan = planReviewCouncil({ definitions: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers });

    expect(plan.blindReviewerIds).toEqual(['council-robustness']);
    expect(plan.reviewers.find((reviewer) => !reviewer.receivesIntentBriefing)?.reviewerId).toBe('robustness');
    expect(plan.reviewers
      .filter((reviewer) => reviewer.receivesIntentBriefing)
      .every((reviewer) => !reviewer.role.policyTags.includes('blind-review'))).toBe(true);
  });

  it('plans reviewers a workspace added or edited, with no engine changes', () => {
    const definitions = mergeReviewerRegistry(REVIEW_COUNCIL_DEFAULT_REGISTRY, {
      version: 1,
      reviewers: [
        { id: 'migrations', name: 'Migration Reviewer', objective: 'Check migrations for irreversible steps.', kind: 'policy-review' },
      ],
    });
    const plan = planReviewCouncil({ definitions });

    expect(plan.reviewers).toHaveLength(6);
    const migration = plan.reviewers.find((reviewer) => reviewer.reviewerId === 'migrations');
    expect(migration?.role.label).toBe('Migration Reviewer');
    expect(migration?.role.kind).toBe('policy-review');
    expect(migration?.role.policyTags).toEqual(expect.arrayContaining(['review-council', 'migrations']));
  });

  it('carries resolved models onto the compiled roles', () => {
    const plan = planReviewCouncil({
      definitions: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      resolvedModels: { security: { providerId: 'beta', modelId: 'beta-reasoner' } },
      catalog,
    });

    expect(plan.reviewers.find((reviewer) => reviewer.reviewerId === 'security')?.model).toMatchObject({
      providerId: 'beta',
      resolution: 'llm-resolved',
    });
    expect(plan.agentPlan.find((role) => role.id === 'council-security')?.model).toMatchObject({
      providerId: 'beta',
      modelId: 'beta-reasoner',
    });
  });

  it('flags the plan degraded when no model could be resolved', () => {
    const plan = planReviewCouncil({
      definitions: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      catalog: { listProviders: () => [] },
    });

    expect(plan.degraded).toBe(true);
    expect(plan.reviewers.every((reviewer) => reviewer.model.resolution === 'unresolved')).toBe(true);
  });
});
