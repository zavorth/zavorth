import path from 'node:path';

import type { TaskPlaneItem } from '../../../../contracts/core/TaskPlaneContract.js';
import type { AgentRunExecutionOptions, UniversalAgentChannel, UniversalAgentRequest } from '../contracts/AgentRuntimeTypesContract.js';
import { UNIVERSAL_AGENT_CHANNELS } from '../contracts/UniversalAgentChannelsContract.js';
import type { TaskPlaneService, ZavorthOperationalReceipt, ZavorthOperationalStateDbService } from '../contracts/ExecutionRuntimePort.js';
import type { OperationalStateDbFactory } from '../contracts/ExecutionRuntimePort.js';
import {
  claimExpired,
  clampInt,
  normalize,
  resolveTaskStatus,
  summarizeAgentRun,
  type GoalLoopAgentRunner,
} from '../contracts/GoalLoopWorkerContract.js';
import { asErrorLike } from '../../../../utils/errorLike.js';

type AgentRunSummary = ReturnType<typeof summarizeAgentRun>;

export type AutonomyRoutineWorkerRunSnapshot = {
  contractVersion: 'autonomy-routine-worker-run/1';
  generatedAt: string;
  workerId: string;
  task: TaskPlaneItem | null;
  agentRun: AgentRunSummary | null;
  receipt: ZavorthOperationalReceipt | null;
  safety: {
    claimedBeforeExecution: true;
    riskGateApplied: boolean;
    gatedRiskLevel: string | null;
  };
};

export type AutonomyRoutineWorkerDrainSnapshot = {
  contractVersion: 'autonomy-routine-worker-drain/1';
  generatedAt: string;
  workerId: string;
  processed: number;
  gated: number;
  maxItems: number;
  runs: AutonomyRoutineWorkerRunSnapshot[];
};

type AutonomyRoutineWorkerOptions = {
  taskPlane: TaskPlaneService;
  agentRunner: GoalLoopAgentRunner;
  stateDb?: ZavorthOperationalStateDbService | null;
  stateDbPath?: string | null;
  stateDbFactory?: OperationalStateDbFactory | null;
  now?: () => Date;
};

type RoutineWorkerInput = {
  taskId?: string | null;
  workerId?: string | null;
  leaseMs?: number | null;
  dryRun?: boolean | null;
  executionOptions?: AgentRunExecutionOptions;
  maxItems?: number | null;
};

/** Risk levels that must pause at the approval gate instead of running the agent. */
const GATED_RISK_LEVELS = new Set(['high', 'critical']);
const ROUTINE_TASK_SOURCE_PREFIX = 'autonomy-schedule:';

/**
 * Executes materialized autonomy routine tasks (source `autonomy-schedule:*`,
 * payload.kind `autonomy-routine-run`) through the agent gateway. High/critical
 * risk tasks are parked at `waiting_approval` without any agent run.
 */
export class AutonomyRoutineWorkerService {
  private readonly taskPlane: TaskPlaneService;
  private readonly agentRunner: GoalLoopAgentRunner;
  private readonly stateDb: ZavorthOperationalStateDbService | null;
  private readonly stateDbPath: string | null;
  private readonly stateDbFactory: OperationalStateDbFactory | null;
  private readonly now: () => Date;

  constructor(options: AutonomyRoutineWorkerOptions) {
    this.taskPlane = options.taskPlane;
    this.agentRunner = options.agentRunner;
    this.stateDb = options.stateDb || null;
    this.stateDbPath = options.stateDbPath ? path.resolve(options.stateDbPath) : null;
    this.stateDbFactory = options.stateDbFactory || null;
    this.now = options.now || (() => new Date());
  }

  public async drain(input: RoutineWorkerInput = {}): Promise<AutonomyRoutineWorkerDrainSnapshot> {
    const workerId = normalize(input.workerId, 'autonomy-routine-worker');
    const maxItems = clampInt(Number(input.maxItems || 1), 1, 25);
    const runs: AutonomyRoutineWorkerRunSnapshot[] = [];
    let gated = 0;
    for (let index = 0; index < maxItems; index += 1) {
      const result = await this.runNext({
        ...input,
        workerId,
        taskId: index === 0 ? input.taskId : null,
      });
      if (!result.task) break;
      runs.push(result);
      if (result.safety.riskGateApplied) gated += 1;
      if (input.dryRun) break;
    }
    return {
      contractVersion: 'autonomy-routine-worker-drain/1',
      generatedAt: this.timestamp(),
      workerId,
      processed: runs.filter((run) => run.task && run.receipt).length,
      gated,
      maxItems,
      runs,
    };
  }

