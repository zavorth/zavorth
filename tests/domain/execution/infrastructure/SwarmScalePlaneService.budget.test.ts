import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  SwarmMissionBudgetExceededError,
  SwarmScalePlaneService,
} from '../../../../src/domain/execution/infrastructure/SwarmScalePlaneService.js';

function createFixture(): { root: string; stateFile: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-swarm-budget-'));
  return { root, stateFile: path.join(root, 'state.json') };
}

describe('SwarmScalePlaneService — mission budget enforcement', () => {
  it('fails still-queued agents with the typed wall-clock budget error once the mission TTL elapses', async () => {
    let clockMs = Date.UTC(2026, 9, 27, 0, 0, 0);
    const now = () => new Date(clockMs);
    const service = new SwarmScalePlaneService({
      stateFilePath: null,
      now,
      worker: async ({ task, reserveStep }) => {
        const step = reserveStep('agent_execution', `${task.agentId} work`);
        expect(step).not.toBeNull();
        // The first worker pushes the injectable clock beyond the mission TTL.
        clockMs += 5000;
        return { output: `done ${task.agentId}` };
      },
    });

    const snapshot = await service.launch({
      objective: 'Wall-clock TTL enforcement.',
      desiredAgents: 2,
      maxAgents: 2,
      maxConcurrency: 1,
      maxWallClockMs: 1000,
      persistState: false,
    });

    // Honest failure: the mission fails, nothing is silently truncated.
    expect(snapshot.status).toBe('failed');
    expect(snapshot.metrics.queuedAgents).toBe(0);
    expect(snapshot.metrics.completedAgents).toBe(1);
    expect(snapshot.metrics.failedAgents).toBe(1);

    const first = snapshot.agents[0];
    const second = snapshot.agents[1];
    expect(first?.status).toBe('completed');
    expect(second?.status).toBe('failed');
    expect(second?.error).toContain('SwarmMissionBudgetExceededError');
    expect(second?.error).toContain('mission wall-clock budget of 1000ms exceeded');

    // The typed reason is recorded in the steps ledger.
    const budgetStep = snapshot.ledger.steps.find(
      (step) => step.status === 'failed' && step.summary.includes('SwarmMissionBudgetExceededError'),
    );
    expect(budgetStep).toBeTruthy();
    expect(budgetStep?.agentId).toBe(second?.agentId);
    expect(budgetStep?.metadata.budget).toBe('wall_clock');
  });

  it('fails in-flight workers when the wall-clock budget expires during their batch', async () => {
    const service = new SwarmScalePlaneService({
      stateFilePath: null,
      worker: async ({ task }) => {
        // Real-time slow worker: still running when the TTL fires.
        await new Promise((resolve) => setTimeout(resolve, 300));
        return { output: `late ${task.agentId}` };
      },
    });

    const snapshot = await service.launch({
      objective: 'In-flight TTL race.',
      desiredAgents: 1,
      maxAgents: 1,
      maxWallClockMs: 60,
      persistState: false,
    });

    expect(snapshot.status).toBe('failed');
    expect(snapshot.agents[0]?.status).toBe('failed');
    expect(snapshot.agents[0]?.error).toContain('SwarmMissionBudgetExceededError');
    expect(snapshot.ledger.steps.some((step) => step.status === 'failed' && step.summary.includes('SwarmMissionBudgetExceededError'))).toBe(true);
  });

  it('fails an agent whose output exceeds maxOutputBytes, with the typed budget reason in the ledger', async () => {
    const service = new SwarmScalePlaneService({
      stateFilePath: null,
      worker: async ({ task }) => ({ output: `x`.repeat(5000) + ` from ${task.agentId}` }),
    });

    const snapshot = await service.launch({
      objective: 'Per-agent output cap.',
      desiredAgents: 1,
      maxAgents: 1,
      maxOutputBytes: 1000,
      persistState: false,
    });

    expect(snapshot.status).toBe('failed');
    const agent = snapshot.agents[0];
    expect(agent?.status).toBe('failed');
    expect(agent?.error).toContain('SwarmMissionBudgetExceededError');
    expect(agent?.error).toContain('per-agent output cap of 1000 bytes');

    const budgetStep = snapshot.ledger.steps.find(
      (step) => step.status === 'failed' && step.metadata.budget === 'output_bytes',
    );
    expect(budgetStep).toBeTruthy();
    expect(budgetStep?.summary).toContain('SwarmMissionBudgetExceededError');
  });

  it('completes normally when the output stays within maxOutputBytes', async () => {
    const service = new SwarmScalePlaneService({
      stateFilePath: null,
      worker: async ({ task }) => ({ output: `compact result from ${task.agentId}` }),
    });

    const snapshot = await service.launch({
      objective: 'Output within the cap.',
      desiredAgents: 2,
      maxAgents: 2,
      maxOutputBytes: 10000,
      persistState: false,
    });

    expect(snapshot.status).toBe('completed');
    expect(snapshot.metrics.completedAgents).toBe(2);
    expect(snapshot.metrics.failedAgents).toBe(0);
  });

  it('preserves the legacy uncapped behavior when no budget is configured', async () => {
    const service = new SwarmScalePlaneService({
      stateFilePath: null,
      worker: async ({ task }) => ({ output: `${'y'.repeat(20000)} ${task.agentId}` }),
    });

    const snapshot = await service.launch({
      objective: 'No budget, legacy behavior.',
      desiredAgents: 2,
      maxAgents: 2,
      persistState: false,
    });

    expect(snapshot.status).toBe('completed');
    expect(snapshot.metrics.completedAgents).toBe(2);
  });

  it('rejects non-positive budget values at the launch boundary (Zod fail-fast)', async () => {
    const service = new SwarmScalePlaneService({ stateFilePath: null });

    await expect(service.launch({
      objective: 'Invalid budget.',
      desiredAgents: 1,
      maxWallClockMs: -5,
      persistState: false,
    })).rejects.toThrow();
  });

  it('exposes the typed budget error class with its budget kind', () => {
    const error = new SwarmMissionBudgetExceededError('output_bytes', 'cap hit');
    expect(error.name).toBe('SwarmMissionBudgetExceededError');
    expect(error.code).toBe('SWARM_MISSION_BUDGET_EXCEEDED');
    expect(error.budgetKind).toBe('output_bytes');
    expect(error instanceof Error).toBe(true);
  });
});

