import type { Task, TaskStatus } from '../../../../contracts/core/TaskContract.js';
import { isTaskSource } from '../../../../contracts/core/PlatformContract.js';

/** Per-invocation scope of a governed command handed to channel listeners. */
export type SurfaceCommandLifecycleScope = {
  command: string;
  surface: string;
  requestedBy: string;
  chatId: string;
  rawInput: string;
};

/** Task materialization spec reported when a governed command is accepted. */
export type SurfaceCommandTaskSpec = {
  commandType: string;
  intent: string | null;
  workspace: string | null;
  executor: string | null;
  requiresPlanning: boolean;
  requiresApproval: boolean;
  riskLevel: number;
  metadata: Record<string, unknown>;
};

/** Outcome refs and summaries reported when a governed command settles. */
export type SurfaceCommandTaskOutcome = {
  success: boolean;
  metadata: Record<string, unknown>;
  targetFiles?: string[];
  diffSummary?: string | null;
  resultSummary: string;
  errorSummary: string | null;
};

/**
 * Recorder bound to one command invocation. The per-invocation closure makes
 * phase correlation trivial and safe under interleaved async commands.
 */
export type SurfaceCommandLifecycleRecorder = {
  recordAccepted(spec: SurfaceCommandTaskSpec): void;
  recordRunning(): void;
  recordSettled(outcome: SurfaceCommandTaskOutcome): void;
};

/** Channel listener seam: return null when the scope needs no task tracking. */
export type SurfaceCommandLifecycleObserver = (
  scope: SurfaceCommandLifecycleScope,
) => SurfaceCommandLifecycleRecorder | null;

type TaskLifecycleTaskManager = {
  createPendingTask(
    chatId: string,
    userId: string,
    rawMessage: string,
    normalizedMessage: string,
    commandType: string,
    source?: Task['source'],
    metadataPatch?: Record<string, unknown>,
  ): Task;
  advanceState(task: Task, nextStatus: TaskStatus): void;
  saveTask(task: Task): void;
};

/**
 * Default listener that materializes governed command lifecycles as tasks in
 * the central task store: accepted → pending/parsed, running, settled →
 * completed/failed, with the reported metadata and summaries preserved. Any
 * channel flowing through the shared boundary gets task tracking for free.
 */
export function createCommandTaskLifecycleListener(deps: {
  taskManager: TaskLifecycleTaskManager;
}): SurfaceCommandLifecycleObserver {
  const { taskManager } = deps;
  return (scope) => {
    let task: Task | null = null;
    const source = isTaskSource(scope.surface) ? scope.surface : 'system';
    return {
      recordAccepted: (spec) => {
        task = taskManager.createPendingTask(
          scope.chatId,
          scope.requestedBy,
          scope.rawInput,
          scope.rawInput.toLowerCase(),
          spec.commandType,
          source,
        );
        task.intent = spec.intent ?? 'unknown';
        task.workspace = spec.workspace;
        task.executor_used = spec.executor;
        task.requires_planning = spec.requiresPlanning;
        task.requires_approval = spec.requiresApproval;
        task.risk_level = spec.riskLevel;
        task.metadata = { ...(task.metadata || {}), ...spec.metadata };
        taskManager.saveTask(task);
        taskManager.advanceState(task, 'parsed');
      },
      recordRunning: () => {
        if (task) {
          taskManager.advanceState(task, 'running');
        }
      },
      recordSettled: (outcome) => {
        if (!task) {
          return;
        }
        task.metadata = { ...(task.metadata || {}), ...outcome.metadata };
        if (outcome.targetFiles !== undefined) {
          task.target_files = outcome.targetFiles;
        }
        if (outcome.diffSummary !== undefined) {
          task.diff_summary = outcome.diffSummary;
        }
        task.result_summary = outcome.resultSummary;
        task.error_summary = outcome.errorSummary;
        taskManager.saveTask(task);
        taskManager.advanceState(task, outcome.success ? 'completed' : 'failed');
      },
    };
  };
}