  public async runNext(input: RoutineWorkerInput = {}): Promise<AutonomyRoutineWorkerRunSnapshot> {
    const workerId = normalize(input.workerId, 'autonomy-routine-worker');
    const candidate = this.findCandidate(input.taskId || null);
    if (!candidate) {
      return this.snapshot({
        workerId,
        task: null,
        agentRun: null,
        receipt: this.recordReceipt(workerId, null, null, 'blocked', 'No queued autonomy routine task was available.'),
        riskGateApplied: false,
        gatedRiskLevel: null,
      });
    }

    if (input.dryRun) {
      return this.snapshot({
        workerId,
        task: candidate,
        agentRun: null,
        receipt: null,
        riskGateApplied: false,
        gatedRiskLevel: null,
      });
    }

    const claimed = this.taskPlane.claimTask(candidate.id, workerId, input.leaseMs || 5 * 60 * 1000);
    if (!claimed) {
      return this.snapshot({
        workerId,
        task: candidate,
        agentRun: null,
        receipt: this.recordReceipt(workerId, candidate, null, 'blocked', `Task ${candidate.id} could not be claimed.`),
        riskGateApplied: false,
        gatedRiskLevel: null,
      });
    }

    const running = this.taskPlane.updateStatus(claimed.id, 'running', workerId, 'autonomy-routine-worker-started') || claimed;
    this.recordEvent('autonomy.routine.worker.started', payloadForTask(running, { workerId }));

    // Risk gate: high/critical routines stop here ÔÇö approval happens through
    // the normal waiting_approval channel, never via an unsupervised agent run.
    const riskLevel = normalize(running.payload.riskLevel, 'medium').toLowerCase();
    if (GATED_RISK_LEVELS.has(riskLevel)) {
      const gatedTask = this.taskPlane.updateStatus(
        running.id,
        'waiting_approval',
        workerId,
        `autonomy-risk-gate:${riskLevel}`,
      ) || running;
      this.recordEvent('autonomy.routine.worker.completed', payloadForTask(gatedTask, {
        workerId,
        riskLevel,
        gated: true,
      }));
      const receipt = this.recordReceipt(
        workerId,
        gatedTask,
        null,
        'waiting_approval',
        `Routine task ${gatedTask.id} gated at risk level ${riskLevel} (no agent run).`,
      );
      return this.snapshot({
        workerId,
        task: gatedTask,
        agentRun: null,
        receipt,
        riskGateApplied: true,
        gatedRiskLevel: riskLevel,
      });
    }

    try {
      const request = this.buildAgentRequest(running);
      const result = await this.agentRunner.run(request, input.executionOptions || {});
      const agentRun = summarizeAgentRun(result);
      const taskStatus = resolveTaskStatus(result);
      const completedTask = this.taskPlane.updateStatus(
        running.id,
        taskStatus,
        workerId,
        `agent-run:${agentRun.runId || 'unknown'}:${agentRun.status || 'unknown'}`,
      ) || running;
      this.recordEvent('autonomy.routine.worker.completed', payloadForTask(completedTask, {
        workerId,
        agentRun,
        taskStatus,
      }));
      const receipt = this.recordReceipt(
        workerId,
        completedTask,
        agentRun,
        taskStatus === 'done' ? 'completed' : taskStatus,
        `Autonomy routine worker processed ${completedTask.id}.`,
      );
      return this.snapshot({
        workerId,
        task: completedTask,
        agentRun,
        receipt,
        riskGateApplied: false,
        gatedRiskLevel: null,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const failedTask = this.taskPlane.updateStatus(
        running.id,
        'failed',
        workerId,
        error instanceof Error ? err.message : String(error),
      ) || running;
      this.recordEvent('autonomy.routine.worker.failed', payloadForTask(failedTask, {
        workerId,
        error: error instanceof Error ? err.message : String(error),
      }));
      const receipt = this.recordReceipt(
        workerId,
        failedTask,
        {
          ok: false,
          runId: null,
          status: 'failed',
          summary: error instanceof Error ? err.message : String(error),
          replyText: null,
          approvalIds: [],
        },
        'failed',
        `Autonomy routine worker failed ${failedTask.id}.`,
      );
      return this.snapshot({
        workerId,
        task: failedTask,
        agentRun: null,
        receipt,
        riskGateApplied: false,
        gatedRiskLevel: null,
      });
    }
  }

  private findCandidate(taskId: string | null): TaskPlaneItem | null {
    const tasks = this.taskPlane.listTasks()
      .filter((task) => task.source.startsWith(ROUTINE_TASK_SOURCE_PREFIX))
      .filter((task) => normalize(task.payload.kind) === 'autonomy-routine-run')
      .filter((task) => task.status === 'queued' || (task.status === 'claimed' && claimExpired(task, this.now())))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'queued' ? -1 : 1;
        return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id);
      });
    if (taskId) {
      return tasks.find((task) => task.id === taskId) || null;
    }
    return tasks[0] || null;
  }

  private buildAgentRequest(task: TaskPlaneItem): UniversalAgentRequest {
    const routineId = normalize(task.payload.routineId, task.source.slice(ROUTINE_TASK_SOURCE_PREFIX.length));
    const routineName = normalize(task.payload.routineName, routineId);
    const riskLevel = normalize(task.payload.riskLevel, 'medium');
    const channelCandidate = normalize(task.payload.channel, 'cli');
    // Task payload is untrusted JSON: keep only channels the runtime accepts.
    const channel = (UNIVERSAL_AGENT_CHANNELS as readonly string[]).includes(channelCandidate)
      ? (channelCandidate as UniversalAgentChannel)
      : 'cli';
    const sessionId = `autonomy-routine:${routineId}`;
    const prompt = normalize(task.payload.taskDescription, 'Run this scheduled autonomy routine.');
    const allowedTools = Array.isArray(task.payload.allowedTools)
      ? task.payload.allowedTools.map((tool) => normalize(tool)).filter(Boolean)
      : [];
    return {
      requestId: `autonomy-routine:${task.id}:${task.attempts + 1}`,
      traceId: `autonomy-routine:${sessionId}:${task.id}`,
      userId: normalize(task.payload.userId, 'autonomy-routine-worker'),
      channel,
      sessionId,
      text: prompt,
      workspace: normalize(task.payload.workspace) || null,
      requestedTools: allowedTools.length ? allowedTools : undefined,
      replyPort: {
        id: `autonomy-routine-port:${task.id}`,
        label: 'Autonomy routine worker',
        kind: 'cli',
        status: 'available',
        primary: true,
      },
      metadata: {
        profileId: normalize(task.payload.profileId, 'personal'),
        profile: normalize(task.payload.profileId, 'personal'),
        mode: 'autonomy-routine-run',
        autonomyRoutine: {
          routineId,
          routineName,
          riskLevel,
          trigger: normalize(task.payload.trigger, 'due'),
        },
        capabilityNegotiationApproved: true,
        profileCapabilities: true,
        autoLiveSubagents: false,
      },
    };
  }

  private snapshot(input: {
    workerId: string;
    task: TaskPlaneItem | null;
    agentRun: AgentRunSummary | null;
    receipt: ZavorthOperationalReceipt | null;
    riskGateApplied: boolean;
    gatedRiskLevel: string | null;
  }): AutonomyRoutineWorkerRunSnapshot {
    return {
      contractVersion: 'autonomy-routine-worker-run/1',
      generatedAt: this.timestamp(),
      workerId: input.workerId,
      task: input.task,
      agentRun: input.agentRun,
      receipt: input.receipt,
      safety: {
        claimedBeforeExecution: true,
        riskGateApplied: input.riskGateApplied,
        gatedRiskLevel: input.gatedRiskLevel,
      },
    };
  }

  private recordReceipt(
    workerId: string,
    task: TaskPlaneItem | null,
    agentRun: AgentRunSummary | null,
    status: string,
    summary: string,
  ): ZavorthOperationalReceipt | null {
    return this.withStateDb((stateDb) => stateDb.recordReceipt({
      actionId: 'autonomy.routine.worker',
      status,
      sourceSurface: 'autonomy-routine-worker',
      summary,
      data: {
        workerId,
        taskId: task?.id || null,
        routineId: normalize(task?.payload.routineId) || null,
        riskLevel: normalize(task?.payload.riskLevel) || null,
        agentRun,
      },
    }), null);
  }

  private recordEvent(type: string, payload: Record<string, unknown>): void {
    this.withStateDb((stateDb) => {
      stateDb.recordEvent('autonomy-routine', type, normalize(payload.taskId) || null, payload);
      return null;
    }, null);
  }

  private withStateDb<T>(fn: (stateDb: ZavorthOperationalStateDbService) => T, fallback: T): T {
    if (this.stateDb) return fn(this.stateDb);
    if (!this.stateDbPath || !this.stateDbFactory) return fallback;
    const stateDb = this.stateDbFactory({ dbPath: this.stateDbPath, now: this.now });
    try {
      return fn(stateDb);
    } finally {
      stateDb.close();
    }
  }

  private timestamp(): string {
    return this.now().toISOString();
  }
}

function payloadForTask(task: TaskPlaneItem, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    taskId: task.id,
    routineId: normalize(task.payload.routineId) || null,
    taskStatus: task.status,
    ...extra,
  };
}
