import { planReviewCouncil } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilPlanner.js';
import type { ReviewCouncilModelCatalog } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilTypes.js';

const catalog: ReviewCouncilModelCatalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
  ],
};

describe('planReviewCouncil', () => {
  it('plans one read-only reviewer per lens with unique role ids', () => {
    const plan = planReviewCouncil({ catalog, config: {} });

    expect(plan.reviewers).toHaveLength(5);
    expect(plan.reviewers.map((reviewer) => reviewer.lens)).toEqual([
      'correctness',
      'security',
      'regression',
      'policy',
      'robustness',
    ]);
    expect(new Set(plan.agentPlan.map((role) => role.id)).size).toBe(5);
    for (const role of plan.agentPlan) {
      expect(role.readOnly).toBe(true);
      expect(role.requiresApprovalBeforeMutation).toBe(true);
      expect(role.policyTags).toContain('review-council');
    }
  });

  it('marks only the robustness reviewer as blind to the intent briefing', () => {
    const plan = planReviewCouncil({ catalog, config: {} });

    expect(plan.blindReviewerIds).toEqual(['council-robustness']);
    const blind = plan.reviewers.find((reviewer) => !reviewer.receivesIntentBriefing);
    expect(blind?.lens).toBe('robustness');
    expect(blind?.role.policyTags).toContain('blind-review');
    for (const reviewer of plan.reviewers.filter((entry) => entry.receivesIntentBriefing)) {
      expect(reviewer.role.policyTags).not.toContain('blind-review');
    }
  });

  it('assigns a resolved model to every reviewer', () => {
    const plan = planReviewCouncil({
      catalog,
      config: { roleModels: { security: 'beta/beta-reasoner' } },
    });

    for (const reviewer of plan.reviewers) {
      expect(reviewer.model.modelId).not.toBe('');
    }
    expect(plan.reviewers.find((reviewer) => reviewer.lens === 'security')?.model).toMatchObject({
      providerId: 'beta',
      resolution: 'role-pin',
    });
  });

  it('surfaces independence notes when a reviewer resolves to the author model', () => {
    const plan = planReviewCouncil({
      catalog,
      config: { authorModel: 'alpha/alpha-reasoner' },
    });

    expect(plan.independenceNotes).toHaveLength(5);
    expect(plan.independenceNotes[0]).toContain('council-correctness');
    expect(plan.independenceNotes[0]).toContain('reduced');
  });

  it('flags the plan as degraded when no catalog model is available', () => {
    const plan = planReviewCouncil({ catalog: { listProviders: () => [] }, config: {} });

    expect(plan.degraded).toBe(true);
    expect(plan.reviewers.every((reviewer) => reviewer.model.modelId === '')).toBe(true);
  });

  it('carries unavailable pins into the plan without dropping reviewers', () => {
    const plan = planReviewCouncil({ catalog, config: { councilModel: 'ghost/ghost-model' } });

    expect(plan.reviewers).toHaveLength(5);
    expect(plan.unavailablePins).toHaveLength(5);
    expect(plan.unavailablePins[0].reason).toContain('automatic selection');
  });
});
