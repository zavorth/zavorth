import {
  CompanionBoardError,
  type CompanionBoardRunView,
  type CompanionTaskReview,
  type ICompanionBoardReader,
} from '../../contracts/CompanionBoardContracts.js';

export interface CompanionBoardServiceOptions {
  readonly reader: ICompanionBoardReader;
  readonly maxRunsPerBoard?: number;
  readonly now?: () => Date;
}

export interface CompanionBoardSnapshotResult {
  readonly runs: readonly CompanionBoardRunView[];
  readonly generatedAt: string;
}

const DEFAULT_MAX_RUNS = 5;
const LIVE_STATUSES = new Set(['running', 'planned']);

/**
 * Companion board (F5) - the live read model over swarm conversations.
 *
 * Shows in-flight threads first, then the most recent runs, and opens
 * completed (or failed) task reviews. Read-only: the board never mutates
 * the plane; it only narrows what the plane already knows.
 */
export class CompanionBoardService {
  private readonly reader: ICompanionBoardReader;
  private readonly maxRunsPerBoard: number;
  private readonly now: () => Date;

  public constructor(options: CompanionBoardServiceOptions) {
    this.reader = options.reader;
    this.maxRunsPerBoard = options.maxRunsPerBoard ?? DEFAULT_MAX_RUNS;
    this.now = options.now ?? (() => new Date());
  }

  /** Live runs first (running, then planned), then most recently updated. */
  public buildBoard(input: { readonly limit?: number } = {}): CompanionBoardSnapshotResult {
    const limit = Math.max(1, input.limit ?? this.maxRunsPerBoard);
    const runs = [...this.reader.listRuns()].sort((a, b) => {
      const aLive = LIVE_STATUSES.has(a.status) ? 0 : 1;
      const bLive = LIVE_STATUSES.has(b.status) ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    return {
      runs: runs.slice(0, limit),
      generatedAt: this.now().toISOString(),
    };
  }

  /** Opens one task review. Only finished tasks can be reviewed. */
  public buildTaskReview(runId: string, taskId: string): CompanionTaskReview {
    const run = this.reader.getRun(runId);
    if (!run) {
      throw new CompanionBoardError(
        'RUN_NOT_FOUND',
        `Run "${runId}" was not found. Ask for the board to list the current runs first.`,
      );
    }

    const task = this.reader.getTask(runId, taskId);
    if (!task) {
      throw new CompanionBoardError(
        'TASK_NOT_FOUND',
        `Task "${taskId}" was not found in run "${runId}". Review the run's agents in the board payload for valid task ids.`,
      );
    }
    if (task.status === 'queued' || task.status === 'running') {
      throw new CompanionBoardError(
        'TASK_NOT_COMPLETED',
        `Task "${taskId}" is still ${task.status}; only finished tasks can be reviewed. Ask again once it completes.`,
      );
    }

    return {
      runId: task.runId,
      agentId: task.agentId,
      lane: task.lane,
      title: task.title,
      instruction: task.instruction,
      status: task.status,
      summary: task.summary,
      output: task.output,
      error: task.error,
      conflictKey: task.conflictKey,
      completedAt: task.completedAt,
    };
  }
}
