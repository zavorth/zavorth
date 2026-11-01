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
    approvalHarness: { evaluateAutoApproval: () => approval },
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
    const tool = new ReviewCouncilTool({
      liveRunner: liveRunnerWithPlaneOutputs(
        { 'council-correctness': CRITICAL },
        { autoApproved: false, reason: 'no active workspace mandate covers the council launch' },
      ),
      catalog,
    });

    const text = await tool.execute({ request: 'revise a mudança de auth com o conselho' });

    expect(text).toContain('Reviewers executed: 0/5');
    expect(text).toContain('approval is required');
    expect(text).toContain('no active workspace mandate');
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
