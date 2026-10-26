import { describe, expect, test } from '@jest/globals';
import { SwarmScalePlanePortAdapter } from '../../../src/infrastructure/companion/adapters/SwarmScalePlanePortAdapter.js';
import { SwarmScalePlaneService } from '../../../src/domain/execution/infrastructure/SwarmScalePlaneService.js';
import type { ICompanionSwarmPlanePort } from '../../../src/domain/channels/companion/contracts/ConversationCoordinatorContracts.js';
import os from 'node:os';
import path from 'node:path';

/**
 * Acceptance test for F4: "implemente X" → 3 threads run on the REAL swarm
 * scale plane → the result is assembled by the reducer with shared run
 * memory. Deterministic worker mode (no LLM) keeps the test hermetic while
 * exercising the genuine plane code path.
 */
describe('SwarmScalePlanePortAdapter — real plane, deterministic mode', () => {
  test('objective becomes threads and the reducer assembles the result', async () => {
    const plane = new SwarmScalePlaneService({
      stateFilePath: path.join(os.tmpdir(), `zavorth-companion-swarm-test-${process.pid}-${Date.now()}.json`),
    });
    const adapter: ICompanionSwarmPlanePort = new SwarmScalePlanePortAdapter(plane);

    const snapshot = await adapter.launch({
      objective: 'Implemente o módulo de conversas do Companion com testes.',
      desiredAgents: 3,
      maxAgents: 8,
      maxSteps: 40,
      maxConcurrency: 3,
      persistState: false,
    });

    expect(snapshot.runId).toBeTruthy();
    expect(snapshot.objective).toContain('Companion');
    expect(snapshot.status).toBe('completed');
    expect(snapshot.agents.length).toBeGreaterThanOrEqual(3);
    for (const agent of snapshot.agents) {
      expect(agent.status).toBe('completed');
      expect(['planner', 'researcher', 'builder', 'critic', 'verifier', 'operator', 'synthesizer']).toContain(agent.lane);
      expect(agent.summary).toBeTruthy();
    }
    expect(snapshot.reducer.completedAgents).toBe(snapshot.agents.length);
    expect(snapshot.reducer.synthesis.trim().length).toBeGreaterThan(0);
    expect(snapshot.steps.used).toBeGreaterThan(0);
  });

  test('the real plane instance satisfies the structural port at the type boundary', () => {
    const plane = new SwarmScalePlaneService({ stateFilePath: null });
    const adapter = new SwarmScalePlanePortAdapter(plane);
    expect(typeof adapter.launch).toBe('function');
  });
});
