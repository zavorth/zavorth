import { describe, expect, test } from '@jest/globals';
import { CompanionBoardService } from '../../../src/domain/channels/companion/application/services/CompanionBoardService.js';
import {
  CompanionBoardError,
  type CompanionBoardRunView,
  type ICompanionBoardReader,
} from '../../../src/domain/channels/companion/contracts/CompanionBoardContracts.js';

function makeRun(overrides: Partial<CompanionBoardRunView> = {}): CompanionBoardRunView {
  return {
    runId: 'run-1',
    objective: 'implemente X',
    status: 'completed',
    updatedAt: '2026-10-24T10:00:00.000Z',
    completedAt: '2026-10-24T10:05:00.000Z',
    completedAgents: 3,
    failedAgents: 0,
    conflictCount: 0,
    stepsUsed: 6,
    stepsMax: 120,
    synthesis: 'X implemented.',
    confidence: 0.9,
    agents: [
      { agentId: 'a1', lane: 'researcher', title: 'Investigate', status: 'completed', summary: 'ok', error: null },
      { agentId: 'a2', lane: 'builder', title: 'Build', status: 'completed', summary: 'ok', error: null },
      { agentId: 'a3', lane: 'critic', title: 'Critique', status: 'completed', summary: 'ok', error: null },
    ],
    ...overrides,
  };
}

function makeReader(runs: CompanionBoardRunView[]): ICompanionBoardReader & {
  taskStatuses: Map<string, string>;
} {
  const taskStatuses = new Map<string, string>();
  return {
    listRuns: () => runs,
    getRun: (runId) => runs.find((run) => run.runId === runId) ?? null,
    getTask: (runId, agentId) => {
      const run = runs.find((candidate) => candidate.runId === runId);
      if (!run) return null;
      const agent = run.agents.find((candidate) => candidate.agentId === agentId);
      if (!agent) return null;
      const status = taskStatuses.get(agentId) ?? agent.status;
      return {
        runId,
        agentId,
        lane: agent.lane,
        title: agent.title,
        instruction: `instruction for ${agentId}`,
        status,
        summary: agent.summary,
        output: status === 'failed' ? null : `output of ${agentId}`,
        error: status === 'failed' ? 'provider timeout' : null,
        conflictKey: null,
        claimedAt: '2026-10-24T10:01:00.000Z',
        completedAt: status === 'completed' || status === 'failed' ? '2026-10-24T10:04:00.000Z' : null,
      };
    },
    taskStatuses,
  };
}

describe('CompanionBoardService (F5)', () => {
  test('board: live runs come first, then most recently updated', () => {
    const service = new CompanionBoardService({
      reader: makeReader([
        makeRun({ runId: 'old-completed', updatedAt: '2026-10-24T08:00:00.000Z' }),
        makeRun({ runId: 'live', status: 'running', updatedAt: '2026-10-24T09:00:00.000Z' }),
        makeRun({ runId: 'newer-completed', updatedAt: '2026-10-24T11:00:00.000Z' }),
      ]),
    });

    const board = service.buildBoard();

    expect(board.runs.map((run) => run.runId)).toEqual([
      'live',
      'newer-completed',
      'old-completed',
    ]);
  });

  test('board: limit slices the board and empty board is valid', () => {
    const service = new CompanionBoardService({
      reader: makeReader([
        makeRun({ runId: 'r1', updatedAt: '2026-10-24T01:00:00.000Z' }),
        makeRun({ runId: 'r2', updatedAt: '2026-10-24T02:00:00.000Z' }),
        makeRun({ runId: 'r3', updatedAt: '2026-10-24T03:00:00.000Z' }),
      ]),
    });

    expect(service.buildBoard({ limit: 2 }).runs.map((run) => run.runId)).toEqual(['r3', 'r2']);
    expect(service.buildBoard().generatedAt).toBeTruthy();

    const empty = new CompanionBoardService({ reader: makeReader([]) });
    expect(empty.buildBoard().runs).toEqual([]);
  });

  test('review: completed task opens with instruction and output', () => {
    const service = new CompanionBoardService({ reader: makeReader([makeRun()]) });

    const review = service.buildTaskReview('run-1', 'a2');

    expect(review.agentId).toBe('a2');
    expect(review.lane).toBe('builder');
    expect(review.instruction).toBe('instruction for a2');
    expect(review.output).toBe('output of a2');
    expect(review.status).toBe('completed');
  });

  test('review: failed task opens with the error preserved', () => {
    const reader = makeReader([makeRun()]);
    reader.taskStatuses.set('a1', 'failed');
    const service = new CompanionBoardService({ reader });

    const review = service.buildTaskReview('run-1', 'a1');

    expect(review.status).toBe('failed');
    expect(review.error).toBe('provider timeout');
    expect(review.output).toBeNull();
  });

  test('review: unknown run is RUN_NOT_FOUND, unknown task is TASK_NOT_FOUND', () => {
    const service = new CompanionBoardService({ reader: makeReader([makeRun()]) });

    expect(() => service.buildTaskReview('nope', 'a1')).toThrow(CompanionBoardError);
    try {
      service.buildTaskReview('nope', 'a1');
    } catch (err) {
      expect((err as CompanionBoardError).code).toBe('RUN_NOT_FOUND');
    }

    try {
      service.buildTaskReview('run-1', 'ghost');
    } catch (err) {
      expect((err as CompanionBoardError).code).toBe('TASK_NOT_FOUND');
    }
  });

  test('review: in-flight task is rejected as TASK_NOT_COMPLETED', () => {
    const reader = makeReader([makeRun({ status: 'running' })]);
    reader.taskStatuses.set('a2', 'running');
    const service = new CompanionBoardService({ reader });

    expect(() => service.buildTaskReview('run-1', 'a2')).toThrow(CompanionBoardError);
    try {
      service.buildTaskReview('run-1', 'a2');
    } catch (err) {
      expect((err as CompanionBoardError).code).toBe('TASK_NOT_COMPLETED');
    }
  });
});
