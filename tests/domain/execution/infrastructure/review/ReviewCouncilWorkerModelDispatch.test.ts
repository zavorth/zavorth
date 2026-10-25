import { GovernedReviewService } from '../../../../../src/domain/execution/infrastructure/review/GovernedReviewService.js';
import { ReviewActionExecutor } from '../../../../../src/domain/execution/infrastructure/review/ReviewActionExecutor.js';
import { planReviewCouncil } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilPlanner.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', name: 'Alpha Reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', name: 'Beta Reasoner', reasoning: true }] },
  ],
};

function reviewWithCouncilPlan() {
  const plan = planReviewCouncil({
    definitions: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
    resolvedModels: { security: { providerId: 'beta', modelId: 'beta-reasoner' } },
    catalog,
  });
  return new GovernedReviewService().run({
    objective: 'Review the auth hardening change',
    workspace: 'C:/repo',
    diffSummary: 'src/auth.ts adds a bearer check',
    files: [{ path: 'src/auth.ts', status: 'modified', additions: 12, deletions: 1 }],
    agentPlan: plan.agentPlan,
  });
}

describe('Review council live worker dispatch', () => {
  it('spawns one worker per reviewer with its own identity, prompt, and model', async () => {
    const review = reviewWithCouncilPlan();
    const invoke = jest.fn().mockResolvedValue({
      status: 'completed',
      selectedRunId: 'run-1',
      runs: [],
    });
    const executor = new ReviewActionExecutor({ subagentGateway: { invoke } });

    await executor.execute({
      review,
      actions: { launchLiveAgents: true, liveAgentMode: 'live-llm' },
      policyGate: {
        source: 'ReviewPolicyGate',
        status: 'allow-approved-actions',
        decisions: [{
          action: 'launch-live-agents',
          allowed: true,
          requiresApproval: true,
          reason: 'approved for test',
          policyTags: ['governed-review'],
        }],
        summary: 'test gate',
      },
    });

    expect(invoke).toHaveBeenCalledTimes(1);
    const input = invoke.mock.calls[0][0];
    expect(input.providerName).toBe('alpha');
    expect(input.modelName).toBe('alpha-reasoner');
    const dynamicRoles = input.dynamicRoles as Array<{ id: string; label: string; objective: string }>;
    expect(dynamicRoles).toHaveLength(5);
    expect(dynamicRoles.map((role) => role.id)).toEqual([
      'council-correctness',
      'council-security',
      'council-regression',
      'council-policy',
      'council-robustness',
    ]);
    expect(dynamicRoles.find((role) => role.id === 'council-robustness')?.objective)
      .toContain('diff alone');
    const workerModels = input.workerModels as Array<{ profileId: string; providerName: string; modelName: string }>;
    expect(workerModels).toHaveLength(5);
    expect(workerModels.find((entry) => entry.profileId === 'council-correctness'))
      .toEqual({ profileId: 'council-correctness', providerName: 'alpha', modelName: 'alpha-reasoner' });
    expect(workerModels.find((entry) => entry.profileId === 'council-security'))
      .toEqual({ profileId: 'council-security', providerName: 'beta', modelName: 'beta-reasoner' });
    expect(input.text).toContain('Reviewer models:');
  });
});
