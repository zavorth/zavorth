import { ReviewActionExecutor } from '../../../../../src/domain/execution/infrastructure/review/ReviewActionExecutor.js';
import { GovernedReviewService } from '../../../../../src/domain/execution/infrastructure/review/GovernedReviewService.js';
import { planReviewCouncil } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilPlanner.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
    { id: 'beta', models: [{ id: 'beta-reasoner', reasoning: true }] },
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

describe('Council escalation through the swarm scale plane', () => {
  it('launches the council roster through the plane with per-reviewer models', async () => {
    const review = reviewWithCouncilPlan();
    const launch = jest.fn().mockResolvedValue({
      runId: 'swarm-scale:council-1',
      status: 'completed',
      agents: [
        { agentId: 'council-correctness', status: 'completed', summary: 'correctness done' },
        { agentId: 'council-security', status: 'completed', summary: 'security done' },
      ],
    });
    const executor = new ReviewActionExecutor({ swarmPlane: { launch } });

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
      },
    });

    expect(launch).toHaveBeenCalledTimes(1);
    const input = launch.mock.calls[0][0];
    expect(input.agents).toHaveLength(5);
    expect(input.agents.find((agent: { agentId: string }) => agent.agentId === 'council-security'))
      .toMatchObject({ providerName: 'beta', modelName: 'beta-reasoner', lane: 'auditor' });
    expect(input.allowMutatingTools).toBe(false);
    expect(input.executionMode).toBe('llm-live');
  });

  it('falls back to the governed subagent gateway when no plane is wired', async () => {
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
      },
    });

    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke.mock.calls[0][0].dynamicRoles).toHaveLength(5);
  });

  it('summarizes a plane result into the live agent snapshot', async () => {
    const review = reviewWithCouncilPlan();
    const launch = jest.fn().mockResolvedValue({
      runId: 'swarm-scale:council-2',
      status: 'completed',
      agents: [
        { agentId: 'council-correctness', status: 'completed', summary: 'a' },
        { agentId: 'council-security', status: 'failed', summary: 'b' },
      ],
    });
    const executor = new ReviewActionExecutor({ swarmPlane: { launch } });

    const result = await executor.execute({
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
      },
    });

    expect(result.execution.liveAgentSnapshot).toMatchObject({
      selectedRunId: 'swarm-scale:council-2',
      workerResults: 1,
      failedWorkerResults: 1,
    });
    expect(result.execution.outcomes[0]?.metadata.surface).toBe('swarm-scale-plane');
  });
});
