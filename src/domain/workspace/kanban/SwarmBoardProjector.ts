import { logger } from '../../../logger.js';
import { parseSwarmPlaneEvent } from '../../../domain/execution/infrastructure/SwarmPlaneEvents.js';
import type { SwarmPlaneEvent } from '../../../domain/execution/infrastructure/SwarmPlaneEvents.js';

/**
 * Swarm Scale Plane → kanban board read projector.
 *
 * The plane keeps full ownership of run state (planning, execution, reducer,
 * persistence). This projector is a READ MODEL only: it reflects every worker
 * of every active plane mission onto the board as one card per worker and
 * never writes back into the plane.
 *
 * Synchronization is PUSH-BASED ("the plane grows events"): the plane emits a
 * typed, Zod-validated SwarmPlaneEvent at every status transition and the
 * composition root fans each event out to onPlaneEvent(), which reconciles the
 * board immediately. The polling timer this projector used to run is GONE —
 * startPolling()/stopPolling() survive only as documented no-op compatibility
 * shims for external re-arm call sites (zavorth_delegate). refresh() stays
 * public: manual reconciliation remains useful.
 *
 * Why the composition fans out instead of subscribing to the runtime bus: the
 * projector is constructed during the FOUNDATION bootstrap while the bus
 * token is only registered later by the surface runtime, so a subscription
 * armed at construction would race the boot order. The fan-out resolves the
 * projector lazily at emission time — registration order can never sever the
 * connection. dispose() is the unsubscribe: events are ignored afterwards.
 *
 * Idempotency: refresh() reconciles by card metadata (planeRunId + planeAgentId,
 * also mirrored into the card description so searchCards/listCards can find
 * the projection). Re-running refresh() — including under an event storm for
 * one run — never duplicates cards; status changes move the existing card
 * with a KanbanCallerContext reason.
 */

export type SwarmPlaneMissionStatus = 'planned' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
export type SwarmPlaneWorkerStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

/** Minimal structural run view — satisfied by SwarmBoardReaderAdapter views and raw plane snapshots. */
export type SwarmPlaneMissionRunView = {
  runId: string;
  objective: string;
  status: SwarmPlaneMissionStatus;
  completedAt?: string | null;
  agents: ReadonlyArray<{
    agentId: string;
    lane: string;
    title: string;
    status: SwarmPlaneWorkerStatus;
    summary: string | null;
    error: string | null;
  }>;
};

/** Minimal structural plane read port — satisfied by SwarmBoardReaderAdapter (and the raw plane service). */
export interface SwarmPlaneReadPortLike {
  listRuns(): readonly SwarmPlaneMissionRunView[];
  getRun(runId: string): SwarmPlaneMissionRunView | null;
}

/** Minimal structural board card slice the projector needs for reconciliation. */
type ProjectedBoardCard = {
  id: string;
  title: string;
  column_name: string;
  subagent_id: string | null;
  metadata: Record<string, unknown>;
};

/** Minimal structural dispatcher slice — satisfied by KanbanSQLiteDispatcherService. */
export interface KanbanDispatcherLike {
  getBoardsFull(): Array<{ id: string; name: string; columns: string[]; cardCount: number }>;
  createBoard(name: string, columns?: string[]): string;
  getBoardFull(boardId: string): { board: { id: string; name: string; columns: string[] }; cards: ProjectedBoardCard[] } | null;
  addCard(boardId: string, title: string, options?: {
    description?: string;
    column?: string;
    priority?: 'low' | 'medium' | 'high' | 'critical';
    assignee?: string;
    labels?: string[];
    metadata?: Record<string, unknown>;
  }): string;
  moveCard(
    boardId: string,
    cardId: string,
    targetColumn: string,
    reason?: string,
    context?: { callerSubagentId?: string | null; callerDepth?: number | null; parentSubagentId?: string | null },
  ): string;
  assignSubagent(cardId: string, subagentId: string | null): string;
}

/** Board name for the swarm mission projection; the dispatcher derives the board id from it. */
export const SWARM_MISSION_BOARD_NAME = 'Zavorth Swarm Missions';
/** Column model owned by the projector (the board API takes arbitrary column names). */
export const SWARM_MISSION_BOARD_COLUMNS = ['todo', 'in_progress', 'done', 'blocked', 'cancelled'] as const;

