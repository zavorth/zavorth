import type { AgentRunExecutionOptions, AgentRunService } from './AgentRunService.js';
import type { AgentWorkflowQueueStore } from './AgentWorkflowQueueStore.js';
import { computeRetryDelayMs } from '../../providers/protocols/RetryPolicyEngine.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalAgentWorkflowJob,
  UniversalApprovalRequest,
  UniversalReplyPacket,
} from './UniversalAgentRuntimeTypes.js';
import { errorMessage } from '../../utils/errorLike.js';

export type ZavorthAgentGatewayProcessQueueOptions = AgentRunExecutionOptions & {
  limit?: number;
};

export interface WorkflowWorkerContext {
  workflowQueueStore: AgentWorkflowQueueStore;
  workflowJobs: Map<string, UniversalAgentWorkflowJob>;
  workflowWorkerId: string;
  workflowLeaseMs: number;
  workflowBackoffMs: number;
  workflowMaxBackoffMs: number;
  workflowMaxAttempts: number;
  runService: AgentRunService;
  runs: Map<string, UniversalAgentRun>;
  pendingExecutions: Map<string, { request: UniversalAgentRequest; options: AgentRunExecutionOptions }>;
  persistWorkflowJob(job: UniversalAgentWorkflowJob): void;
  persistWorkflowJobs(): void;
  persistRuns(): void;
  refreshRuns(): void;
  refreshWorkflowJobs(): void;
  nowIso(): string;
  addMs(value: string, ms: number): string;
}

