/**
 * Companion board contracts (F5).
 *
 * The board is the live read model over swarm conversations: every run the
 * companion launched, with its in-flight threads, plus task reviews a human
 * can open from any surface. Read-only by design - the board never mutates
 * the plane; the plane stays the single source of truth.
 */

export type CompanionBoardRunStatus = 'planned' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';

export type CompanionBoardAgentStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface CompanionBoardAgentView {
  readonly agentId: string;
  readonly lane: string;
  readonly title: string;
  readonly status: CompanionBoardAgentStatus;
  readonly summary: string | null;
  readonly error: string | null;
}

export interface CompanionBoardRunView {
  readonly runId: string;
  readonly objective: string;
  readonly status: CompanionBoardRunStatus;
  readonly updatedAt: string;
  readonly completedAt: string | null;
  readonly completedAgents: number;
  readonly failedAgents: number;
  readonly conflictCount: number;
  readonly stepsUsed: number;
  readonly stepsMax: number;
  readonly synthesis: string | null;
  readonly confidence: number | null;
  readonly agents: readonly CompanionBoardAgentView[];
}

/** Full detail for one task (agent) of a run - what "review task" opens. */
export interface CompanionBoardTaskDetail {
  readonly runId: string;
  readonly agentId: string;
  readonly lane: string;
  readonly title: string;
  readonly instruction: string;
  readonly status: CompanionBoardAgentStatus;
  readonly summary: string | null;
  readonly output: string | null;
  readonly error: string | null;
  readonly conflictKey: string | null;
  readonly claimedAt: string | null;
  readonly completedAt: string | null;
}

export interface CompanionTaskReview {
  readonly runId: string;
  readonly agentId: string;
  readonly lane: string;
  readonly title: string;
  readonly instruction: string;
  readonly status: CompanionBoardAgentStatus;
  readonly summary: string | null;
  readonly output: string | null;
  readonly error: string | null;
  readonly conflictKey: string | null;
  readonly completedAt: string | null;
}

/** Read port over the swarm plane - satisfied by SwarmBoardReaderAdapter. */
export interface ICompanionBoardReader {
  listRuns(): readonly CompanionBoardRunView[];
  getRun(runId: string): CompanionBoardRunView | null;
  getTask(runId: string, agentId: string): CompanionBoardTaskDetail | null;
}

export type CompanionBoardErrorCode =
  | 'BOARD_UNAVAILABLE'
  | 'RUN_NOT_FOUND'
  | 'TASK_NOT_FOUND'
  | 'TASK_NOT_COMPLETED';

export class CompanionBoardError extends Error {
  public readonly code: CompanionBoardErrorCode;

  public constructor(code: CompanionBoardErrorCode, message: string) {
    super(message);
    this.name = 'CompanionBoardError';
    this.code = code;
  }
}
