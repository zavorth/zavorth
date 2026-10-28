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
import type { SwarmPlaneEvent } from '../../../../src/domain/execution/infrastructure/SwarmPlaneEvents.js';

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

function launchedEvent(runId: string): SwarmPlaneEvent {
  return { kind: 'run_launched', runId, reason: 'Test objective.', timestamp: new Date().toISOString() };
}

function agentEvent(runId: string, agentId: string, from: 'queued' | 'running', to: 'running' | 'completed' | 'failed' | 'cancelled'): SwarmPlaneEvent {
  return { kind: 'agent_status_changed', runId, agentId, from, to, timestamp: new Date().toISOString() };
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
});

describe('SwarmBoardProjector — event-driven refresh (no polling)', () => {
  let tempDir: string;
  let dispatcher: KanbanSQLiteDispatcherService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-projector-events-'));
    dispatcher = new KanbanSQLiteDispatcherService({ dbPath: path.join(tempDir, 'kanban.sqlite') });
  });

  afterEach(() => {
    dispatcher.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('creates the cards when the run_launched event arrives — without any polling timer', () => {
    const runs = [makeRun('swarm-scale:event-1', ['queued', 'queued'])];
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort(runs) });
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');

    projector.onPlaneEvent(launchedEvent('swarm-scale:event-1'));

    // Push, not poll: no interval was ever armed.
    expect(setIntervalSpy).not.toHaveBeenCalled();
    const boardId = dispatcher.getBoardsFull().find((board) => board.name === SWARM_MISSION_BOARD_NAME)?.id;
    expect(boardId).toBeTruthy();
    expect(dispatcher.getBoardFull(boardId ?? '')?.cards).toHaveLength(2);
    setIntervalSpy.mockRestore();
  });

  it('moves a card to done when the agent_status_changed completed event arrives', () => {
    const runs: SwarmPlaneMissionRunView[] = [makeRun('swarm-scale:event-2', ['running', 'running'])];
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort(runs) });

    projector.onPlaneEvent(launchedEvent('swarm-scale:event-2'));
    // The plane advances: worker 1 settles while the mission stays active.
    runs[0] = {
      ...runs[0],
      agents: runs[0].agents.map((agent, index) => index === 0 ? { ...agent, status: 'completed' as const } : agent),
    };
    projector.onPlaneEvent(agentEvent('swarm-scale:event-2', 'agent-1', 'running', 'completed'));

    const boardId = dispatcher.getBoardsFull().find((board) => board.name === SWARM_MISSION_BOARD_NAME)?.id;
    const bySubagent = new Map(
      (dispatcher.getBoardFull(boardId ?? '')?.cards ?? []).map((card) => [card.subagent_id, card]),
    );
    expect(bySubagent.get('agent-1')?.column_name).toBe('done');
    expect(bySubagent.get('agent-2')?.column_name).toBe('in_progress');
  });

  it('is idempotent under an event storm: repeated events for one run never duplicate cards or boards', () => {
    const run = makeRun('swarm-scale:storm-1', ['queued', 'queued']);
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([run]) });

    // Storm: the same transitions re-delivered (at-least-once fan-out).
    for (let index = 0; index < 12; index += 1) {
      projector.onPlaneEvent(launchedEvent('swarm-scale:storm-1'));
    }
    projector.onPlaneEvent(agentEvent('swarm-scale:storm-1', 'agent-1', 'queued', 'running'));
    projector.onPlaneEvent(agentEvent('swarm-scale:storm-1', 'agent-1', 'queued', 'running'));
    projector.onPlaneEvent({ kind: 'run_status_changed', runId: 'swarm-scale:storm-1', from: 'planned', to: 'running', timestamp: new Date().toISOString() });

    const boards = dispatcher.getBoardsFull().filter((board) => board.name === SWARM_MISSION_BOARD_NAME);
    expect(boards).toHaveLength(1);
    expect(dispatcher.getBoardFull(boards[0]?.id ?? '')?.cards).toHaveLength(2);
  });

  it('ignores payloads that fail the lifecycle event contract (Zod boundary)', () => {
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([makeRun('swarm-scale:bad-1', ['queued'])]) });

    const invalid = {
      kind: 'run_launched',
      runId: 'swarm-scale:bad-1',
      timestamp: 'yesterday-ish',
    } as unknown as SwarmPlaneEvent;
    projector.onPlaneEvent(invalid);

    // The invalid event never triggered a projection.
    expect(dispatcher.getBoardsFull().some((board) => board.name === SWARM_MISSION_BOARD_NAME)).toBe(false);
  });

  it('ignores events after dispose (unsubscribe semantics) and dispose is idempotent', () => {
    const runs = [makeRun('swarm-scale:event-dispose', ['queued'])];
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort(runs) });

    projector.dispose();
    projector.onPlaneEvent(launchedEvent('swarm-scale:event-dispose'));

    expect(dispatcher.getBoardsFull().some((board) => board.name === SWARM_MISSION_BOARD_NAME)).toBe(false);
    expect(() => projector.dispose()).not.toThrow();
  });

  it('never propagates a refresh failure back into the emitter', () => {
    const projector = new SwarmBoardProjector({
      dispatcher,
      planeReader: () => {
        throw new Error('plane read exploded');
      },
    });

    expect(() => projector.onPlaneEvent(launchedEvent('swarm-scale:event-exploded'))).not.toThrow();
  });

  it('keeps startPolling/stopPolling as inert compatibility shims — no timers are ever armed', () => {
    const projector = new SwarmBoardProjector({ dispatcher, planeReader: makePort([]) });
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = jest.spyOn(globalThis, 'clearInterval');

    // The legacy re-arm call sites (zavorth_delegate) keep working; the shims
    // neither throw nor resurrect a polling loop.
    expect(() => {
      projector.startPolling();
      projector.startPolling(0);
      projector.stopPolling();
    }).not.toThrow();
    expect(setIntervalSpy).not.toHaveBeenCalled();
    expect(clearIntervalSpy).not.toHaveBeenCalled();

    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });
});