function normalizeText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function toSerializableRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return {};
  }
  try {
    const parsed = JSON.parse(JSON.stringify(value));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export class ZavorthAgentGatewayWorkflowWorker {
  private readonly ctx: WorkflowWorkerContext;

  constructor(context: WorkflowWorkerContext) {
    this.ctx = context;
  }

  public async processQueuedWorkflows(
    options: ZavorthAgentGatewayProcessQueueOptions = {},
  ): Promise<UniversalAgentRunResult[]> {
    if (!this.ctx.runService.canExecute(options)) {
      return [];
    }

    const limit = Math.max(1, options.limit || 20);
    this.ctx.refreshRuns();
    this.ctx.refreshWorkflowJobs();
    this.releaseExpiredWorkflowLeases();
    const jobs = this.claimQueuedWorkflowJobs(limit);
    const results: UniversalAgentRunResult[] = [];

    for (const job of jobs) {
      const run = this.ctx.runs.get(job.runId);
      if (!run) {
        job.status = 'failed';
        job.lastError = 'Original run not found to process the durable queue.';
        job.updatedAt = this.ctx.nowIso();
        job.failedAt = job.updatedAt;
        job.leaseOwner = null;
        job.leaseExpiresAt = null;
        job.lockedAt = null;
        job.heartbeatAt = null;
        this.ctx.workflowJobs.set(job.id, job);
        this.ctx.persistWorkflowJob(job);
        continue;
      }

      const result = await this.executeWorkflowJob(job, run, job.request || this.buildRequestFromRun(run), options);
      this.ctx.runs.set(result.run.id, result.run);
      this.ctx.workflowJobs.set(job.id, job);
      results.push(result);
    }

    this.ctx.persistRuns();
    return results;
  }

  public heartbeatWorkflowJob(jobId: string): UniversalAgentWorkflowJob | null {
    const now = this.ctx.nowIso();
    const heartbeat = this.ctx.workflowQueueStore.heartbeatJob({
      jobId,
      workerId: this.ctx.workflowWorkerId,
      now,
      leaseMs: this.ctx.workflowLeaseMs,
    });

    if (heartbeat) {
      this.ctx.workflowJobs.set(heartbeat.id, heartbeat);
      return heartbeat;
    }

    return null;
  }

  public async executeWorkflowJob(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    options: AgentRunExecutionOptions,
  ): Promise<UniversalAgentRunResult> {
    const startedAt = this.ctx.nowIso();
    if (job.status !== 'running' || job.leaseOwner !== this.ctx.workflowWorkerId) {
      job.status = 'running';
      job.attempts += 1;
      job.leaseOwner = this.ctx.workflowWorkerId;
      job.leaseExpiresAt = this.ctx.addMs(startedAt, this.ctx.workflowLeaseMs);
      job.lockedAt = startedAt;
      job.heartbeatAt = startedAt;
    }
    job.updatedAt = startedAt;
    job.lastError = null;
    job.metadata = {
      ...(job.metadata || {}),
      startedAt,
      startedBy: this.ctx.workflowWorkerId,
    };
    this.ctx.workflowJobs.set(job.id, job);
    this.ctx.persistWorkflowJob(job);

    try {
      this.heartbeatWorkflowJob(job.id);
      const result = await this.ctx.runService.resumeApprovedRun(run, request, options);
      const completed = result.ok && result.run.status !== 'failed' && result.run.status !== 'cancelled';
      const failureMessage = completed ? null : this.resolveWorkflowFailureMessage(result.run);
      const finishedAt = this.ctx.nowIso();
      if (completed) {
        job.status = 'completed';
        job.completedAt = finishedAt;
      } else {
        this.applyWorkflowFailure(job, result.run, failureMessage || 'Executor duravel failed.', finishedAt);
      }
      job.resultRunStatus = result.run.status;
      job.updatedAt = finishedAt;
      job.lastError = failureMessage;
      if (completed) {
        this.clearWorkflowLease(job);
        job.nextRunAt = null;
        job.failedAt = null;
      }
      job.metadata = {
        ...(job.metadata || {}),
        finishedAt: job.updatedAt,
      };
      this.ctx.workflowJobs.set(job.id, job);
      this.ctx.persistWorkflowJob(job);
      return result;
    } catch (error: unknown) {
      const failedAt = this.ctx.nowIso();
      const message = normalizeText(errorMessage(error), 'Durable executor failed to resume execution.');
      this.applyWorkflowFailure(job, run, message, failedAt);
      const retryScheduled = String(job.status) === 'queued';
      run.updatedAt = failedAt;
      this.ctx.runService.recordLifecycleDefenseReview(run, 'interrupted', failedAt);
      run.events.push({
        id: `${job.id}:failed`,
        runId: run.id,
        kind: 'error',
        title: retryScheduled ? 'Workflow duravel reagendado' : 'Workflow duravel failed',
        detail: message,
        status: retryScheduled ? 'pending' : 'failed',
        createdAt: failedAt,
        metadata: {
          workflowJobId: job.id,
          nextRunAt: job.nextRunAt || null,
          attempts: job.attempts,
          maxAttempts: job.maxAttempts,
        },
      });
      this.ctx.workflowJobs.set(job.id, job);
      this.ctx.persistWorkflowJob(job);
      return {
        ok: false,
        run,
        replies: this.buildReplies(run, message, failedAt),
      };
    }
  }

  public ensureWorkflowJobForWaitingApproval(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
  ): UniversalAgentWorkflowJob | null {
    const approval = run.approvals.find((candidate) => candidate.status === 'pending');
    if (!approval) {
      return null;
    }
    return this.ensureWorkflowJobForApproval(run, request, approval, 'waiting_approval');
  }

  public ensureWorkflowJobForApproval(
    run: UniversalAgentRun,
    request: UniversalAgentRequest,
    approval: UniversalApprovalRequest,
    status: UniversalAgentWorkflowJob['status'],
  ): UniversalAgentWorkflowJob {
    const now = this.ctx.nowIso();
    const existing = this.findWorkflowJob(run.id, approval.id);
    const pendingExecution = this.ctx.pendingExecutions.get(run.id);
    const serializedRequest = this.serializeRequestForWorkflow(request, run);
    const executionOptions = this.mergeExecutionOptions(
      pendingExecution?.options,
      run.executionPolicy?.preferredExecutor ? { executor: run.executionPolicy.preferredExecutor } : {},
    );

    if (existing) {
      existing.status = status;
      existing.request = serializedRequest;
      existing.executionOptions = executionOptions;
      existing.updatedAt = now;
      existing.approvalId = approval.id;
      existing.approvalTitle = approval.title;
      existing.approvalReason = approval.reason;
      existing.runStatus = run.status;
      existing.resultRunStatus = run.status;
      if (status === 'queued') {
        existing.nextRunAt = now;
      }
      this.ctx.workflowJobs.set(existing.id, existing);
      this.ctx.persistWorkflowJobs();
      return existing;
    }

    const job: UniversalAgentWorkflowJob = {
      id: `workflow:${run.id}:${approval.id}`,
      runId: run.id,
      traceId: run.traceId,
      approvalId: approval.id,
      approvalTitle: approval.title,
      approvalReason: approval.reason,
      status,
      attempts: 0,
      maxAttempts: this.ctx.workflowMaxAttempts,
      backoffMs: this.ctx.workflowBackoffMs,
      leaseOwner: null,
      leaseExpiresAt: null,
      lockedAt: null,
      heartbeatAt: null,
      nextRunAt: status === 'queued' ? now : null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      failedAt: null,
      lastError: null,
      runStatus: run.status,
      resultRunStatus: run.status,
      request: serializedRequest,
      executionOptions,
      metadata: {
        channel: run.channel,
        userId: run.userId,
        sessionId: run.sessionId,
      },
    };

    this.ctx.workflowJobs.set(job.id, job);
    this.ctx.persistWorkflowJobs();
    return job;
  }

  public findWorkflowJob(runId: string, approvalId: string): UniversalAgentWorkflowJob | null {
    for (const job of this.ctx.workflowJobs.values()) {
      if (job.runId === runId && job.approvalId === approvalId) {
        return job;
      }
    }
    return null;
  }

  public serializeRequestForWorkflow(input: UniversalAgentRequest, run: UniversalAgentRun): UniversalAgentRequest {
    return {
      traceId: input.traceId ?? run.traceId,
      requestId: normalizeText(input.requestId, run.requestId),
      userId: normalizeText(input.userId, run.userId),
      sessionId: input.sessionId ?? run.sessionId,
      channel: input.channel || run.channel,
      text: normalizeText(input.text, run.input),
      workspace: input.workspace ?? run.workspace ?? null,
      replyPort: input.replyPort || run.replyPorts[0],
      requestedTools: Array.isArray(input.requestedTools)
        ? [...input.requestedTools]
        : run.toolExposure.tools.map((tool) => tool.id),
      modelProfile: input.modelProfile || run.modelProfile,
      metadata: {
        ...toSerializableRecord(run.metadata),
        ...toSerializableRecord(input.metadata),
      },
    };
  }

  public buildRequestFromRun(run: UniversalAgentRun): UniversalAgentRequest {
    return {
      traceId: run.traceId,
      requestId: run.requestId,
      userId: run.userId,
      sessionId: run.sessionId,
      channel: run.channel,
      text: run.input,
      workspace: run.workspace ?? null,
      replyPort: run.replyPorts[0],
      requestedTools: run.toolExposure.tools.map((tool) => tool.id),
      modelProfile: run.modelProfile,
      metadata: toSerializableRecord(run.metadata),
    };
  }

  public mergeExecutionOptions(
    base: AgentRunExecutionOptions | undefined,
    override: AgentRunExecutionOptions,
  ): AgentRunExecutionOptions {
    const merged: AgentRunExecutionOptions = { ...(base || {}) };
    if ('executor' in override) {
      merged.executor = override.executor;
    }
    return merged;
  }

  public resolveWorkflowFailureMessage(run: UniversalAgentRun): string {
    const failureSemantics = toSerializableRecord(run.metadata?.failureSemantics);
    return normalizeText(failureSemantics.message, normalizeText(run.summary, 'Executor duravel failed.'));
  }

  public buildReplies(run: UniversalAgentRun, text: string, createdAt: string): UniversalReplyPacket[] {
    const port = run.replyPorts[0];
    if (!port) {
      return [];
    }
    return [
      {
        id: `${run.id}:reply:${createdAt}`,
        runId: run.id,
        port,
        text,
        createdAt,
        metadata: {
          channel: port.kind,
          sessionId: run.sessionId,
        },
      },
    ];
  }

  public claimQueuedWorkflowJobs(limit: number): UniversalAgentWorkflowJob[] {
    const now = this.ctx.nowIso();
    const claimed = this.ctx.workflowQueueStore.claimQueuedJobs({
      workerId: this.ctx.workflowWorkerId,
      now,
      leaseMs: this.ctx.workflowLeaseMs,
      limit,
    });

    claimed.forEach((job) => this.ctx.workflowJobs.set(job.id, job));
    return claimed;
  }

  public releaseExpiredWorkflowLeases(): void {
    const now = this.ctx.nowIso();
    const recovered = this.ctx.workflowQueueStore.releaseExpiredLeases({ now });
    if (recovered.length > 0) {
      recovered.forEach((job) => this.ctx.workflowJobs.set(job.id, job));
    }
  }

  public applyWorkflowFailure(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
    message: string,
    failedAt: string,
  ): void {
    const shouldRetry = job.attempts < job.maxAttempts;
    job.updatedAt = failedAt;
    job.lastError = message;
    job.resultRunStatus = shouldRetry ? 'queued' : 'failed';
    job.failedAt = failedAt;
    job.completedAt = null;

    if (shouldRetry) {
      const backoffMs = this.computeBackoffMs(job);
      job.status = 'queued';
      job.backoffMs = backoffMs;
      job.nextRunAt = this.ctx.addMs(failedAt, backoffMs);
      this.clearWorkflowLease(job);
      run.status = 'queued';
      run.summary = `Durable workflow failed and was rescheduled: ${message}`;
      return;
    }

    job.status = 'failed';
    job.nextRunAt = null;
    this.clearWorkflowLease(job);
    run.status = 'failed';
    run.summary = message;
  }

  public clearWorkflowLease(job: UniversalAgentWorkflowJob): void {
    job.leaseOwner = null;
    job.leaseExpiresAt = null;
    job.lockedAt = null;
    job.heartbeatAt = null;
  }

  public computeBackoffMs(job: UniversalAgentWorkflowJob): number {
    return computeRetryDelayMs({
      baseDelayMs: this.ctx.workflowBackoffMs,
      attempt: job.attempts - 1,
      maxDelayMs: this.ctx.workflowMaxBackoffMs,
    });
  }
}
