import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GoalLoopService } from '../../../../../src/domain/execution/application/services/GoalLoopService.js';
import { GoalLoopWorkerService } from '../../../../../src/domain/execution/application/services/GoalLoopWorkerService.js';
import { type GoalLoopAgentRunner } from '../../../../../src/domain/execution/application/contracts/GoalLoopWorkerContract.js';
import { GoalPlaneService } from '../../../../../src/domain/execution/application/services/GoalPlaneService.js';
import { TaskPlaneService } from '../../../../../src/domain/execution/application/services/TaskPlaneService.js';
import { ZavorthOperationalStateDbService } from '../../../../../src/domain/execution/application/services/ZavorthOperationalStateDbService.js';
import type { UniversalAgentRequest, UniversalAgentRunResult } from '../../../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

describe('GoalLoopWorkerService', () => {
  let root: string;
  let stateDb: ZavorthOperationalStateDbService;
  const now = () => new Date('2026-06-01T12:00:00.000Z');

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-goal-loop-worker-'));
    fs.mkdirSync(path.join(root, 'runtime'), { recursive: true });
    stateDb = new ZavorthOperationalStateDbService({
      dbPath: path.join(root, 'runtime', 'state.sqlite'),
      now,
    });
  });

  afterEach(() => {
    stateDb.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  function makeServices(
    agentRunner: GoalLoopAgentRunner,
    llmRuntime?: ConstructorParameters<typeof GoalLoopService>[0]['llmRuntime'],
  ) {
    const taskPlane = new TaskPlaneService({
      storePath: path.join(root, 'runtime', 'task-plane.json'),
      stateDb,
      now,
    });
    const goalPlane = new GoalPlaneService({
      storePath: path.join(root, 'runtime', 'goal-plane.json'),
      taskPlane,
      stateDb,
      now,
    });
    const loop = new GoalLoopService({
      goalPlane,
      taskPlane,
      stateDb,
      llmRuntime,
      now,
    });
    const worker = new GoalLoopWorkerService({
      goalPlane,
      taskPlane,
      loop,
      agentRunner,
      stateDb,
      now,
    });
    return { taskPlane, goalPlane, loop, worker };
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
        title: 'Goal Loop run',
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

  it('claims a continuation task, runs AgentRun and marks the goal done after re-judgement', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'completed all validation and tests passed')),
    };
    const llmRuntime = {
      chatDetailed: jest.fn(async (messages) => {
        const payload = JSON.parse(messages[1]?.content || '{}') as { lastAssistantText?: string | null };
        if (payload.lastAssistantText) {
          return {
            response: {
              content: JSON.stringify({
                status: 'done',
                confidence: 0.95,
                reason: 'All validation and tests passed.',
                evidence: ['worker-complete'],
              }),
            },
          };
        }
        return {
          response: {
            content: JSON.stringify({
              status: 'continue',
              confidence: 0.85,
              reason: 'Need one worker step.',
              nextPrompt: 'Continue objective.',
              evidence: [],
            }),
          },
        };
      }),
    };
    const { taskPlane, goalPlane, loop, worker } = makeServices(agentRunner, llmRuntime);
    const goal = goalPlane.createGoal({ objective: 'Finish release validation.', maxTurns: 3, profileId: 'developer' });
    const queued = await loop.evaluate({ goalId: goal.id, turnSummary: 'Need one worker step.' });

    const result = await worker.runNext({ workerId: 'worker-a' });

    expect(queued.continuationTask?.status).toBe('queued');
    expect(agentRunner.run).toHaveBeenCalledTimes(1);
    expect((agentRunner.run as jest.Mock).mock.calls[0][0]).toEqual(expect.objectContaining({
      channel: 'cli',
      sessionId: `goal-loop:${goal.id}`,
      metadata: expect.objectContaining({
        profileId: 'developer',
        goalLoop: expect.objectContaining({ goalId: goal.id, taskId: queued.continuationTask?.id }),
        goalLoopBudget: expect.objectContaining({ maxToolRounds: 4 }),
      }),
    }));
    expect(result.task?.status).toBe('done');
    expect(result.agentRun?.status).toBe('completed');
    expect(result.loop?.verdict.status).toBe('done');
    expect(goalPlane.snapshot().goals.find((entry) => entry.id === goal.id)?.status).toBe('done');
    expect(taskPlane.listTasks().filter((task) => task.source === 'goal-loop' && task.status === 'queued')).toHaveLength(0);
    expect(stateDb.listEvents({ stream: 'goal-loop' }).map((event) => event.type)).toEqual(expect.arrayContaining([
      'goal.loop.worker.started',
      'goal.loop.worker.completed',
    ]));
  });

  it('can re-judge a completed worker run into another queued continuation', async () => {
    const agentRunner: GoalLoopAgentRunner = {
      run: jest.fn(async (request) => runResult(request, 'one slice processed; continue with another audit slice')),
    };
    const { taskPlane, goalPlane, loop, worker } = makeServices(agentRunner);
    const goal = goalPlane.createGoal({ objective: 'Audit several packages.', maxTurns: 4 });
    await loop.evaluate({ goalId: goal.id, turnSummary: 'Start audit.' });

    const result = await worker.runNext({ workerId: 'worker-b' });

    expect(result.task?.status).toBe('done');
    expect(result.loop?.verdict.status).toBe('continue');
    expect(result.loop?.continuationTask?.status).toBe('queued');
    expect(taskPlane.listTasks().filter((task) => task.source === 'goal-loop' && task.status === 'queued')).toHaveLength(1);
    expect(goalPlane.snapshot().goals.find((entry) => entry.id === goal.id)?.status).toBe('active');
  });
});
