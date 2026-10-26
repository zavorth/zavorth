import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { BackgroundSwarmManager } from '../../../src/domain/execution/agents/swarm/BackgroundSwarmManager.js';
import { GitWorktreeManager } from '../../../src/domain/execution/agents/worktree/GitWorktreeManager.js';
import type { SwarmExecutionPlan } from '../../../src/domain/execution/agents/DynamicSwarmPlanner.js';

describe('BackgroundSwarmWorktreeIntegration', () => {
  beforeEach(() => {
    BackgroundSwarmManager.clearCompleted();
  });

  afterEach(() => {
    BackgroundSwarmManager.clearCompleted();
    jest.restoreAllMocks();
  });

  it('runs swarm task inside isolated worktree when git is present', async () => {
    jest.spyOn(GitWorktreeManager.prototype, 'isGitRepository').mockResolvedValue(true);
    jest.spyOn(GitWorktreeManager.prototype, 'createWorktree').mockResolvedValue({
      id: 'wt_test_task',
      path: '/mock/isolated/worktree/wt_test_task',
      branch: 'agent/worktree-wt_test_task',
      baseBranch: 'main',
      createdAt: new Date().toISOString(),
    });
    jest.spyOn(GitWorktreeManager.prototype, 'getWorktreeDiff').mockResolvedValue('diff --git a/file.ts b/file.ts');
    const cleanupSpy = jest.spyOn(GitWorktreeManager.prototype, 'cleanupWorktree').mockResolvedValue(true);

    let observedCwd = '';
    const mockExecutor = async (cwd?: string): Promise<SwarmExecutionPlan> => {
      observedCwd = cwd || '';
      return {
        taskId: 'wt_test_task',
        taskDescription: 'Isolated worker test',
        status: 'success',
        specialists: [],
        treeView: '',
        selfHealing: { passed: true, attempts: 1, remainingErrors: [], fixedErrors: [], consensusScore: 1.0 },
        totalCostUsd: 0,
        totalDurationMs: 10,
        finalSynthesis: 'Done',
      };
    };

    const task = BackgroundSwarmManager.startTask('wt_test_task', 'Isolated worker test', mockExecutor, {
      isolateInWorktree: true,
      cleanupWorktree: true,
    });

    await task.wait?.();

    expect(observedCwd).toBe('/mock/isolated/worktree/wt_test_task');
    expect(task.worktree?.branch).toBe('agent/worktree-wt_test_task');
    expect(task.diff).toContain('diff --git');
    expect(cleanupSpy).toHaveBeenCalledWith('wt_test_task');
  });

  it('falls back gracefully to standard cwd when git worktree creation fails', async () => {
    jest.spyOn(GitWorktreeManager.prototype, 'isGitRepository').mockResolvedValue(true);
    jest.spyOn(GitWorktreeManager.prototype, 'createWorktree').mockRejectedValue(new Error('Git worktree add error'));

    let observedCwd = '';
    const mockExecutor = async (cwd?: string): Promise<SwarmExecutionPlan> => {
      observedCwd = cwd || '';
      return {
        taskId: 'fallback_task',
        taskDescription: 'Fallback test',
        status: 'success',
        specialists: [],
        treeView: '',
        selfHealing: { passed: true, attempts: 1, remainingErrors: [], fixedErrors: [], consensusScore: 1.0 },
        totalCostUsd: 0,
        totalDurationMs: 10,
        finalSynthesis: 'Done',
      };
    };

    const task = BackgroundSwarmManager.startTask('fallback_task', 'Fallback test', mockExecutor, {
      isolateInWorktree: true,
    });

    await task.wait?.();

    expect(observedCwd).toBe(process.cwd());
    expect(task.status).toBe('completed');
  });
});
