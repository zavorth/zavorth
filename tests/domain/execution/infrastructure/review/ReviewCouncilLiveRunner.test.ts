import {
  ReviewCouncilLiveRunner,
  type CouncilApprovalPort,
  type CouncilPermissionRequester,
  type ReviewWorkspaceContextPort,
  type SwarmScalePlanePort,
} from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilLiveRunner.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
  ],
};

function workspaceContext(overrides: Partial<{ files: unknown[]; diffText: string }> = {}): ReviewWorkspaceContextPort {
  return {
    collect: async () => ({
      files: (overrides.files ?? [{ path: 'src/auth.ts', status: 'modified', additions: 4, deletions: 1 }]) as never,
      diffText: overrides.diffText ?? 'diff --git a/src/auth.ts b/src/auth.ts\n+if (!token) return;',
      collectedFromGit: true,
    }),
  };
}

function approvingHarness(): CouncilApprovalPort {
  return {
    evaluateAutoApproval: async () => ({ autoApproved: true, reason: 'read-only mandate active', receipt: { id: 'apr_council_1' } }),
  };
}

function refusingHarness(): CouncilApprovalPort {
  return {
    evaluateAutoApproval: async () => ({ autoApproved: false, reason: 'no active workspace mandate covers the council launch' }),
  };
}

const CRITICAL_FINDING = JSON.stringify({
  findings: [{
    title: 'Missing authorization guard',
    severity: 'critical',
    confidence: 92,
    file: 'src/auth.ts',
    line: 42,
    evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
    recommendation: 'Require the guard before refreshToken runs.',
  }],
});

const SPECULATIVE_FINDING = JSON.stringify({
  findings: [{
    title: 'Possible speculative cache miss',
    severity: 'info',
    confidence: 10,
  }],
});

const PROSE = 'I looked at the change and it seems fine to me.';

function plane(outputs: Record<string, string>): { launch: jest.Mock } {
  const launch = jest.fn(async () => ({
    runId: 'swarm-scale:council-1',
    status: 'completed',
    agents: Object.entries(outputs).map(([agentId, output]) => ({
      agentId,
      status: 'completed',
      output,
      summary: output.slice(0, 40),
    })),
  }));
  return { launch };
}

function runner(input: {
  swarmPlane: SwarmScalePlanePort;
  approvalHarness?: CouncilApprovalPort | null;
  context?: ReviewWorkspaceContextPort | null;
  permissionRequester?: CouncilPermissionRequester | null;
}) {
  return new ReviewCouncilLiveRunner({
    swarmPlane: input.swarmPlane,
    approvalHarness: input.approvalHarness === undefined ? approvingHarness() : input.approvalHarness,
    workspaceContext: input.context === undefined ? workspaceContext() : input.context,
    ...(input.permissionRequester === undefined
      ? {}
      : { permissionRequester: input.permissionRequester }),
  });
}

function harnessWithPending(reason = 'no active workspace mandate covers the council launch'): CouncilApprovalPort {
  return {
    evaluateAutoApproval: async () => ({ autoApproved: false, reason }),
  };
}

function permissionRequester(input?: {
  pending?: Array<{ id: string; executor: string; kind: string; status: string }>;
}): CouncilPermissionRequester & { created: Array<{ executor: string; kind: string; reason: string }> } {
  const created: Array<{ executor: string; kind: string; reason: string }> = [];
  return {
    created,
    listPending: async () => input?.pending ?? [],
    createRequest: async (request) => {
      created.push(request);
      return { id: 'perm-council-1' };
    },
  };
}

function request() {
  return {
    objective: 'review the auth hardening before commit',
    workspace: 'C:/repo',
    // The live runner consumes planned reviewers: the registry definitions
    // resolved into the reviewer/role/assignment shape the council plans.
    reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers.map((definition) => ({
      reviewerId: definition.id,
      role: {
        id: `council-${definition.id}`,
        kind: (definition.kind ?? 'bug-review') as 'context' | 'bug-review' | 'security-review' | 'policy-review' | 'regression-review' | 'verifier',
        label: definition.name,
        objective: definition.objective,
        readOnly: true as const,
        requiresApprovalBeforeMutation: true as const,
        policyTags: [] as string[],
      },
      receivesIntentBriefing: definition.blind !== true,
      model: definition.model
        ? {
            providerId: definition.model.split('/')[0] ?? 'unknown',
            modelId: definition.model.split('/')[1] ?? 'unknown',
            modelName: definition.model,
            resolution: 'operator-pinned' as const,
            reducedIndependence: false,
          }
        : {
            providerId: 'unknown',
            modelId: 'unknown',
            modelName: 'unknown',
            resolution: 'unresolved' as const,
            reducedIndependence: true,
          },
    })),
    councilCatalog: catalog,
    sessionId: 'session-council-live',
  };
}

