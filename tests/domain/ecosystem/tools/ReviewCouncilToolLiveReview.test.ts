import { ReviewCouncilTool } from '../../../../src/domain/ecosystem/tools/ReviewCouncilTool.js';
import { ReviewCouncilLiveRunner } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilLiveRunner.js';
import { ReviewCouncilService } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilService.js';
import { REVIEW_COUNCIL_DEFAULT_REGISTRY } from '../../../../src/domain/execution/infrastructure/review/ReviewCouncilRegistry.js';

const catalog = {
  listProviders: () => [
    { id: 'alpha', models: [{ id: 'alpha-reasoner', reasoning: true }] },
  ],
};

const CRITICAL = JSON.stringify({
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

const SPECULATIVE = JSON.stringify({
  findings: [{ title: 'Possible speculative cache miss', severity: 'info', confidence: 10 }],
});

const CLEAN = JSON.stringify({ findings: [], reason: 'nothing worth reporting' });

function liveRunnerWithPlaneOutputs(outputs: Record<string, string>, approval: { autoApproved: boolean; reason?: string } = { autoApproved: true }) {
  const launch = jest.fn(async () => ({
    runId: 'swarm-scale:council-1',
    status: 'completed',
    agents: Object.entries(outputs).map(([agentId, output]) => ({ agentId, status: 'completed', output })),
  }));
  return new ReviewCouncilLiveRunner({
    swarmPlane: { launch },
    approvalHarness: { evaluateAutoApproval: async () => approval },
    workspaceContext: {
      collect: async () => ({
        files: [{ path: 'src/auth.ts', status: 'modified', additions: 4, deletions: 1 }],
        diffText: 'diff --git a/src/auth.ts b/src/auth.ts\n+if (!token) return;',
        collectedFromGit: true,
      }),
    },
  });
}

describe('ReviewCouncilTool live review', () => {
  it('runs the reviewers through the live path and reports who produced what', async () => {
    const tool = new ReviewCouncilTool({
      liveRunner: liveRunnerWithPlaneOutputs({
        'council-correctness': CRITICAL,
        'council-security': CRITICAL,
        'council-regression': CLEAN,
        'council-policy': SPECULATIVE,
        'council-robustness': CRITICAL,
      }),
      catalog,
    });

    const text = await tool.execute({ request: 'revise a mudança de auth com o conselho', fix: true });

    expect(text).toContain('Verdict: revise');
    expect(text).toContain('Missing authorization guard');
    expect(text).toContain('Dismissals (with reasons):');
    expect(text).toContain('below-human-review-threshold');
    expect(text).toContain('Council control snapshot for zavorth_show_widget:');
    // The operator sees the evidence: which reviewer ran, on which model, and
    // what each produced.
    expect(text).toContain('Reviewers executed: 5/5');
    expect(text).toContain('Correctness Reviewer: alpha/alpha-reasoner');
    expect(text).toContain('Regression Reviewer: no-findings');
    expect(text).toContain('Fix brief:');
    // Confidence is a 0-100 scale; the agreement boost must not exceed it.
    const confidence = /Confidence: (\d+)/.exec(text);
    expect(confidence).not.toBeNull();
    expect(Number(confidence![1])).toBeLessThanOrEqual(100);
  });

  it('says the reviewers did not run instead of reporting a green verdict', async () => {
    const requester = {
      created: [] as Array<{ executor: string; kind: string }>,
      listPending: async () => [] as Array<{ id: string; executor: string; kind: string; status: string }>,
      createRequest: async (input: { executor: string; kind: string }) => {
        requester.created.push(input);
        return { id: 'perm-council-1' };
      },
    };
    const tool = new ReviewCouncilTool({
      liveRunner: new ReviewCouncilLiveRunner({
        swarmPlane: { launch: jest.fn(async () => ({ runId: 'r', status: 'completed', agents: [] })) },
        approvalHarness: {
          evaluateAutoApproval: async () => ({
            autoApproved: false,
            reason: 'no active workspace mandate covers the council launch',
          }),
        },
        permissionRequester: requester,
        workspaceContext: { collect: async () => ({ files: [], diffText: '', collectedFromGit: false }) },
      }),
      catalog,
    });

    const text = await tool.execute({ request: 'revise a mudança de auth com o conselho' });

    // Never a green verdict over a review that did not happen.
    expect(text).toContain('Not reviewed: no reviewer ran');
    expect(text).toContain('Verdict: not-reviewed');
    expect(text).not.toContain('Verdict: approved');
    expect(text).toContain('Reviewers executed: 0/5');
    // The operator is pointed at the approval that actually exists.
    expect(text).toContain('perm-council-1');
    expect(text).toContain('/perm');
    // The context line says nothing was collected — not "no changed files".
    expect(text).toContain('Context: not collected');
    // Text and widget agree.
    expect(text).toContain('No reviewer ran: the council did not review the change');
  });

  it('reports a reviewer that answered in prose as unparseable', async () => {
    const tool = new ReviewCouncilTool({
      liveRunner: liveRunnerWithPlaneOutputs({
        'council-correctness': CRITICAL,
        'council-security': 'the change looks correct to me',
        'council-regression': CLEAN,
        'council-policy': CLEAN,
        'council-robustness': CLEAN,
      }),
      catalog,
    });

    const text = await tool.execute({ request: 'revise a mudança de auth com o conselho' });

    expect(text).toContain('unparseable');
    expect(text).toContain('Security Reviewer');
    // A reviewer that answered in prose still ran; it simply contributed no
    // findings, and the report says so instead of dropping it quietly.
    expect(text).toContain('Reviewers executed: 5/5');
  });

  it('prefers the model the runtime is configured to use as the reviewer default', async () => {
    const previousProvider = process.env.ZAVORTH_LLM_PROVIDER;
    const previousModel = process.env.ZAVORTH_MODEL_ID;
    process.env.ZAVORTH_LLM_PROVIDER = 'gemini';
    process.env.ZAVORTH_MODEL_ID = 'gemini-2.5-flash';
    try {
      const runner = new ReviewCouncilLiveRunner({
        swarmPlane: { launch: jest.fn(async () => ({ runId: 'r', status: 'completed', agents: [] })) },
        approvalHarness: { evaluateAutoApproval: async () => ({ autoApproved: true }) },
        workspaceContext: { collect: async () => ({ files: [], diffText: '', collectedFromGit: false }) },
      });
      const runSpy = jest.spyOn(runner, 'run');
      const tool = new ReviewCouncilTool({ liveRunner: runner, catalog });

      await tool.execute({
        request: 'revise a mudança de auth com o conselho',
        models: { security: 'alpha/alpha-reasoner' },
      });

      expect(runSpy).toHaveBeenCalledTimes(1);
      const councilConfig = runSpy.mock.calls[0][0].councilConfig as {
        preferredDefault: { providerId: string; modelId: string } | null;
      };
      // The configured provider name is resolved to the catalog provider id
      // through the runtime's own normalization, so a reviewer never runs on
      // a provider the runtime cannot call.
      expect(councilConfig.preferredDefault).toEqual(expect.objectContaining({
        modelId: 'gemini-2.5-flash',
      }));
      expect(councilConfig.preferredDefault?.providerId).toBeTruthy();
    } finally {
      if (previousProvider === undefined) {
        delete process.env.ZAVORTH_LLM_PROVIDER;
      } else {
        process.env.ZAVORTH_LLM_PROVIDER = previousProvider;
      }
      if (previousModel === undefined) {
        delete process.env.ZAVORTH_MODEL_ID;
      } else {
        process.env.ZAVORTH_MODEL_ID = previousModel;
      }
    }
  });

  it('keeps the planning-only path working with an explicit note when nothing live is wired', async () => {
    const planningService = new ReviewCouncilService();
    const run = jest.fn((input) => planningService.run({
      ...input,
      reviewers: REVIEW_COUNCIL_DEFAULT_REGISTRY.reviewers,
      rawFindings: [{
        title: 'Missing authorization guard',
        severity: 'critical',
        confidence: 92,
        file: 'src/auth.ts',
        line: 42,
        evidence: ['src/auth.ts:42 calls refreshToken without a guard'],
        recommendation: 'Require the guard before refreshToken runs.',
        sourceAgentId: 'council-security',
      }],
    }));
    const tool = new ReviewCouncilTool({ service: { run }, catalog });

    const text = await tool.execute({ request: 'revise a mudança de auth com o conselho' });

    expect(text).toContain('Verdict: revise');
    expect(text).toContain('Reviewers executed: none');
  });
});