const COLUMN_FOR_WORKER_STATUS: Record<SwarmPlaneWorkerStatus, string> = {
  queued: 'todo',
  running: 'in_progress',
  completed: 'done',
  failed: 'blocked',
  cancelled: 'cancelled',
};

const PROJECTOR_CALLER_CONTEXT = {
  callerSubagentId: 'swarm-board-projector',
  callerDepth: 0,
  parentSubagentId: null,
} as const;

export type SwarmBoardProjectionSummary = {
  boardId: string | null;
  activeRuns: number;
  projectedWorkers: number;
  createdCards: number;
  movedCards: number;
};

function isMissionActive(status: SwarmPlaneMissionStatus): boolean {
  return status === 'planned' || status === 'running' || status === 'paused';
}

function cardKey(runId: string, agentId: string): string {
  return `${runId}::${agentId}`;
}

function readRunIdFromMetadata(card: ProjectedBoardCard): string | null {
  const value = card.metadata?.planeRunId;
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function readAgentIdFromMetadata(card: ProjectedBoardCard): string | null {
  const value = card.metadata?.planeAgentId;
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export class SwarmBoardProjector {
  private readonly dispatcher: KanbanDispatcherLike;
  private readonly planeReader: SwarmPlaneReadPortLike | (() => SwarmPlaneReadPortLike | null);
  private readonly boardName: string;
  /** Unsubscribe semantics: a disposed projector ignores further plane events. */
  private disposed = false;

  public constructor(options: {
    dispatcher: KanbanDispatcherLike;
    /** Direct port, or a lazy provider (e.g. a ServiceRegistry resolver evaluated per refresh). */
    planeReader: SwarmPlaneReadPortLike | (() => SwarmPlaneReadPortLike | null);
    boardName?: string;
  }) {
    this.dispatcher = options.dispatcher;
    this.planeReader = options.planeReader;
    this.boardName = options.boardName ?? SWARM_MISSION_BOARD_NAME;
  }

  /**
   * Event intake: the composition root (or any bus consumer) pushes one plane
   * lifecycle event and the projector reconciles immediately. Zod-validated
   * at this boundary — an invalid payload is dropped with a warn. Failure-
   * isolated: a refresh failure NEVER propagates back into the plane's
   * emission path; the next event (or a manual refresh) reconciles.
   */
  public onPlaneEvent(event: SwarmPlaneEvent): void {
    if (this.disposed) {
      return;
    }
    const parsed = parseSwarmPlaneEvent(event);
    if (parsed === null) {
      logger.warn('[SwarmBoardProjector] invalid swarm plane event ignored.', { event });
      return;
    }
    try {
      this.refresh();
    } catch (error: unknown) {
      logger.warn('[SwarmBoardProjector] event-driven refresh failed; the next event or a manual refresh reconciles.', {
        kind: parsed.kind,
        runId: parsed.runId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Stops the projector from reacting to further plane events (idempotent; shutdown hook). */
  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    logger.info('[SwarmBoardProjector] disposed; plane events are ignored from now on.');
  }

  /**
   * @deprecated Compatibility shim — the projector is event-driven now.
   * Arming is a no-op: the composition fans plane lifecycle events into
   * onPlaneEvent() unconditionally, so there is nothing to arm.
   */
  public startPolling(_intervalMs?: number): void {
    // Intentional no-op (polling was replaced by push events).
  }

  /** @deprecated Compatibility shim — the polling loop is gone; nothing to stop. */
  public stopPolling(): void {
    // Intentional no-op (polling was replaced by push events).
  }

  /**
   * Projects every worker of every active plane mission onto the board.
   * Idempotent: existing cards are reconciled by metadata and moved on status
   * change; only missing workers create cards. The plane keeps ownership of
   * all mission state — this never mutates plane data.
   */
  public refresh(): SwarmBoardProjectionSummary {
    const summary: SwarmBoardProjectionSummary = {
      boardId: null,
      activeRuns: 0,
      projectedWorkers: 0,
      createdCards: 0,
      movedCards: 0,
    };
    const plane = this.resolvePlane();
    if (!plane) {
      logger.warn('[SwarmBoardProjector] Swarm Scale Plane read port unavailable; nothing to project.');
      return summary;
    }

    const activeRuns = plane.listRuns().filter((run) => isMissionActive(run.status));
    summary.activeRuns = activeRuns.length;
    if (activeRuns.length === 0) {
      return summary;
    }

    const boardId = this.ensureBoard();
    if (!boardId) {
      return summary;
    }
    summary.boardId = boardId;

    const board = this.dispatcher.getBoardFull(boardId);
    if (!board) {
      logger.warn('[SwarmBoardProjector] board Full read failed after ensure.', { boardId });
      return summary;
    }

    const existingByKey = new Map<string, ProjectedBoardCard>();
    for (const card of board.cards) {
      const runId = readRunIdFromMetadata(card);
      const agentId = readAgentIdFromMetadata(card);
      if (runId && agentId) {
        existingByKey.set(cardKey(runId, agentId), card);
      }
    }

    for (const run of activeRuns) {
      for (const worker of run.agents) {
        summary.projectedWorkers += 1;
        const targetColumn = COLUMN_FOR_WORKER_STATUS[worker.status];
        if (!board.board.columns.includes(targetColumn)) {
          logger.warn('[SwarmBoardProjector] board column model is missing the mapped column; worker card skipped.', {
            boardId,
            targetColumn,
            workerStatus: worker.status,
          });
          continue;
        }
        const existing = existingByKey.get(cardKey(run.runId, worker.agentId));
        if (!existing) {
          const addResult = this.dispatcher.addCard(boardId, worker.title, {
            column: targetColumn,
            description: `[swarm:${run.runId}] ${worker.title}${worker.error ? ` — error: ${worker.error.slice(0, 200)}` : worker.summary ? ` — ${worker.summary.slice(0, 200)}` : ''}`,
            priority: worker.status === 'failed' ? 'high' : 'medium',
            metadata: {
              planeRunId: run.runId,
              planeAgentId: worker.agentId,
              planeLane: worker.lane,
              planeWorkerStatus: worker.status,
            },
          });
          const cardIdMatch = addResult.match(/ID: (card_\w+)/);
          if (!cardIdMatch) {
            logger.warn('[SwarmBoardProjector] addCard did not return a card id; worker card not subagent-bound.', {
              boardId,
              runId: run.runId,
              agentId: worker.agentId,
              addResult,
            });
            continue;
          }
          this.dispatcher.assignSubagent(cardIdMatch[1], worker.agentId);
          summary.createdCards += 1;
          continue;
        }
        if (existing.column_name !== targetColumn) {
          const moveResult = this.dispatcher.moveCard(
            boardId,
            existing.id,
            targetColumn,
            `Swarm mission ${run.runId}: worker ${worker.agentId} ${existing.column_name}→${targetColumn} (${worker.status})`,
            PROJECTOR_CALLER_CONTEXT,
          );
          if (moveResult.startsWith('Error:')) {
            logger.warn('[SwarmBoardProjector] card move failed.', { boardId, cardId: existing.id, moveResult });
            continue;
          }
          summary.movedCards += 1;
        }
        if (existing.subagent_id !== worker.agentId) {
          this.dispatcher.assignSubagent(existing.id, worker.agentId);
        }
      }
    }

    return summary;
  }

  private resolvePlane(): SwarmPlaneReadPortLike | null {
    const resolved = typeof this.planeReader === 'function'
      ? this.planeReader()
      : this.planeReader;
    return resolved ?? null;
  }

  /** Creates the projection board when missing; returns its id (or null on failure). */
  private ensureBoard(): string | null {
    const boards = this.dispatcher.getBoardsFull();
    const existing = boards.find((board) => board.name === this.boardName || board.id === this.boardName.toLowerCase().replace(/[^a-z0-9_]/g, '_'));
    if (existing) {
      return existing.id;
    }
    const createResult = this.dispatcher.createBoard(this.boardName, [...SWARM_MISSION_BOARD_COLUMNS]);
    if (createResult.startsWith('Error:')) {
      logger.warn('[SwarmBoardProjector] board creation failed.', { boardName: this.boardName, createResult });
      return null;
    }
    const created = this.dispatcher.getBoardsFull().find((board) => board.name === this.boardName);
    return created?.id ?? null;
  }
}
