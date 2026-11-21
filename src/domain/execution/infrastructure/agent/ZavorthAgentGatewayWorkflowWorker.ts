import type { AgentRunExecutionOptions, AgentRunService } from './AgentRunService.js';
import type {
  AgentWorkflowQueueStore,
  AgentWorkflowQueueUpsertOptions,
} from './AgentWorkflowQueueStore.js';
import { computeRetryDelayMs } from '../../../providers/infrastructure/protocols/RetryPolicyEngine.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalAgentWorkflowJob,
  UniversalApprovalRequest,
  UniversalReplyPacket,
} from './UniversalAgentRuntimeTypes.js';
import { errorMessage } from '../../../../utils/errorLike.js';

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
  persistWorkflowJob(
    job: UniversalAgentWorkflowJob,
    options?: AgentWorkflowQueueUpsertOptions,
  ): UniversalAgentWorkflowJob | null;
  persistRun(run: UniversalAgentRun): UniversalAgentRun;
  getRun(runId: string): UniversalAgentRun | null;
  refreshRuns(): void;
  refreshWorkflowJobs(): void;
  nowIso(): string;
  addMs(value: string, ms: number): string;
}

type WorkflowClaim = {
  owner: string;
  fencingToken: number;
};

type WorkflowExecutionFence = {
  signal: AbortSignal;
  lost: () => boolean;
  stop: () => void;
};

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

