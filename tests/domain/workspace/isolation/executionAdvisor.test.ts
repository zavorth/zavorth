import { IsolatedWorktreeSubagentRunner } from '../../../../src/domain/execution/agents/worktree/IsolatedWorktreeSubagentRunner.js';
import type { GitWorktreeManager } from '../../../../src/domain/execution/agents/worktree/GitWorktreeManager.js';
import { SandboxServiceExecutionAdvisor, StaticExecutionAdvisor } from '../../../../src/domain/workspace/isolation/executionAdvisor.js';
import { IsolationPlane } from '../../../../src/domain/workspace/isolation/isolationPlane.js';

function workspace(kind: 'copy' | 'git-worktree'): {
  kind: 'copy' | 'git-worktree';
  path: string;
  createdAt: string;
} {
  return { kind, path: '/tmp/ws', createdAt: new Date(0).toISOString() };
}

describe('StaticExecutionAdvisor', () => {
  it('suggests host when no runtime is available', () => {
    const suggestion = new StaticExecutionAdvisor().suggestTier(workspace('git-worktree'));
    expect(suggestion.tier).toBe('host');
    expect(suggestion.reasons.length).toBeGreaterThan(0);
  });

  it('suggests container when docker is available', () => {
    const suggestion = new StaticExecutionAdvisor({ dockerAvailable: true, firecrackerAvailable: false })
      .suggestTier(workspace('git-worktree'));
    expect(suggestion.tier).toBe('container');
  });
});

describe('SandboxServiceExecutionAdvisor', () => {
  it('forwards live availability without owning tier policy', () => {
    const advisor = new SandboxServiceExecutionAdvisor({
      isDockerAvailable: () => true,
      isFirecrackerAvailable: () => false,
    });
    expect(advisor.suggestTier(workspace('copy')).tier).toBe('container');
  });

  it('degrades to host when probes throw', () => {
    const advisor = new SandboxServiceExecutionAdvisor({
      isDockerAvailable: () => { throw new Error('daemon down'); },
      isFirecrackerAvailable: () => { throw new Error('daemon down'); },
    });
    expect(advisor.suggestTier(workspace('copy')).tier).toBe('host');
  });
});

describe('IsolationPlane execution bridge', () => {
  it('suggests execution tiers through the plane', () => {
    const plane = new IsolationPlane({ mode: 'copy' });
    expect(plane.suggestExecution(workspace('git-worktree')).tier).toBe('host');
  });
});

describe('IsolatedWorktreeSubagentRunner execution tier', () => {
  it('annotates task results without touching git', async () => {
    const stub = {
      createWorktree: async (id: string) => ({
        id,
        path: '/tmp/fake-wt',
        branch: `agent/worktree-${id}`,
        baseBranch: 'main',
        createdAt: new Date(0).toISOString(),
      }),
      getWorktreeDiff: async () => 'diff --git fake',
      commitWorktree: async () => ({ commitHash: 'abc', branch: 'b', filesChanged: 1 }),
      cleanupWorktree: async () => true,
    } as unknown as GitWorktreeManager;
    const runner = new IsolatedWorktreeSubagentRunner(stub);
    const result = await runner.runTask({
      taskId: 'tier-check',
      taskName: 'tier check',
      prompt: 'do nothing',
      executor: async () => 'ok',
    });
    expect(result.status).toBe('success');
    expect(result.executionTier).toBe('host');
  });
});