describe('ReviewCouncilLiveRunner', () => {
  it('launches every reviewer through the plane with its own model and a findings instruction', async () => {
    const { launch } = plane({
      'council-correctness': CRITICAL_FINDING,
      'council-security': SPECULATIVE_FINDING,
      'council-regression': JSON.stringify({ findings: [], reason: 'no caller breaks' }),
      'council-policy': PROSE,
      'council-robustness': CRITICAL_FINDING,
    });

    const result = await runner({ swarmPlane: { launch } }).run(request());

    expect(launch).toHaveBeenCalledTimes(1);
    const input = launch.mock.calls[0][0];
    expect(input.agents).toHaveLength(5);
    expect(input.agents.every((agent: { providerName: string; modelName: string }) =>
      agent.providerName === 'alpha' && agent.modelName === 'alpha-reasoner')).toBe(true);
    expect(input.allowMutatingTools).toBe(false);
    expect(input.executionMode).toBe('llm-live');
    expect(input.approvalId).toBe('apr_council_1');
    expect(input.agents.every((agent: { instruction: string }) =>
      agent.instruction.includes('ONE JSON object'))).toBe(true);

    expect(result.live.status).toBe('executed');
    expect(result.live.contextFileCount).toBe(1);
    expect(result.review.context.files).toHaveLength(1);
    // Findings from three reviewers, one of which answered in prose.
    expect(result.review.verification.acceptedFindingCount).toBeGreaterThan(0);
    expect(result.live.reviewers.find((entry) => entry.reviewerId === 'policy')?.parseStatus).toBe('unparseable');
    expect(result.receipts.some((receipt) => receipt.kind === 'council-reviewer-executed')).toBe(true);
  });

  it('produces verifier dismissals from real reviewer output', async () => {
    const { launch } = plane({
      'council-correctness': SPECULATIVE_FINDING,
      'council-security': SPECULATIVE_FINDING,
      'council-regression': SPECULATIVE_FINDING,
      'council-policy': SPECULATIVE_FINDING,
      'council-robustness': SPECULATIVE_FINDING,
    });

    const result = await runner({ swarmPlane: { launch } }).run(request());

    expect(result.reconciliation.dismissed.length).toBeGreaterThan(0);
    expect(result.reconciliation.dismissed[0]?.reason).toBeTruthy();
    expect(result.verdict).toBe('approved');
  });

  it('reconciles an agreement between two reviewers', async () => {
    const { launch } = plane({
      'council-correctness': CRITICAL_FINDING,
      'council-security': CRITICAL_FINDING,
      'council-regression': JSON.stringify({ findings: [], reason: 'no caller breaks' }),
      'council-policy': JSON.stringify({ findings: [], reason: 'policy respected' }),
      'council-robustness': JSON.stringify({ findings: [], reason: 'no edge case found' }),
    });

    const result = await runner({ swarmPlane: { launch } }).run(request());

    expect(result.verdict).toBe('revise');
    expect(result.reconciliation.groups[0]?.agreementCount).toBe(2);
    // Fixes stay approval-gated: the brief only exists when the operator
    // asked for fixes with approval available.
    expect(result.fix.action).toBe('stop');
    expect(result.fixBrief).toHaveLength(0);
  });

  it('hands a fix brief when the operator asked for fixes with approval available', async () => {
    const { launch } = plane({
      'council-correctness': CRITICAL_FINDING,
      'council-security': CRITICAL_FINDING,
      'council-regression': JSON.stringify({ findings: [], reason: 'no caller breaks' }),
      'council-policy': JSON.stringify({ findings: [], reason: 'policy respected' }),
      'council-robustness': JSON.stringify({ findings: [], reason: 'no edge case found' }),
    });

    const result = await runner({ swarmPlane: { launch } }).run({
      ...request(),
      fixRound: { round: 1, previousSurvivingSeverities: null, approvalAvailable: true },
    });

    expect(result.fix.action).toBe('request-fixes');
    expect(result.fixBrief[0]?.title).toContain('authorization');
  });

  it('does not launch any reviewer when the approval harness grants nothing', async () => {
    const { launch } = plane({ 'council-correctness': CRITICAL_FINDING });

    const result = await runner({ swarmPlane: { launch }, approvalHarness: refusingHarness() }).run(request());

    expect(launch).not.toHaveBeenCalled();
    expect(result.live.status).toBe('approval-required');
    expect(result.live.approvalReason).toContain('mandate');
    expect(result.live.reviewers.every((entry) => entry.parseStatus === 'not-run')).toBe(true);
    expect(result.review.findings).toHaveLength(0);
  });

  it('raises a governed permission request so the operator can grant the mandate once', async () => {
    const requester = permissionRequester();
    const { launch } = plane({ 'council-correctness': CRITICAL_FINDING });

    const result = await runner({
      swarmPlane: { launch },
      approvalHarness: harnessWithPending(),
      permissionRequester: requester,
    }).run(request());

    expect(launch).not.toHaveBeenCalled();
    expect(result.live.status).toBe('approval-required');
    // The request is the one the permissions surface lists and approves, and
    // approving it concedes the namespace the council asks for.
    expect(requester.created).toEqual([{
      executor: 'review.council',
      kind: 'live-reviewers',
      reason: 'no active workspace mandate covers the council launch',
    }]);
    expect(result.live.permissionRequestId).toBe('perm-council-1');
  });

  it('reuses an outstanding request instead of stacking one per run', async () => {
    const requester = permissionRequester({
      pending: [{ id: 'perm-existing', executor: 'review.council', kind: 'live-reviewers', status: 'pending' }],
    });
    const { launch } = plane({ 'council-correctness': CRITICAL_FINDING });

    const result = await runner({
      swarmPlane: { launch },
      approvalHarness: harnessWithPending(),
      permissionRequester: requester,
    }).run(request());

    expect(requester.created).toHaveLength(0);
    expect(result.live.permissionRequestId).toBe('perm-existing');
  });

  it('never reports a green verdict when no reviewer ran', async () => {
    const { launch } = plane({ 'council-correctness': CRITICAL_FINDING });

    const result = await runner({
      swarmPlane: { launch },
      approvalHarness: harnessWithPending(),
      permissionRequester: permissionRequester(),
    }).run(request());

    expect(result.verdict).toBe('not-reviewed');
    expect(result.fix.action).toBe('stop');
    expect(result.fix.reason).toContain('operator approval is required');
    expect(result.summary).toContain('no reviewer ran');
    expect(result.review.findings).toHaveLength(0);
  });

  it('never reports a green verdict when the plane is not wired', async () => {
    const result = await new ReviewCouncilLiveRunner({
      swarmPlane: null,
      approvalHarness: approvingHarness(),
      workspaceContext: workspaceContext(),
    }).run(request());

    expect(result.verdict).toBe('not-reviewed');
    expect(result.live.reviewers.every((entry) => entry.parseStatus === 'not-run')).toBe(true);
    expect(result.live.reviewers[0]?.detail).toContain('no swarm scale plane');
  });

  it('accepts an operator approval id when the harness grants none', async () => {
    const { launch } = plane({ 'council-correctness': CRITICAL_FINDING });

    const result = await runner({ swarmPlane: { launch }, approvalHarness: refusingHarness() })
      .run({ ...request(), approvalId: 'apr_operator_1' });

    expect(launch).toHaveBeenCalledTimes(1);
    expect(launch.mock.calls[0][0].approvalId).toBe('apr_operator_1');
    expect(result.live.status).toBe('executed');
  });

  it('reports an empty context instead of inventing review material', async () => {
    const { launch } = plane({
      'council-correctness': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-security': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-regression': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-policy': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-robustness': JSON.stringify({ findings: [], reason: 'no change under review' }),
    });
    const emptyContext: ReviewWorkspaceContextPort = {
      collect: async () => ({ files: [], diffText: '', collectedFromGit: false }),
    };

    const result = await runner({ swarmPlane: { launch }, context: emptyContext }).run(request());

    expect(result.live.collectedFromGit).toBe(false);
    expect(result.live.contextFileCount).toBe(0);
    expect(result.review.context.diffSummary).toContain('No diff summary');
    expect(result.review.execution.summary).toBeTruthy();
  });

  it('separates "no context collected" from "git found no change"', async () => {
    const { launch } = plane({
      'council-correctness': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-security': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-regression': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-policy': JSON.stringify({ findings: [], reason: 'no change under review' }),
      'council-robustness': JSON.stringify({ findings: [], reason: 'no change under review' }),
    });

    const blocked = await runner({
      swarmPlane: { launch },
      approvalHarness: harnessWithPending(),
      permissionRequester: permissionRequester(),
    }).run(request());
    expect(blocked.live.contextStatus).toBe('not-collected');

    const gitClean: ReviewWorkspaceContextPort = {
      collect: async () => ({ files: [], diffText: '', collectedFromGit: false }),
    };
    const collected = await runner({ swarmPlane: { launch }, context: gitClean }).run(request());
    expect(collected.live.contextStatus).toBe('git-unavailable');
    expect(collected.live.contextFileCount).toBe(0);
  });

  it('records a failed reviewer instead of silently dropping it', async () => {
    const launch = jest.fn(async () => ({
      runId: 'swarm-scale:council-2',
      status: 'completed',
      agents: [
        { agentId: 'council-correctness', status: 'completed', output: CRITICAL_FINDING },
        { agentId: 'council-security', status: 'failed', output: null, error: 'provider unavailable' },
        { agentId: 'council-regression', status: 'completed', output: SPECULATIVE_FINDING },
        { agentId: 'council-policy', status: 'completed', output: SPECULATIVE_FINDING },
        { agentId: 'council-robustness', status: 'completed', output: SPECULATIVE_FINDING },
      ],
    }));

    const result = await runner({ swarmPlane: { launch } }).run(request());

    const security = result.live.reviewers.find((entry) => entry.reviewerId === 'security');
    expect(security?.parseStatus).toBe('not-run');
    expect(security?.detail).toContain('provider unavailable');
  });
});