function isTerminalWorkflowStatus(job: UniversalAgentWorkflowJob): boolean {
  return job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled';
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
      const run = this.ctx.getRun(job.runId);
      if (!run) {
        const claim = this.ensureWorkflowClaim(job);
        if (!claim) {
          continue;
        }
        job.status = 'failed';
        job.lastError = 'Original run not found to process the durable queue.';
        job.updatedAt = this.ctx.nowIso();
        job.failedAt = job.updatedAt;
        this.clearWorkflowLease(job);
        this.persistWorkflowClaim(job, claim);
        continue;
      }

      const result = await this.executeWorkflowJob(job, run, job.request || this.buildRequestFromRun(run), options);
      this.ctx.runs.set(result.run.id, result.run);
      this.ctx.workflowJobs.set(job.id, job);
      this.ctx.persistRun(result.run);
      results.push(result);
    }

    return results;
  }

  public heartbeatWorkflowJob(
    jobId: string,
    fencingToken = this.ctx.workflowJobs.get(jobId)?.fencingToken,
  ): UniversalAgentWorkflowJob | null {
    const now = this.ctx.nowIso();
    const heartbeat = this.ctx.workflowQueueStore.heartbeatJob({
      jobId,
      workerId: this.ctx.workflowWorkerId,
      fencingToken,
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
    const claim = this.ensureWorkflowClaim(job);
    if (!claim) {
      return { ok: false, run, replies: [] };
    }
    if (!this.markWorkflowExecutionStarted(job, claim)) {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }

    const fence = this.startWorkflowExecutionFence(job, claim, options.signal);
    try {
      if (fence.lost()) {
        return this.ignoreStaleWorkflowCompletion(job, run);
      }
      const result = await this.ctx.runService.resumeApprovedRun(run, request, {
        ...options,
        signal: fence.signal,
      });
      if (fence.lost()) {
        return this.ignoreStaleWorkflowCompletion(job, run);
      }
      return this.finishWorkflowExecution(job, run, result, claim);
    } catch (error: unknown) {
      if (fence.lost()) {
        return this.ignoreStaleWorkflowCompletion(job, run);
      }
      return this.failWorkflowExecution(job, run, error, claim);
    } finally {
      fence.stop();
    }
  }

  private ensureWorkflowClaim(job: UniversalAgentWorkflowJob): WorkflowClaim | null {
    if (this.isCurrentWorkflowClaim(job) && typeof job.fencingToken === 'number') {
      return { owner: this.ctx.workflowWorkerId, fencingToken: job.fencingToken };
    }
    if (job.status !== 'queued' || !this.ctx.persistWorkflowJob(job)) {
      return null;
    }

    const [claimed] = this.ctx.workflowQueueStore.claimQueuedJobs({
      jobId: job.id,
      workerId: this.ctx.workflowWorkerId,
      now: this.ctx.nowIso(),
      leaseMs: this.ctx.workflowLeaseMs,
      limit: 1,
      kind: 'resume_after_approval',
    });
    if (!claimed || typeof claimed.fencingToken !== 'number') {
      return null;
    }
    Object.assign(job, claimed);
    this.ctx.workflowJobs.set(job.id, job);
    return { owner: this.ctx.workflowWorkerId, fencingToken: claimed.fencingToken };
  }

  private isCurrentWorkflowClaim(job: UniversalAgentWorkflowJob): boolean {
    return job.status === 'running'
      && job.leaseOwner === this.ctx.workflowWorkerId
      && typeof job.fencingToken === 'number'
      && job.fencingToken > 0;
  }

  private markWorkflowExecutionStarted(
    job: UniversalAgentWorkflowJob,
    claim: WorkflowClaim,
  ): boolean {
    const startedAt = this.ctx.nowIso();
    job.updatedAt = startedAt;
    job.lastError = null;
    job.metadata = {
      ...(job.metadata || {}),
      startedAt,
      startedBy: claim.owner,
    };
    return this.persistWorkflowClaim(job, claim);
  }

  private startWorkflowExecutionFence(
    job: UniversalAgentWorkflowJob,
    claim: WorkflowClaim,
    parentSignal?: AbortSignal | null,
  ): WorkflowExecutionFence {
    const controller = new AbortController();
    const abortFromParent = () => controller.abort();
    if (parentSignal?.aborted) {
      abortFromParent();
    } else {
      parentSignal?.addEventListener('abort', abortFromParent, { once: true });
    }

    let lost = false;
    const renew = () => {
      const heartbeat = this.heartbeatWorkflowJob(job.id, claim.fencingToken);
      if (!heartbeat) {
        lost = true;
        controller.abort();
        return;
      }
      Object.assign(job, heartbeat);
    };
    renew();
    const timer = setInterval(renew, Math.max(100, Math.floor(this.ctx.workflowLeaseMs / 3)));
    timer.unref();
    return {
      signal: controller.signal,
      lost: () => lost,
      stop: () => {
        clearInterval(timer);
        parentSignal?.removeEventListener('abort', abortFromParent);
      },
    };
  }

  private finishWorkflowExecution(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
    result: UniversalAgentRunResult,
    claim: WorkflowClaim,
  ): UniversalAgentRunResult {
    const completed = result.ok && result.run.status !== 'failed' && result.run.status !== 'cancelled';
    const failureMessage = completed ? null : this.resolveWorkflowFailureMessage(result.run);
    const finishedAt = this.ctx.nowIso();
    if (completed) {
      job.status = 'completed';
      job.completedAt = finishedAt;
      this.clearWorkflowLease(job);
      job.nextRunAt = null;
      job.failedAt = null;
    } else {
      this.applyWorkflowFailure(job, result.run, failureMessage || 'Durable executor failed.', finishedAt);
    }
    job.resultRunStatus = result.run.status;
    job.updatedAt = finishedAt;
    job.lastError = failureMessage;
    job.metadata = {
      ...(job.metadata || {}),
      finishedAt,
    };
    if (!this.persistWorkflowClaim(job, claim)) {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    return result;
  }

  private failWorkflowExecution(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
    error: unknown,
    claim: WorkflowClaim,
  ): UniversalAgentRunResult {
    const failedAt = this.ctx.nowIso();
    const message = normalizeText(errorMessage(error), 'Durable executor failed to resume execution.');
    this.applyWorkflowFailure(job, run, message, failedAt);
    const retryScheduled = job.status === 'queued';
    run.updatedAt = failedAt;
    this.ctx.runService.recordLifecycleDefenseReview(run, 'interrupted', failedAt);
    run.events.push({
      id: `${job.id}:failed`,
      runId: run.id,
      kind: 'error',
      title: retryScheduled ? 'Durable workflow rescheduled' : 'Durable workflow failed',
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
    if (!this.persistWorkflowClaim(job, claim)) {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    return {
      ok: false,
      run,
      replies: this.buildReplies(run, message, failedAt),
    };
  }

  private persistWorkflowClaim(
    job: UniversalAgentWorkflowJob,
    claim: WorkflowClaim,
  ): boolean {
    const persisted = this.ctx.persistWorkflowJob(job, {
      expectedLeaseOwner: claim.owner,
      expectedFencingToken: claim.fencingToken,
      expectedVersion: job.version,
    });
    if (!persisted) {
      return false;
    }
    Object.assign(job, persisted);
    return true;
  }

  private ignoreStaleWorkflowCompletion(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
  ): UniversalAgentRunResult {
    this.ctx.refreshWorkflowJobs();
    this.ctx.refreshRuns();
    const currentJob = this.ctx.workflowJobs.get(job.id);
    if (currentJob) {
      Object.assign(job, currentJob);
    }
    return {
      ok: false,
      run: this.ctx.getRun(run.id) || run,
      replies: [],
    };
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
    if (existing && !isTerminalWorkflowStatus(existing)) {
      existing.request = this.serializeRequestForWorkflow(request, run);
      existing.status = status;
      existing.updatedAt = now;
      existing.maxAttempts = Math.max(1, existing.maxAttempts || this.ctx.workflowMaxAttempts);
      if (status === 'queued') {
        existing.nextRunAt = existing.nextRunAt || now;
      }
      this.ctx.workflowJobs.set(existing.id, existing);
      return existing;
    }

    const job: UniversalAgentWorkflowJob = {
      id: `${run.id}:resume:${approval.id}`,
      kind: 'resume_after_approval',
      runId: run.id,
      approvalId: approval.id,
      request: this.serializeRequestForWorkflow(request, run),
      status,
      createdAt: now,
      updatedAt: now,
      attempts: 0,
      maxAttempts: this.ctx.workflowMaxAttempts,
      leaseOwner: null,
      leaseExpiresAt: null,
      lockedAt: null,
      heartbeatAt: null,
      nextRunAt: status === 'queued' ? now : null,
      backoffMs: this.ctx.workflowBackoffMs,
      completedAt: null,
      failedAt: null,
      cancelledAt: null,
      lastError: null,
      resultRunStatus: run.status,
      metadata: {
        approvalRisk: approval.risk,
        channel: run.channel,
      },
    };
    this.ctx.workflowJobs.set(job.id, job);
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
    return normalizeText(failureSemantics.message, normalizeText(run.summary, 'Durable executor failed.'));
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
      kind: 'resume_after_approval',
    });

    claimed.forEach((job) => this.ctx.workflowJobs.set(job.id, job));
    return claimed;
  }

  public releaseExpiredWorkflowLeases(): void {
    const now = this.ctx.nowIso();
    const recovered = this.ctx.workflowQueueStore.releaseExpiredLeases({
      now,
      kind: 'resume_after_approval',
    });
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
