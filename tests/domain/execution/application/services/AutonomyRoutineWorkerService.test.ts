import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { AutonomyRoutineWorkerService } from '../../../../../src/domain/execution/application/services/AutonomyRoutineWorkerService.js';
import { type GoalLoopAgentRunner } from '../../../../../src/domain/execution/application/contracts/GoalLoopWorkerContract.js';
import { TaskPlaneService } from '../../../../../src/domain/execution/application/services/TaskPlaneService.js';
import { ZavorthOperationalStateDbService } from '../../../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js';
import type { UniversalAgentRequest, UniversalAgentRunResult } from '../../../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('AutonomyRoutineWorkerService', () => {
  let root: string;
  let stateDb: ZavorthOperationalStateDbService;
  let taskPlane: TaskPlaneService;
  const now = () => new Date('2026-06-01T12:00:00.000Z');

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-autonomy-routine-worker-'));
    fs.mkdirSync(path.join(root, 'runtime'), { recursive: true });
    stateDb = new ZavorthOperationalStateDbService({
      dbPath: path.join(root, 'runtime', 'state.sqlite'),
      now,
    });
    taskPlane = new TaskPlaneService({
      storePath: path.join(root, 'runtime', 'task-plane.json'),
      stateDb,
      now,
    });
  });

  afterEach(() => {
    stateDb.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  function makeWorker(agentRunner: GoalLoopAgentRunner): AutonomyRoutineWorkerService {
    return new AutonomyRoutineWorkerService({ taskPlane, agentRunner, stateDb, now });
  }

  function createRoutineTask(overrides: {
    source?: string;
    payload?: Record<string, unknown>;
  } = {}): ReturnType<TaskPlaneService['createTask']> {
    return taskPlane.createTask({
      title: 'Scheduled routine run',
      source: overrides.source ?? 'autonomy-schedule:routine-1',
      payload: {
        kind: 'autonomy-routine-run',
        routineId: 'routine-1',
        routineName: 'Health check',
        riskLevel: 'low',
        taskDescription: 'check system health',
        channel: 'cli',
        trigger: 'due',
        ...overrides.payload,
      },
    });
  }

  function runResult(request: UniversalAgentRequest, reply: string): UniversalAgentRunResult {
    return {
      ok: true,
      run: {
        id: `run-${request.requestId}`,
        traceId: request.traceId || `trace-${request.requestId}`,
        requestId: request.requestId || 'request',
        sessionId: request.sessionId || 'session',
        userId: request.userId,
        channel: request.channel,
        title: 'Autonomy routine run',
        input: request.text,
        workspace: request.workspace || null,
        status: 'completed',
        createdAt: '2026-06-01T12:00:00.000Z',
        updatedAt: '2026-06-01T12:00:01.000Z',
        summary: reply,
        events: [],
        toolExposure: { mode: 'safe', summary: 'safe', tools: [] },
        replyPorts: [],
        modelProfile: {
          providerLabel: 'fake',
          modelLabel: 'fake',
          routingPolicy: 'direct',
        },
        approvals: [],
        artifacts: [],
        memorySignals: [],
        metadata: {},
      },
      replies: [{
        id: `reply-${request.requestId}`,
        runId: `run-${request.requestId}`,
        port: request.replyPort || {
          id: 'memory',
          label: 'memory',
          kind: 'cli',
          status: 'available',
        },
        text: reply,
        createdAt: '2026-06-01T12:00:01.000Z',
      }],
    };
  }

  it('claims a low-risk routine task, runs the agent and marks it done', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'system health is nominal')),
    };
    const worker = makeWorker(agentRunner);
    const task = createRoutineTask();

    const result = await worker.runNext({ workerId: 'routine-worker' });

    expect(agentRunner.run).toHaveBeenCalledTimes(1);
    const request = (agentRunner.run as jest.Mock).mock.calls[0][0] as UniversalAgentRequest;
    expect(request).toEqual(expect.objectContaining({
      requestId: `autonomy-routine:${task.id}:2`,
      sessionId: 'autonomy-routine:routine-1',
      channel: 'cli',
      text: 'check system health',
      metadata: expect.objectContaining({
        autonomyRoutine: expect.objectContaining({
          routineId: 'routine-1',
          routineName: 'Health check',
          riskLevel: 'low',
        }),
      }),
    }));
    expect(result.contractVersion).toBe('autonomy-routine-worker-run/1');
    expect(result.task?.status).toBe('done');
    expect(result.agentRun?.status).toBe('completed');
    expect(result.receipt?.status).toBe('completed');
    expect(result.safety.riskGateApplied).toBe(false);
    const events = stateDb.listEvents({ stream: 'autonomy-routine' }).map((event) => event.type);
    expect(events).toEqual(expect.arrayContaining([
      'autonomy.routine.worker.started',
      'autonomy.routine.worker.completed',
    ]));
  });

  it('parks high-risk routines at waiting_approval without any agent run', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'should never run')),
    };
    const worker = makeWorker(agentRunner);
    createRoutineTask({ payload: { riskLevel: 'high' } });

    const result = await worker.runNext({ workerId: 'routine-worker' });

    expect(agentRunner.run).not.toHaveBeenCalled();
    expect(result.task?.status).toBe('waiting_approval');
    expect(result.agentRun).toBeNull();
    expect(result.receipt?.status).toBe('waiting_approval');
    expect(result.safety.riskGateApplied).toBe(true);
    expect(result.safety.gatedRiskLevel).toBe('high');
    const history = result.task?.history.map((entry) => entry.detail) || [];
    expect(history).toEqual(expect.arrayContaining(['autonomy-risk-gate:high']));
  });

  it('counts gated routines in the drain snapshot', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'ok')),
    };
    const worker = makeWorker(agentRunner);
    createRoutineTask({ payload: { riskLevel: 'critical' } });

    const drain = await worker.drain({ workerId: 'routine-worker', maxItems: 5 });

    expect(drain.contractVersion).toBe('autonomy-routine-worker-drain/1');
    expect(drain.runs).toHaveLength(1);
    expect(drain.gated).toBe(1);
    expect(drain.processed).toBe(1);
    expect(agentRunner.run).not.toHaveBeenCalled();
  });

  it('previews the candidate on dryRun without claiming it', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'ok')),
    };
    const worker = makeWorker(agentRunner);
    const task = createRoutineTask();

    const result = await worker.runNext({ workerId: 'routine-worker', dryRun: true });

    expect(result.task?.id).toBe(task.id);
    expect(result.task?.status).toBe('queued');
    expect(result.receipt).toBeNull();
    expect(agentRunner.run).not.toHaveBeenCalled();
  });

  it('returns a blocked receipt when no routine task is queued', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'ok')),
    };
    const worker = makeWorker(agentRunner);

    const result = await worker.runNext({ workerId: 'routine-worker' });

    expect(result.task).toBeNull();
    expect(result.receipt?.status).toBe('blocked');
    expect(agentRunner.run).not.toHaveBeenCalled();
  });

  it('ignores tasks outside the autonomy-routine contract', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'ok')),
    };
    const worker = makeWorker(agentRunner);
    taskPlane.createTask({ title: 'Goal task', source: 'goal-loop', payload: { kind: 'goal-continuation' } });
    taskPlane.createTask({
      title: 'Wrong payload',
      source: 'autonomy-schedule:routine-2',
      payload: { kind: 'something-else' },
    });

    const result = await worker.runNext({ workerId: 'routine-worker' });

    expect(result.task).toBeNull();
    expect(result.receipt?.status).toBe('blocked');
    expect(agentRunner.run).not.toHaveBeenCalled();
  });

  it('marks the task failed when the agent run throws', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async () => {
        throw new Error('gateway exploded');
      }),
    };
    const worker = makeWorker(agentRunner);
    createRoutineTask();

    const result = await worker.runNext({ workerId: 'routine-worker' });

    expect(result.task?.status).toBe('failed');
    expect(result.receipt?.status).toBe('failed');
    expect(result.agentRun).toBeNull();
    const events = stateDb.listEvents({ stream: 'autonomy-routine' }).map((event) => event.type);
    expect(events).toContain('autonomy.routine.worker.failed');
  });

  it('skips tasks claimed by another worker with a live lease', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'ok')),
    };
    const worker = makeWorker(agentRunner);
    const task = createRoutineTask();
    taskPlane.claimTask(task.id, 'other-worker', 60_000);

    const result = await worker.runNext({ workerId: 'routine-worker' });

    expect(result.task).toBeNull();
    expect(agentRunner.run).not.toHaveBeenCalled();
  });

  it('drains every queued routine task up to maxItems and leaves others untouched', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'ok')),
    };
    const worker = makeWorker(agentRunner);
    createRoutineTask({ source: 'autonomy-schedule:routine-a' });
    createRoutineTask({ source: 'autonomy-schedule:routine-b' });
    const distractor = taskPlane.createTask({ title: 'Goal task', source: 'goal-loop', payload: { kind: 'goal-continuation' } });

    const drain = await worker.drain({ workerId: 'routine-worker', maxItems: 10 });

    expect(drain.runs).toHaveLength(2);
    expect(drain.processed).toBe(2);
    expect(drain.gated).toBe(0);
    expect(agentRunner.run).toHaveBeenCalledTimes(2);
    const untouched = taskPlane.listTasks().find((entry) => entry.id === distractor.id);
    expect(untouched?.status).toBe('queued');
  });
});
