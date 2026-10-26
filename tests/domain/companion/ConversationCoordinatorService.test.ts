import { describe, expect, test } from '@jest/globals';
import { ConversationCoordinatorService } from '../../../src/domain/channels/companion/application/services/ConversationCoordinatorService.js';
import {
  COMPANION_CONVERSATION_EVENT,
  COMPANION_CONVERSATION_FAILED_EVENT,
  ConversationCoordinatorError,
  type CompanionSwarmAgentView,
  type CompanionSwarmSnapshot,
  type ICompanionSwarmPlanePort,
} from '../../../src/domain/channels/companion/contracts/ConversationCoordinatorContracts.js';

function makeAgent(overrides: Partial<CompanionSwarmAgentView> = {}): CompanionSwarmAgentView {
  return {
    agentId: 'agent-1',
    lane: 'researcher',
    title: 'Investigate X',
    status: 'completed',
    summary: 'done',
    error: null,
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<CompanionSwarmSnapshot> = {}): CompanionSwarmSnapshot {
  return {
    runId: 'run-1',
    objective: 'implemente o módulo X',
    status: 'completed',
    completedAt: '2026-10-23T10:00:00.000Z',
    agents: [makeAgent(), makeAgent({ agentId: 'agent-2', lane: 'builder' }), makeAgent({ agentId: 'agent-3', lane: 'critic' })],
    reducer: { completedAgents: 3, failedAgents: 0, conflictCount: 0, synthesis: 'Result: X implemented across 3 threads.', confidence: 0.9 },
    steps: { used: 6, max: 120 },
    ...overrides,
  };
}

function makePlane(snapshots: CompanionSwarmSnapshot[] = [makeSnapshot()]): ICompanionSwarmPlanePort & {
  calls: Array<Record<string, unknown>>;
} {
  const port = {
    calls: [] as Array<Record<string, unknown>>,
    launch: async (input: Record<string, unknown>) => {
      port.calls.push(input);
      return snapshots[Math.min(port.calls.length - 1, snapshots.length - 1)];
    },
  };
  return port as unknown as ICompanionSwarmPlanePort & { calls: Array<Record<string, unknown>> };
}

function makeEventBus(events: Array<{ type: string; payload?: Record<string, unknown> }> = []): {
  emit: (type: string, payload?: Record<string, unknown>) => Promise<void>;
} {
  return {
    emit: async (type, payload) => {
      events.push({ type, payload });
    },
  };
}

describe('ConversationCoordinatorService (F4)', () => {
  test('happy path: 3 threads run, reducer assembles the result, success event is published', async () => {
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const service = new ConversationCoordinatorService({
      swarmPlane: makePlane(),
      eventBus: makeEventBus(events),
    });

    const result = await service.runObjective({ objective: 'implemente o módulo X' });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('completed');
    expect(result.agentsCount).toBe(3);
    expect(result.completedAgents).toBe(3);
    expect(result.synthesis).toContain('3 threads');
    expect(result.confidence).toBeGreaterThan(0);
    expect(events.some((e) => e.type === COMPANION_CONVERSATION_EVENT)).toBe(true);
    expect(service.getLastResult()?.conversationId).toBe(result.conversationId);
  });

  test('run that failed: ok=false with warnings, failure event is published (never a silent success)', async () => {
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    const service = new ConversationCoordinatorService({
      swarmPlane: makePlane([makeSnapshot({
        status: 'failed',
        reducer: { completedAgents: 1, failedAgents: 2, conflictCount: 0, synthesis: '', confidence: 0 },
        agents: [
          makeAgent(),
          makeAgent({ agentId: 'a2', status: 'failed', error: 'provider timeout' }),
          makeAgent({ agentId: 'a3', status: 'failed', error: 'provider timeout' }),
        ],
      })]),
      eventBus: makeEventBus(events),
    });

    const result = await service.runObjective({ objective: 'implemente o módulo X' });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('failed');
    expect(result.failedAgents).toBe(2);
    expect(result.warnings.some((w) => w.startsWith('failed_agents'))).toBe(true);
    expect(result.warnings.some((w) => w.startsWith('run_status'))).toBe(true);
    expect(events.some((e) => e.type === COMPANION_CONVERSATION_FAILED_EVENT)).toBe(true);
    expect(events.some((e) => e.type === COMPANION_CONVERSATION_EVENT)).toBe(false);
  });

  test('completed run with failed agents: ok=true, but the failure is surfaced as a warning', async () => {
    const service = new ConversationCoordinatorService({
      swarmPlane: makePlane([makeSnapshot({
        agents: [
          makeAgent(),
          makeAgent({ agentId: 'a2', status: 'failed', error: 'tool rejected' }),
          makeAgent({ agentId: 'a3' }),
        ],
        reducer: { completedAgents: 2, failedAgents: 1, conflictCount: 0, synthesis: 'Partial result.', confidence: 0.6 },
      })]),
    });

    const result = await service.runObjective({ objective: 'implemente o módulo X' });

    expect(result.ok).toBe(true);
    expect(result.failedAgents).toBe(1);
    expect(result.warnings.some((w) => w.startsWith('failed_agents'))).toBe(true);
  });

  test('completed run with empty synthesis: ok=false with an explicit warning', async () => {
    const service = new ConversationCoordinatorService({
      swarmPlane: makePlane([makeSnapshot({
        reducer: { completedAgents: 3, failedAgents: 0, conflictCount: 0, synthesis: '   ', confidence: 0 },
      })]),
    });

    const result = await service.runObjective({ objective: 'implemente o módulo X' });

    expect(result.ok).toBe(false);
    expect(result.warnings.some((w) => w.startsWith('empty_synthesis'))).toBe(true);
  });

  test('invalid objective: typed error, plane never touched', async () => {
    const plane = makePlane();
    const service = new ConversationCoordinatorService({ swarmPlane: plane });

    await expect(service.runObjective({ objective: '  x  ' })).rejects.toMatchObject({
      name: 'ConversationCoordinatorError',
      code: 'INVALID_OBJECTIVE',
    });
    expect(plane.calls).toHaveLength(0);
  });

  test('overlapping conversations are rejected while one is in flight', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const plane: ICompanionSwarmPlanePort = {
      launch: async () => {
        await gate;
        return makeSnapshot();
      },
    };
    const service = new ConversationCoordinatorService({ swarmPlane: plane });

    const first = service.runObjective({ objective: 'implemente o módulo X' });
    await expect(service.runObjective({ objective: 'segunda conversa' })).rejects.toMatchObject({
      code: 'SWARM_PLANE_UNAVAILABLE',
    });
    expect(service.isInFlight()).toBe(true);

    release();
    const firstResult = await first;
    expect(firstResult.ok).toBe(true);
    expect(service.isInFlight()).toBe(false);
  });

  test('plane crash: typed LAUNCH_FAILED with the cause preserved', async () => {
    const cause = new Error('swarm state directory unwritable');
    const plane: ICompanionSwarmPlanePort = {
      launch: async () => {
        throw cause;
      },
    };
    const service = new ConversationCoordinatorService({ swarmPlane: plane });

    await expect(service.runObjective({ objective: 'implemente o módulo X' })).rejects.toMatchObject({
      name: 'ConversationCoordinatorError',
      code: 'LAUNCH_FAILED',
      cause,
    });
  });

  test('eventBus failure never breaks the conversation result', async () => {
    const service = new ConversationCoordinatorService({
      swarmPlane: makePlane(),
      eventBus: {
        emit: () => {
          throw new Error('bus down');
        },
      },
    });

    const result = await service.runObjective({ objective: 'implemente o módulo X' });

    expect(result.ok).toBe(true);
  });

  test('defaults flow to the plane launch input', async () => {
    const plane = makePlane();
    const service = new ConversationCoordinatorService({
      swarmPlane: plane,
      defaults: { desiredAgents: 5, maxAgents: 9, maxSteps: 42, maxConcurrency: 2 },
    });

    await service.runObjective({ objective: 'implemente o módulo X' });

    expect(plane.calls[0]).toMatchObject({
      objective: 'implemente o módulo X',
      desiredAgents: 5,
      maxAgents: 9,
      maxSteps: 42,
      maxConcurrency: 2,
      persistState: true,
    });
  });
});
