/**
 * Background Swarm Task Manager.
 * Enables non-blocking asynchronous swarm delegation, allowing the CLI loop and interactive user
 * to continue working while multi-agent specialists execute tasks in background daemon workers.
 */

import { TerminalAudioNotifier } from '../../../../presentation/cli/presentation/TerminalAudioNotifier.js';
import { SystemPowerWakeLockService } from '../../../../../src/domain/execution/infrastructure/system/SystemPowerWakeLockService.js';
import { GitWorktreeManager, type WorktreeInfo } from '../worktree/GitWorktreeManager.js';
import { ZavorthComposeParserService } from '../../../surface/application/services/compose/ZavorthComposeParserService.js';
import { logger } from '../../../../logger.js';
import type { SwarmExecutionPlan } from '../DynamicSwarmPlanner.js';

export interface BackgroundSwarmTaskOptions {
  isolateInWorktree?: boolean;
  baseBranch?: string;
  autoCommit?: boolean;
  commitMessage?: string;
  cleanupWorktree?: boolean;
  projectRoot?: string;
}

export interface BackgroundSwarmTask {
  id: string;
  description: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  startedAt: string;
  completedAt?: string;
  durationMs?: number;
  report?: SwarmExecutionPlan;
  worktree?: WorktreeInfo;
  diff?: string;
  commitHash?: string;
  error?: string;
  wait?: () => Promise<BackgroundSwarmTask>;
}

export class BackgroundSwarmManager {
  private static tasks = new Map<string, BackgroundSwarmTask>();
  private static abortControllers = new Map<string, AbortController>();
  private static waitResolvers = new Map<string, (task: BackgroundSwarmTask) => void>();

  /**
   * Spawns a multi-agent swarm task asynchronously in the background.
   * Isolates subagent file operations in a dedicated Git worktree when available.
   */
  static startTask(
    taskId: string,
    description: string,
    executor: (worktreePath?: string) => Promise<SwarmExecutionPlan>,
    options: BackgroundSwarmTaskOptions = {},
  ): BackgroundSwarmTask {
    let resolveWait: (t: BackgroundSwarmTask) => void = () => {};
    const waitPromise = new Promise<BackgroundSwarmTask>((res) => {
      resolveWait = res;
    });
    this.waitResolvers.set(taskId, resolveWait);

    const task: BackgroundSwarmTask = {
      id: taskId,
      description,
      status: 'running',
      startedAt: new Date().toISOString(),
      wait: () => waitPromise,
    };

    this.tasks.set(taskId, task);
    const abortController = new AbortController();
    this.abortControllers.set(taskId, abortController);

    // Launch background execution worker with OS power wake-lock
    const lockTicket = SystemPowerWakeLockService.acquireLock(`Background Swarm: ${description}`);
    const startTime = Date.now();
    const worktreeManager = new GitWorktreeManager(options.projectRoot || process.cwd());

    (async () => {
      let activeWorktree: WorktreeInfo | undefined;
      try {
        const composeConfig = ZavorthComposeParserService.getActiveConfig();
        const composeAllowsIsolation = composeConfig?.services.swarm?.isolation !== 'none';
        const shouldIsolate = (options.isolateInWorktree ?? composeAllowsIsolation) && (await worktreeManager.isGitRepository());
        if (shouldIsolate) {
          try {
            activeWorktree = await worktreeManager.createWorktree(taskId, options.baseBranch);
            task.worktree = activeWorktree;
          } catch (err: unknown) {
            logger.warn(`[BackgroundSwarm] Failed to create git worktree for task "${taskId}", falling back to root workspace`, {
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        const effectivePath = activeWorktree ? activeWorktree.path : (options.projectRoot || process.cwd());
        const report = await executor(effectivePath);

        const existing = this.tasks.get(taskId);
        if (existing && existing.status !== 'cancelled') {
          existing.status = 'completed';
          existing.completedAt = new Date().toISOString();
          existing.durationMs = Date.now() - startTime;
          existing.report = report;

          if (activeWorktree) {
            try {
              const diff = await worktreeManager.getWorktreeDiff(taskId);
              existing.diff = diff;

              if (options.autoCommit && diff) {
                const commitResult = await worktreeManager.commitWorktree(
                  taskId,
                  options.commitMessage || `swarm(${taskId}): ${description}`,
                );
                existing.commitHash = commitResult.commitHash;
              }

              if (options.cleanupWorktree !== false) {
                await worktreeManager.cleanupWorktree(taskId);
              }
            } catch (err: unknown) {
              logger.warn(`[BackgroundSwarm] Failed to inspect or cleanup worktree for task "${taskId}"`, {
                error: err instanceof Error ? err.message : String(err),
              });
            }
          }

          // Play subtle notification chime upon async task completion
          TerminalAudioNotifier.playCompletionChime();
        }
      } catch (err: unknown) {
        const existing = this.tasks.get(taskId);
        if (existing && existing.status !== 'cancelled') {
          existing.status = 'failed';
          existing.completedAt = new Date().toISOString();
          existing.durationMs = Date.now() - startTime;
          existing.error = err instanceof Error ? err.message : String(err);
        }
      } finally {
        this.abortControllers.delete(taskId);
        SystemPowerWakeLockService.releaseLock(lockTicket.id);
        const resolver = this.waitResolvers.get(taskId);
        if (resolver) {
          this.waitResolvers.delete(taskId);
          const finalTask = this.tasks.get(taskId) || task;
          resolver(finalTask);
        }
      }
    })();

    return task;
  }

  /**
   * Lists all background swarm tasks.
   */
  static listTasks(): BackgroundSwarmTask[] {
    return Array.from(this.tasks.values()).sort(
      (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
    );
  }

  /**
   * Retrieves a specific background task.
   */
  static getTask(taskId: string): BackgroundSwarmTask | null {
    return this.tasks.get(taskId) || null;
  }

  /**
   * Cancels a running background task.
   */
  static cancelTask(taskId: string): boolean {
    const task = this.tasks.get(taskId);
    if (!task) return false;

    if (task.status === 'running') {
      task.status = 'cancelled';
      task.completedAt = new Date().toISOString();
      const ctrl = this.abortControllers.get(taskId);
      if (ctrl) {
        ctrl.abort();
        this.abortControllers.delete(taskId);
      }
      if (task.worktree) {
        const manager = new GitWorktreeManager();
        void manager.cleanupWorktree(taskId);
      }
      const resolver = this.waitResolvers.get(taskId);
      if (resolver) {
        this.waitResolvers.delete(taskId);
        resolver(task);
      }
      return true;
    }
    return false;
  }

  /**
   * Clears finished tasks from memory.
   */
  static clearCompleted(): void {
    for (const [id, task] of this.tasks.entries()) {
      if (task.status !== 'running') {
        this.tasks.delete(id);
      }
    }
  }
}
