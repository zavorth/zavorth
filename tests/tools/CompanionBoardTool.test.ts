import { describe, expect, test } from '@jest/globals';
import { CompanionBoardTool } from '../../src/domain/ecosystem/tools/CompanionBoardTool.js';
import { CompanionBoardService } from '../../src/domain/channels/companion/application/services/CompanionBoardService.js';
import { ServiceRegistry } from '../../src/bootstrap/ServiceRegistry.js';
import { CompanionServiceTokens } from '../../src/bootstrap/companionComposition.js';
import type { CompanionBoardRunView, ICompanionBoardReader } from '../../src/domain/channels/companion/contracts/CompanionBoardContracts.js';

function makeRun(overrides: Partial<CompanionBoardRunView> = {}): CompanionBoardRunView {
  return {
    runId: 'run-1',
    objective: 'implemente X',
    status: 'completed',
    updatedAt: '2026-10-24T10:00:00.000Z',
    completedAt: '2026-10-24T10:05:00.000Z',
    completedAgents: 1,
    failedAgents: 0,
    conflictCount: 0,
    stepsUsed: 2,
    stepsMax: 40,
    synthesis: 'done',
    confidence: 0.9,
    agents: [
      { agentId: 'a1', lane: 'builder', title: 'Build', status: 'completed', summary: 'built it', error: null },
    ],
    ...overrides,
  };
}

function makeReader(runs: CompanionBoardRunView[]): ICompanionBoardReader {
  return {
    listRuns: () => runs,
    getRun: (runId) => runs.find((run) => run.runId === runId) ?? null,
    getTask: (runId, agentId) => {
      const run = runs.find((candidate) => candidate.runId === runId);
      const agent = run?.agents.find((candidate) => candidate.agentId === agentId);
      if (!run || !agent) return null;
      return {
        runId,
        agentId,
        lane: agent.lane,
        title: agent.title,
        instruction: 'do the thing',
        status: agent.status,
        summary: agent.summary,
        output: 'the thing was done',
        error: agent.error,
        conflictKey: null,
        claimedAt: null,
        completedAt: '2026-10-24T10:04:00.000Z',
      };
    },
  };
}

function parse(raw: string): Record<string, unknown> {
  return JSON.parse(raw) as Record<string, unknown>;
}

describe('CompanionBoardTool', () => {
  test('board action returns runs, statuses and a human text summary', async () => {
    const tool = new CompanionBoardTool(new CompanionBoardService({ reader: makeReader([makeRun()]) }));

    const result = parse(await tool.execute({}));

    expect(result.status).toBe('success');
    expect(result.action).toBe('board');
    const runs = result.runs as Array<Record<string, unknown>>;
    expect(runs).toHaveLength(1);
    expect(runs[0].runId).toBe('run-1');
    expect(String(result.text)).toContain('implemente X');
  });

  test('review_task opens a finished task with output and text rendering', async () => {
    const tool = new CompanionBoardTool(new CompanionBoardService({ reader: makeReader([makeRun()]) }));

    const result = parse(await tool.execute({ action: 'review_task', run_id: 'run-1', task_id: 'a1' }));

    expect(result.status).toBe('success');
    const review = result.review as Record<string, unknown>;
    expect(review.agentId).toBe('a1');
    expect(review.output).toBe('the thing was done');
    expect(String(result.text)).toContain('built it');
  });

  test('review_task without ids is a schema error with a recovery hint', async () => {
    const tool = new CompanionBoardTool(new CompanionBoardService({ reader: makeReader([makeRun()]) }));

    const result = parse(await tool.execute({ action: 'review_task' }));

    expect(result.status).toBe('error');
    expect(result.code).toBe('SCHEMA_VALIDATION_ERROR');
    expect(String(result.recoveryHint)).toContain('run_id');
  });

  test('typed domain errors surface with their code (RUN_NOT_FOUND)', async () => {
    const tool = new CompanionBoardTool(new CompanionBoardService({ reader: makeReader([makeRun()]) }));

    const result = parse(await tool.execute({ action: 'review_task', run_id: 'nope', task_id: 'a1' }));

    expect(result.status).toBe('error');
    expect(result.code).toBe('RUN_NOT_FOUND');
  });

  test('board unavailable without a composed service: BOARD_UNAVAILABLE, never a crash', async () => {
    const tool = new CompanionBoardTool(null);

    const result = parse(await tool.execute({}));

    expect(result.status).toBe('error');
    expect(result.code).toBe('BOARD_UNAVAILABLE');
    expect(String(result.recoveryHint)).toContain('registerCompanionServices');
  });

  test('registry fallback resolves the composed board service', async () => {
    ServiceRegistry.registerOnce(CompanionServiceTokens.CompanionBoardService, () => {
      return new CompanionBoardService({ reader: makeReader([makeRun()]) });
    });

    const tool = new CompanionBoardTool();
    const result = parse(await tool.execute({}));

    expect(result.status).toBe('success');
    expect((result.runs as Array<Record<string, unknown>>).length).toBe(1);
  });
});
