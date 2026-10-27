import fs from 'fs';
import os from 'os';
import path from 'path';
import { KanbanSQLiteDispatcherService } from '../../../../src/domain/workspace/KanbanSQLiteDispatcherService.js';
import {
  SWARM_MISSION_BOARD_COLUMNS,
  SWARM_MISSION_BOARD_NAME,
  SwarmBoardProjector,
  type SwarmPlaneMissionRunView,
  type SwarmPlaneWorkerStatus,
} from '../../../../src/domain/workspace/kanban/SwarmBoardProjector.js';

function makeRun(runId: string, workerStatuses: SwarmPlaneWorkerStatus[], status: 'running' | 'completed' = 'running'): SwarmPlaneMissionRunView {
  return {
    runId,
    objective: `Objective for ${runId}`,
    status,
    completedAt: null,
    agents: workerStatuses.map((workerStatus, index) => ({
      agentId: `agent-${index + 1}`,
      lane: 'researcher',
      title: `Worker ${index + 1} of ${runId}`,
      status: workerStatus,
      summary: null,
      error: null,
    })),
  };
}

function makePort(runs: SwarmPlaneMissionRunView[]): { listRuns(): SwarmPlaneMissionRunView[]; getRun(runId: string): SwarmPlaneMissionRunView | null } {
  return {
    listRuns: () => runs,
    getRun: (runId) => runs.find((run) => run.runId === runId) ?? null,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('SwarmBoardProjector', () => {
  let tempDir: string;
  let dispatcher: KanbanSQLiteDispatcherService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-projector-'));
    dispatcher = new KanbanSQLiteDispatcherService({ dbPath: path.join(tempDir, 'kanban.sqlite') });
  });

  afterEach(() => {
    dispatcher.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('projects a 3-worker run as 3 cards with correct subagent ids and columns', () => {
    const run = makeRun('swarm-scale:run-1', ['queued', 'running', 'completed']);
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([run]) });

    const summary = projector.refresh();

    expect(summary.activeRuns).toBe(1);
    expect(summary.createdCards).toBe(3);
    expect(summary.boardId).toBeTruthy();

    const board = dispatcher.getBoardFull(summary.boardId ?? '');
    expect(board).not.toBeNull();
    expect(board?.board.columns).toEqual([...SWARM_MISSION_BOARD_COLUMNS]);

    expect(board?.cards).toHaveLength(3);
    const bySubagent = new Map((board?.cards ?? []).map((card) => [card.subagent_id, card]));
    expect(bySubagent.get('agent-1')?.column_name).toBe('todo');
    expect(bySubagent.get('agent-2')?.column_name).toBe('in_progress');
    expect(bySubagent.get('agent-3')?.column_name).toBe('done');

    // Reconcile metadata carries the plane run id for search-based reconcile.
    for (const card of board?.cards ?? []) {
      expect(card.metadata.planeRunId).toBe('swarm-scale:run-1');
      expect(typeof card.metadata.planeAgentId).toBe('string');
    }
    // The run id is mirrored into the description so searchCards finds cards.
    const search = dispatcher.searchCards(summary.boardId ?? '', 'swarm-scale:run-1');
    expect(search).toContain('3');
  });

  it('moves cards when a worker transitions running→completed (idempotent refresh)', () => {
    const runs: SwarmPlaneMissionRunView[] = [makeRun('swarm-scale:run-2', ['running', 'running'])];
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort(runs) });

    const first = projector.refresh();
    expect(first.createdCards).toBe(2);

    // Same state again: no duplicates, no moves.
    const second = projector.refresh();
    expect(second.createdCards).toBe(0);
    expect(second.movedCards).toBe(0);
    const boardAfterSecond = dispatcher.getBoardFull(second.boardId ?? '');
    expect(boardAfterSecond?.cards).toHaveLength(2);

    // Worker 1 completes: its card moves to done with a caller-context reason.
    runs[0] = {
      ...runs[0],
      agents: runs[0].agents.map((agent, index) => index === 0 ? { ...agent, status: 'completed' as const } : agent),
    };
    const third = projector.refresh();
    expect(third.movedCards).toBe(1);
    expect(third.createdCards).toBe(0);

    const board = dispatcher.getBoardFull(third.boardId ?? '');
    const bySubagent = new Map((board?.cards ?? []).map((card) => [card.subagent_id, card]));
    expect(bySubagent.get('agent-1')?.column_name).toBe('done');
    expect(bySubagent.get('agent-2')?.column_name).toBe('in_progress');

    const dispatchLog = dispatcher.getDispatchLog(third.boardId ?? '', 10);
    expect(dispatchLog).toContain('agent-1');
    expect(dispatchLog).toContain('swarm-scale:run-2');
  });

  it('maps failed workers onto the blocked column', () => {
    const run = makeRun('swarm-scale:run-3', ['failed']);
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([run]) });

    const summary = projector.refresh();
    const board = dispatcher.getBoardFull(summary.boardId ?? '');
    expect(board?.cards).toHaveLength(1);
    expect(board?.cards[0]?.column_name).toBe('blocked');
    expect(board?.cards[0]?.priority).toBe('high');
  });

  it('does not project terminal runs and creates the board only when needed', () => {
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([]) });
    const idle = projector.refresh();
    expect(idle.activeRuns).toBe(0);
    expect(idle.createdCards).toBe(0);
    expect(dispatcher.listBoards()).not.toContain(SWARM_MISSION_BOARD_NAME);

    const terminal = new SwarmBoardProjector({
      dispatcher,
      planeReader: makePort([makeRun('swarm-scale:done-1', ['completed'], 'completed')]),
    });
    const summary = terminal.refresh();
    expect(summary.createdCards).toBe(0);
    expect(summary.boardId).toBeNull();
  });

  it('reuses the same board across refreshes (no duplicate boards)', () => {
    const run = makeRun('swarm-scale:run-4', ['queued']);
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([run]) });

    projector.refresh();
    projector.refresh();
    const boards = dispatcher.getBoardsFull().filter((board) => board.name === SWARM_MISSION_BOARD_NAME);
    expect(boards).toHaveLength(1);
  });

  it('polls only while runs are active and stops itself when the plane goes idle', async () => {
    const runs: SwarmPlaneMissionRunView[] = [makeRun('swarm-scale:poll-1', ['running'])];
    const projector = new SwarmBoardProjector({
      dispatcher,
      planeReader: () => makePort(runs),
      pollIntervalMs: 15,
    });

    projector.startPolling();
    expect(projector.isPolling()).toBe(true);

    await sleep(70);
    expect(projector.isPolling()).toBe(true);
    const boardId = dispatcher.getBoardsFull().find((board) => board.name === SWARM_MISSION_BOARD_NAME)?.id;
    expect(boardId).toBeTruthy();
    expect(dispatcher.getBoardFull(boardId ?? '')?.cards).toHaveLength(1);

    // The plane goes idle: the poller must stop itself.
    runs.length = 0;
    await sleep(70);
    expect(projector.isPolling()).toBe(false);

    projector.stopPolling();
    expect(projector.isPolling()).toBe(false);
  });

  it('stops polling when the plane read port cannot be resolved', async () => {
    const projector = new SwarmBoardProjector({
      dispatcher,
      planeReader: () => null,
      pollIntervalMs: 15,
    });
    projector.startPolling();
    expect(projector.isPolling()).toBe(true);

    await sleep(70);
    expect(projector.isPolling()).toBe(false);
  });

  it('rejects non-positive polling intervals fail-fast', () => {
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([]) });
    expect(() => projector.startPolling(0)).toThrow(/positive interval/);
    expect(projector.isPolling()).toBe(false);
  });
});