describe('SwarmScalePlaneService — run cancellation', () => {
  it('cancels a persisted paused run: non-terminal agents become cancelled and the run is terminal', async () => {
    const fixture = createFixture();
    try {
      const service = new SwarmScalePlaneService({ stateFilePath: fixture.stateFile });

      const paused = await service.launch({
        runId: 'swarm-scale:cancel-fixture',
        objective: 'Pause so cancellation can be exercised.',
        desiredAgents: 4,
        maxConcurrency: 2,
        maxSteps: 8,
        stopAfterSteps: 2,
        persistState: true,
      });
      expect(paused.status).toBe('paused');
      expect(paused.metrics.queuedAgents).toBe(2);

      const cancelled = service.cancelRun(paused.runId);
      expect(cancelled?.status).toBe('cancelled');
      expect(cancelled?.agents.every((agent) => agent.status === 'completed' || agent.status === 'cancelled')).toBe(true);
      expect(cancelled?.completedAt).not.toBeNull();

      // Terminal runs are returned unchanged (idempotent cancel).
      expect(service.cancelRun(paused.runId)?.status).toBe('cancelled');

      // Unknown runs are honest nulls.
      expect(service.cancelRun('swarm-scale:does-not-exist')).toBeNull();
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  it('an in-flight drain honors an external cancelRun at the next batch boundary', async () => {
    const fixture = createFixture();
    try {
      const stateFile = fixture.stateFile;
      let service: SwarmScalePlaneService | null = null;
      let cancelledOnce = false;
      service = new SwarmScalePlaneService({
        stateFilePath: stateFile,
        worker: async ({ task, reserveStep }) => {
          const step = reserveStep('agent_execution', `${task.agentId} work`);
          expect(step).not.toBeNull();
          if (!cancelledOnce) {
            cancelledOnce = true;
            // External cancellation lands mid-mission, between batches.
            service?.cancelRun('swarm-scale:cancel-mid-flight');
          }
          return { output: `done ${task.agentId}` };
        },
      });

      const snapshot = await service.launch({
        runId: 'swarm-scale:cancel-mid-flight',
        objective: 'Cancel me mid-flight.',
        desiredAgents: 2,
        maxAgents: 2,
        maxConcurrency: 1,
        persistState: true,
      });

      expect(snapshot.status).toBe('cancelled');
      expect(snapshot.agents.every((agent) => agent.status === 'completed' || agent.status === 'cancelled')).toBe(true);
      expect(snapshot.metrics.queuedAgents).toBe(0);
    } finally {
      fs.rmSync(fixture.root, { recursive: true, force: true });
    }
  });
});
