import { describe, expect, test } from '@jest/globals';
import { SwarmBoardReaderAdapter } from '../../../src/infrastructure/companion/adapters/SwarmBoardReaderAdapter.js';
import { SwarmScalePlaneService } from '../../../src/domain/execution/infrastructure/SwarmScalePlaneService.js';
import { CompanionBoardService } from '../../../src/domain/channels/companion/application/services/CompanionBoardService.js';
import os from 'node:os';
import path from 'node:path';

/**
 * F5 acceptance against the REAL swarm scale plane (deterministic workers,
 * no LLM): an objective becomes threads; the board shows them live; a
 * completed task opens for review.
 */
describe('SwarmBoardReaderAdapter — real plane, deterministic mode', () => {
  async function launchRun(): Promise<{ plane: SwarmScalePlaneService; runId: string }> {
    const plane = new SwarmScalePlaneService({
      stateFilePath: path.join(os.tmpdir(), `zavorth-companion-board-${process.pid}-${Date.now()}.json`),
    });
    const snapshot = await plane.launch({
      objective: 'Implemente o board do Companion com testes.',
      desiredAgents: 3,
      maxAgents: 8,
      maxSteps: 40,
      maxConcurrency: 3,
      persistState: true,
    });
    return { plane, runId: snapshot.runId };
  }

  test('board lists the completed run with threads, synthesis and steps', async () => {
    const { plane, runId } = await launchRun();
    const reader = new SwarmBoardReaderAdapter(plane);

    const runs = reader.listRuns();
    expect(runs).toHaveLength(1);
    const run = runs[0];
    expect(run.runId).toBe(runId);
    expect(run.status).toBe('completed');
    expect(run.agents.length).toBeGreaterThanOrEqual(3);
    expect(run.completedAgents).toBe(run.agents.length);
    expect(run.synthesis!.trim().length).toBeGreaterThan(0);
    expect(run.stepsUsed).toBeGreaterThan(0);
    expect(run.stepsMax).toBe(40);
    expect(reader.getRun(runId)!.runId).toBe(runId);
    expect(reader.getRun('nope')).toBeNull();
  });

  test('a completed task opens for review with instruction and output', async () => {
    const { plane, runId } = await launchRun();
    const board = new CompanionBoardService({ reader: new SwarmBoardReaderAdapter(plane) });

    const runs = board.buildBoard().runs;
    const firstAgent = runs[0].agents[0];
    const review = board.buildTaskReview(runId, firstAgent.agentId);

    expect(review.runId).toBe(runId);
    expect(review.status).toBe('completed');
    expect(review.instruction.trim().length).toBeGreaterThan(0);
    expect(review.output!.trim().length).toBeGreaterThan(0);
  });

  test('unknown task id resolves to null at the port and TASK_NOT_FOUND at the service', async () => {
    const { plane, runId } = await launchRun();
    const reader = new SwarmBoardReaderAdapter(plane);

    expect(reader.getTask(runId, 'ghost')).toBeNull();

    const board = new CompanionBoardService({ reader });
    expect(() => board.buildTaskReview(runId, 'ghost')).toThrow(/was not found in run/);
  });
});
