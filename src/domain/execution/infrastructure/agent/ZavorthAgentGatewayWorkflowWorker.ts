import type { AgentRunExecutionOptions, AgentRunService } from './AgentRunService.js';
import type {
  AgentRunWorkflowCommitRequest,
  AgentRunWorkflowCommitResult,
  AgentWorkflowQueueStore,
  AgentWorkflowQueueUpsertOptions,
} from './AgentWorkflowQueueStore.js';
import { computeRetryDelayMs } from '../../../providers/infrastructure/protocols/RetryPolicyEngine.js';
import type {
  UniversalAgentRequest,
  UniversalAgentRun,
  UniversalAgentRunResult,
  UniversalAgentRunStatus,
  UniversalAgentWorkflowJob,
  UniversalApprovalRequest,
  UniversalReplyPacket,
} from './UniversalAgentRuntimeTypes.js';
import { errorMessage } from '../../../../utils/errorLike.js';

export type ZavorthAgentGatewayProcessQueueOptions = AgentRunExecutionOptions & {
  limit?: number;
};

export type WorkflowRunCancellationOptions = {
  operation: 'run_cancelled' | 'approval_rejected';
  approvalId?: string | null;
  reason?: string | null;
  requestedBy?: string | null;
};

export type WorkflowRunCancellationResult = {
  ok: boolean;
  outcome: 'cancelled' | 'already_terminal' | 'not_found' | 'conflict';
  run: UniversalAgentRun | null;
  replies: UniversalReplyPacket[];
  workflowJobs: UniversalAgentWorkflowJob[];
  abortedExecutions: number;
  error: string | null;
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
  commitRunAndJobs(request: AgentRunWorkflowCommitRequest): AgentRunWorkflowCommitResult;
  getRun(runId: string): UniversalAgentRun | null;
  getPersistedRun(runId: string): UniversalAgentRun | null;
  refreshRuns(): void;
  refreshWorkflowJobs(): void;
  nowIso(): string;
  addMs(value: string, ms: number): string;
}

type WorkflowClaim = {
  owner: string;
  fencingToken: number;
};

type WorkflowRunExpectation = {
  version: number;
  status: UniversalAgentRunStatus;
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

function isTerminalRunStatus(status: UniversalAgentRunStatus): boolean {
  return status === 'completed' || status === 'failed' || status === 'cancelled';
}

function isReconciliationCreatedCancellation(job: UniversalAgentWorkflowJob): boolean {
  return job.status === 'cancelled' && Boolean(
    job.metadata?.supersededByWorkflowJobId || job.metadata?.reconciliation,
  );
}

function hasLiveWorkflowLease(job: UniversalAgentWorkflowJob, now: string): boolean {
  if (!job.leaseOwner) {
    return false;
  }
  const expiresAt = Date.parse(job.leaseExpiresAt || '');
  return Number.isFinite(expiresAt) && expiresAt > Date.parse(now);
}

export class ZavorthAgentGatewayWorkflowWorker {
  private readonly ctx: WorkflowWorkerContext;
  private readonly executionControllers = new Map<string, Set<AbortController>>();

  constructor(context: WorkflowWorkerContext) {
    this.ctx = context;
  }

  public reconcileWorkflowStates(): void {
    if (!this.ctx.workflowQueueStore.commitRunAndJobs) {
      return;
    }
    const jobsByRun = new Map<string, UniversalAgentWorkflowJob[]>();
    for (const job of this.listAllWorkflowJobs()) {
      const jobs = jobsByRun.get(job.runId) || [];
      jobs.push(job);
      jobsByRun.set(job.runId, jobs);
    }

    for (const [runId, groupedJobs] of jobsByRun) {
      const run = this.ctx.getPersistedRun(runId);
      if (!run) {
        continue;
      }
      const jobs = groupedJobs.sort((left, right) =>
        right.updatedAt.localeCompare(left.updatedAt) || left.id.localeCompare(right.id));
      const latest = jobs.find((job) => !isReconciliationCreatedCancellation(job)) || jobs[0];
      if (isTerminalRunStatus(run.status)) {
        this.reconcileTerminalRun(run, latest, jobs);
      } else if (isTerminalWorkflowStatus(latest) && !isReconciliationCreatedCancellation(latest)) {
        this.reconcileTerminalJob(run, latest, jobs);
      } else {
        this.reconcileApprovalSplit(run, latest);
      }
    }
  }

  public cancelRun(
    runId: string,
    options: WorkflowRunCancellationOptions,
  ): WorkflowRunCancellationResult {
    this.ctx.refreshRuns();
    this.ctx.refreshWorkflowJobs();
    const targetRun = this.ctx.getPersistedRun(runId);
    if (!targetRun) {
      return {
        ok: false,
        outcome: 'not_found',
        run: null,
        replies: [],
        workflowJobs: [],
        abortedExecutions: 0,
        error: `Run ${runId} was not found.`,
      };
    }
    if (isTerminalRunStatus(targetRun.status)) {
      return {
        ok: false,
        outcome: 'already_terminal',
        run: targetRun,
        replies: [],
        workflowJobs: [],
        abortedExecutions: 0,
        error: `Run ${targetRun.id} is already terminal with status ${targetRun.status}.`,
      };
    }

    const approvalId = normalizeText(options.approvalId) || null;
    if (options.operation === 'approval_rejected') {
      const approval = targetRun.approvals.find((candidate) => candidate.id === approvalId);
      if (!approval || approval.status !== 'pending') {
        return {
          ok: false,
          outcome: 'conflict',
          run: targetRun,
          replies: [],
          workflowJobs: [],
          abortedExecutions: 0,
          error: `Approval ${approvalId || 'unknown'} is not pending for run ${targetRun.id}.`,
        };
      }
    }

    const now = this.ctx.nowIso();
    const reason = normalizeText(options.reason);
    const requestedBy = normalizeText(options.requestedBy, 'operator');
    const operationId = options.operation === 'approval_rejected'
      ? `workflow.approval:${targetRun.id}:${approvalId}:rejected`
      : `workflow.cancelled:${targetRun.id}:${targetRun.version ?? 0}`;
    const run = structuredClone(targetRun);
    for (const approval of run.approvals) {
      if (approval.status === 'pending') {
        approval.status = 'rejected';
      }
    }
    run.status = 'cancelled';
    run.summary = options.operation === 'approval_rejected'
      ? 'Execution canceled by the operator before touching sensitive tools.'
      : 'Execution cancelled by the operator.';
    run.updatedAt = now;
    this.clearDurableWorkflowExecution(run);
    run.metadata = {
      ...run.metadata,
      durableCancellation: {
        operationId,
        requestedAt: now,
        requestedBy,
        reason: reason || null,
        interruptionRequested: true,
      },
    };
    if (options.operation === 'approval_rejected' && approvalId) {
      const approval = run.approvals.find((candidate) => candidate.id === approvalId);
      run.events.push({
        id: `${approvalId}:rejected`,
        runId: run.id,
        kind: 'approval',
        title: 'Approval rejected',
        detail: approval?.title || approvalId,
        status: 'done',
        createdAt: now,
        metadata: {
          approvalId,
          ...(reason ? { operatorReason: reason } : {}),
        },
      });
    }
    run.events.push({
      id: `${operationId}:cancelled`,
      runId: run.id,
      kind: 'status',
      title: 'Execution cancelled',
      detail: reason || run.summary,
      status: 'done',
      createdAt: now,
      metadata: {
        operationId,
        requestedBy,
        interruptionRequested: true,
      },
    });
    this.ctx.runService.recordLifecycleDefenseReview(run, 'cancelled', now);

    const affectedJobs = this.listAllWorkflowJobs()
      .filter((job) => job.runId === targetRun.id && !isTerminalWorkflowStatus(job))
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((job) => {
        const next = structuredClone(job);
        next.status = 'cancelled';
        next.resultRunStatus = 'cancelled';
        next.cancelledAt = now;
        next.completedAt = null;
        next.failedAt = null;
        next.nextRunAt = null;
        next.updatedAt = now;
        next.lastError = null;
        next.metadata = {
          ...(next.metadata || {}),
          cancellationOperationId: operationId,
          cancellationRequestedBy: requestedBy,
          interruptionRequested: true,
          ...(reason ? { cancellationReason: reason } : {}),
          ...(options.operation === 'approval_rejected' && next.approvalId === approvalId
            ? { rejectedAt: now, ...(reason ? { operatorReason: reason } : {}) }
            : {}),
        };
        this.clearWorkflowLease(next);
        return {
          next,
          expected: this.workflowJobExpectation(job),
          revokeFence: true,
        };
      });
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: operationId,
      operationId,
      operation: options.operation,
      run: {
        next: run,
        expected: {
          exists: true,
          version: targetRun.version ?? 0,
          status: targetRun.status,
        },
      },
      affectedJobs,
    });
    if (committed.outcome !== 'applied' || !committed.run) {
      this.ctx.refreshRuns();
      this.ctx.refreshWorkflowJobs();
      const currentRun = this.ctx.getPersistedRun(targetRun.id);
      const alreadyTerminal = Boolean(currentRun && isTerminalRunStatus(currentRun.status));
      return {
        ok: false,
        outcome: alreadyTerminal ? 'already_terminal' : 'conflict',
        run: currentRun,
        replies: [],
        workflowJobs: [],
        abortedExecutions: 0,
        error: alreadyTerminal
          ? `Run ${targetRun.id} is already terminal with status ${currentRun?.status}.`
          : `Cancellation conflict for run ${targetRun.id}; refreshed authority was retained.`,
      };
    }

    const abortedExecutions = this.abortWorkflowExecutions(targetRun.id, reason || run.summary);
    return {
      ok: true,
      outcome: 'cancelled',
      run: committed.run,
      replies: this.buildReplies(committed.run, committed.run.summary, now),
      workflowJobs: committed.jobs,
      abortedExecutions,
      error: null,
    };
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
    const jobsByRun = new Map<string, UniversalAgentWorkflowJob[]>();
    for (const job of jobs) {
      const grouped = jobsByRun.get(job.runId) || [];
      grouped.push(job);
      jobsByRun.set(job.runId, grouped);
    }
    const results: UniversalAgentRunResult[] = [];

    for (const [runId, claimedJobs] of jobsByRun) {
      const run = this.ctx.getPersistedRun(runId);
      if (!run) {
        this.failOrphanedWorkflowJobs(claimedJobs);
        continue;
      }

      const job = structuredClone(claimedJobs[0]);
      const executionRun = structuredClone(run);
      const result = await this.executeWorkflowJob(
        job,
        executionRun,
        job.request || this.buildRequestFromRun(executionRun),
        options,
      );
      results.push(result);
    }

    return results;
  }

  private failOrphanedWorkflowJobs(claimedJobs: UniversalAgentWorkflowJob[]): void {
    const anchor = structuredClone(claimedJobs[0]);
    const anchorClaim = this.ensureWorkflowClaim(anchor);
    if (!anchorClaim) {
      return;
    }
    const siblings = this.retainWorkflowSiblings(anchor);
    if (!siblings) {
      return;
    }
    const failedAt = this.ctx.nowIso();
    const message = 'Original run not found to process the durable queue.';
    const operationId = `workflow.orphaned:${anchor.id}:${anchor.attempts}`;
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: `${operationId}:${anchorClaim.fencingToken}`,
      operationId,
      operation: 'workflow_orphaned',
      run: { next: null, expected: { exists: false } },
      affectedJobs: [anchor, ...siblings].map((job, index) => {
        const expected = index === 0
          ? {
              exists: true as const,
              version: job.version ?? 0,
              status: 'running' as const,
              leaseOwner: anchorClaim.owner,
              fencingToken: anchorClaim.fencingToken,
            }
          : this.workflowJobExpectation(job);
        const status = index === 0 ? 'failed' : 'cancelled';
        job.status = status;
        job.lastError = message;
        job.updatedAt = failedAt;
        job.failedAt = status === 'failed' ? failedAt : null;
        job.cancelledAt = status === 'cancelled' ? failedAt : null;
        job.completedAt = null;
        job.nextRunAt = null;
        job.resultRunStatus = status;
        this.clearWorkflowLease(job);
        return { next: job, expected, revokeFence: true };
      }),
    });
    if (committed.outcome !== 'applied') {
      this.ctx.refreshWorkflowJobs();
    }
  }

  public heartbeatWorkflowJob(
    jobId: string,
    fencingToken = this.ctx.workflowJobs.get(jobId)?.fencingToken,
  ): UniversalAgentWorkflowJob | null {
    const job = this.ctx.workflowJobs.get(jobId) || this.ctx.workflowQueueStore.getJob(jobId);
    const run = job ? this.ctx.getPersistedRun(job.runId) : null;
    if (!job || !run || isTerminalRunStatus(run.status)) {
      return null;
    }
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
    const siblings = this.retainWorkflowSiblings(job);
    if (!siblings) {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    const persistedRun = this.ctx.getPersistedRun(run.id);
    if (!persistedRun) {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    Object.assign(run, persistedRun);
    if (isTerminalRunStatus(run.status)) {
      return this.cancelWorkflowGroupForTerminalRun(run, job, siblings);
    }
    if (!this.markWorkflowExecutionStarted(job, run, claim, siblings)) {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    const runExpectation: WorkflowRunExpectation = {
      version: run.version ?? 0,
      status: run.status,
    };

    const fence = this.startWorkflowExecutionFence(run.id, [job, ...siblings], claim, options.signal);
    try {
      if (fence.lost() || !this.isCurrentWorkflowRunExecution(run)) {
        return this.ignoreStaleWorkflowCompletion(job, run);
      }
      const result = await this.ctx.runService.resumeApprovedRun(run, request, {
        ...options,
        signal: fence.signal,
        authority: {
          revalidate: async (currentRun) => {
            if (!this.isCurrentWorkflowEffectAuthority(currentRun, [job, ...siblings], claim)) {
              return false;
            }
            return options.authority ? options.authority.revalidate(currentRun) : true;
          },
        },
      });
      if (fence.lost()) {
        return this.ignoreStaleWorkflowCompletion(job, run);
      }
      return this.finishWorkflowExecution(job, siblings, run, result, claim, runExpectation);
    } catch (error: unknown) {
      if (fence.lost()) {
        return this.ignoreStaleWorkflowCompletion(job, run);
      }
      return this.failWorkflowExecution(job, siblings, run, error, claim, runExpectation);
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

  private retainWorkflowSiblings(
    job: UniversalAgentWorkflowJob,
  ): UniversalAgentWorkflowJob[] | null {
    const siblings: UniversalAgentWorkflowJob[] = [];
    const candidates = this.listAllWorkflowJobs()
      .filter((candidate) => candidate.runId === job.runId && candidate.id !== job.id)
      .sort((left, right) => left.id.localeCompare(right.id));
    for (const candidate of candidates) {
      if (isTerminalWorkflowStatus(candidate)) {
        continue;
      }
      const sibling = structuredClone(candidate);
      if (sibling.status === 'queued' && !this.ensureWorkflowClaim(sibling)) {
        return null;
      }
      if (sibling.status === 'running' && !this.isCurrentWorkflowClaim(sibling)) {
        return null;
      }
      siblings.push(sibling);
    }
    return siblings;
  }

  private isCurrentWorkflowRunExecution(run: UniversalAgentRun): boolean {
    const persisted = this.ctx.getPersistedRun(run.id);
    return Boolean(
      persisted
      && !isTerminalRunStatus(persisted.status)
      && persisted.version === run.version,
    );
  }

  private isCurrentWorkflowEffectAuthority(
    run: UniversalAgentRun,
    jobs: UniversalAgentWorkflowJob[],
    claim: WorkflowClaim,
  ): boolean {
    if (!this.isCurrentWorkflowRunExecution(run)) {
      return false;
    }
    return jobs.every((job) => {
      const persisted = this.ctx.workflowQueueStore.getJob(job.id);
      return Boolean(
        persisted
        && persisted.version === job.version
        && persisted.status === job.status
        && persisted.leaseOwner === claim.owner
        && persisted.fencingToken === job.fencingToken,
      );
    });
  }

  private cancelWorkflowGroupForTerminalRun(
    run: UniversalAgentRun,
    job: UniversalAgentWorkflowJob,
    siblings: UniversalAgentWorkflowJob[],
  ): UniversalAgentRunResult {
    const operationId = `workflow.terminal-cleanup:${run.id}:${job.id}:${job.attempts}`;
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: `${operationId}:${job.fencingToken ?? 0}`,
      operationId,
      operation: 'run_reconciled',
      run: {
        next: null,
        expected: {
          exists: true,
          version: run.version ?? 0,
          status: run.status,
        },
      },
      affectedJobs: [job, ...siblings].map((affectedJob) => ({
        next: this.buildReconciledTerminalJob(affectedJob, 'cancelled'),
        expected: this.workflowJobExpectation(affectedJob),
        revokeFence: true,
      })),
    });
    if (committed.outcome !== 'applied') {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    return { ok: false, run: committed.run || run, replies: [] };
  }

  private workflowJobExpectation(
    job: UniversalAgentWorkflowJob,
  ): AgentRunWorkflowCommitRequest['affectedJobs'][number]['expected'] {
    return {
      exists: true,
      version: job.version ?? 0,
      status: job.status,
      leaseOwner: job.leaseOwner ?? null,
      fencingToken: job.fencingToken ?? 0,
    };
  }

  private markWorkflowExecutionStarted(
    job: UniversalAgentWorkflowJob,
    run: UniversalAgentRun,
    claim: WorkflowClaim,
    siblings: UniversalAgentWorkflowJob[],
  ): boolean {
    const startedAt = this.ctx.nowIso();
    const runExpectation: WorkflowRunExpectation = {
      version: run.version ?? 0,
      status: run.status,
    };
    const operationId = `workflow.started:${job.id}:${job.attempts}`;
    job.updatedAt = startedAt;
    job.lastError = null;
    job.metadata = {
      ...(job.metadata || {}),
      startedAt,
      startedBy: claim.owner,
    };
    run.updatedAt = startedAt;
    run.metadata = {
      ...(run.metadata || {}),
      durableWorkflowExecution: {
        operationId,
        jobId: job.id,
        leaseOwner: claim.owner,
        fencingToken: claim.fencingToken,
      },
    };
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: `${operationId}:${claim.fencingToken}`,
      operationId,
      operation: 'workflow_started',
      run: {
        next: run,
        expected: { exists: true, ...runExpectation },
      },
      affectedJobs: [job, ...siblings].map((affectedJob) => ({
        next: affectedJob,
        expected: this.workflowJobExpectation(affectedJob),
      })),
    });
    return committed.outcome === 'applied';
  }

  private abortWorkflowExecutions(runId: string, reason: string): number {
    const controllers = this.executionControllers.get(runId);
    if (!controllers) {
      return 0;
    }
    let aborted = 0;
    for (const controller of controllers) {
      if (!controller.signal.aborted) {
        controller.abort(new Error(reason));
        aborted += 1;
      }
    }
    return aborted;
  }

  public registerExecutionController(runId: string, controller: AbortController): void {
    const controllers = this.executionControllers.get(runId) || new Set<AbortController>();
    controllers.add(controller);
    this.executionControllers.set(runId, controllers);
  }

  public unregisterExecutionController(runId: string, controller: AbortController): void {
    const controllers = this.executionControllers.get(runId);
    if (!controllers) {
      return;
    }
    controllers.delete(controller);
    if (controllers.size === 0) {
      this.executionControllers.delete(runId);
    }
  }

  private startWorkflowExecutionFence(
    runId: string,
    jobs: UniversalAgentWorkflowJob[],
    claim: WorkflowClaim,
    parentSignal?: AbortSignal | null,
  ): WorkflowExecutionFence {
    const controller = new AbortController();
    this.registerExecutionController(runId, controller);
    let lost = false;
    const abortFromParent = () => {
      lost = true;
      controller.abort();
    };
    if (parentSignal?.aborted) {
      abortFromParent();
    } else {
      parentSignal?.addEventListener('abort', abortFromParent, { once: true });
    }

    const renew = () => {
      const persistedRun = this.ctx.getPersistedRun(runId);
      if (!persistedRun || isTerminalRunStatus(persistedRun.status)) {
        lost = true;
        controller.abort();
        return;
      }
      for (const job of jobs) {
        if (job.status !== 'running' || job.leaseOwner !== claim.owner) {
          continue;
        }
        const heartbeat = this.heartbeatWorkflowJob(job.id, job.fencingToken);
        if (!heartbeat) {
          lost = true;
          controller.abort();
          return;
        }
        Object.assign(job, heartbeat);
      }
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
        this.unregisterExecutionController(runId, controller);
      },
    };
  }

  private finishWorkflowExecution(
    job: UniversalAgentWorkflowJob,
    siblings: UniversalAgentWorkflowJob[],
    run: UniversalAgentRun,
    result: UniversalAgentRunResult,
    claim: WorkflowClaim,
    runExpectation: WorkflowRunExpectation,
  ): UniversalAgentRunResult {
    const jobExpectation = {
      exists: true as const,
      version: job.version ?? 0,
      status: 'running' as const,
      leaseOwner: claim.owner,
      fencingToken: claim.fencingToken,
    };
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
    const operation = job.status === 'completed'
      ? 'workflow_completed'
      : job.status === 'queued'
        ? 'workflow_retry'
        : 'workflow_failed';
    const operationId = `${operation}:${job.id}:${job.attempts}`;
    this.clearDurableWorkflowExecution(result.run);
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: `${operationId}:${claim.fencingToken}`,
      operationId,
      operation,
      run: {
        next: result.run,
        expected: { exists: true, ...runExpectation },
      },
      affectedJobs: [
        {
          next: job,
          expected: jobExpectation,
          revokeFence: job.status !== 'queued',
        },
        ...this.buildCancelledSiblingTransitions(siblings, job.id, finishedAt),
      ],
    });
    if (committed.outcome !== 'applied') {
      return this.ignoreStaleWorkflowCompletion(job, result.run);
    }
    return result;
  }

  private failWorkflowExecution(
    job: UniversalAgentWorkflowJob,
    siblings: UniversalAgentWorkflowJob[],
    run: UniversalAgentRun,
    error: unknown,
    claim: WorkflowClaim,
    runExpectation: WorkflowRunExpectation,
  ): UniversalAgentRunResult {
    const jobExpectation = {
      exists: true as const,
      version: job.version ?? 0,
      status: 'running' as const,
      leaseOwner: claim.owner,
      fencingToken: claim.fencingToken,
    };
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
    const operation = retryScheduled ? 'workflow_retry' : 'workflow_failed';
    const operationId = `${operation}:${job.id}:${job.attempts}`;
    this.clearDurableWorkflowExecution(run);
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: `${operationId}:${claim.fencingToken}`,
      operationId,
      operation,
      run: {
        next: run,
        expected: { exists: true, ...runExpectation },
      },
      affectedJobs: [
        {
          next: job,
          expected: jobExpectation,
          revokeFence: !retryScheduled,
        },
        ...this.buildCancelledSiblingTransitions(siblings, job.id, failedAt),
      ],
    });
    if (committed.outcome !== 'applied') {
      return this.ignoreStaleWorkflowCompletion(job, run);
    }
    return {
      ok: false,
      run,
      replies: this.buildReplies(run, message, failedAt),
    };
  }

  private buildCancelledSiblingTransitions(
    siblings: UniversalAgentWorkflowJob[],
    authoritativeJobId: string,
    cancelledAt: string,
  ): AgentRunWorkflowCommitRequest['affectedJobs'] {
    return siblings.map((sibling) => {
      const next = structuredClone(sibling);
      next.status = 'cancelled';
      next.resultRunStatus = 'cancelled';
      next.cancelledAt = cancelledAt;
      next.completedAt = null;
      next.failedAt = null;
      next.nextRunAt = null;
      next.updatedAt = cancelledAt;
      next.metadata = {
        ...(sibling.metadata || {}),
        supersededByWorkflowJobId: authoritativeJobId,
      };
      this.clearWorkflowLease(next);
      return {
        next,
        expected: this.workflowJobExpectation(sibling),
        revokeFence: true,
      };
    });
  }

  private clearDurableWorkflowExecution(run: UniversalAgentRun): void {
    if (!run.metadata || !('durableWorkflowExecution' in run.metadata)) {
      return;
    }
    const metadata = { ...run.metadata };
    delete metadata.durableWorkflowExecution;
    run.metadata = metadata;
  }

  private listAllWorkflowJobs(): UniversalAgentWorkflowJob[] {
    const jobs: UniversalAgentWorkflowJob[] = [];
    let cursor: { updatedAt: string; id: string } | undefined;
    let page: UniversalAgentWorkflowJob[];
    do {
      page = this.ctx.workflowQueueStore.listJobs({ limit: 200, cursor });
      jobs.push(...page);
      const last = page[page.length - 1];
      cursor = last ? { updatedAt: last.updatedAt, id: last.id } : cursor;
    } while (page.length === 200);
    return jobs;
  }

  private reconcileTerminalRun(
    run: UniversalAgentRun,
    latest: UniversalAgentWorkflowJob,
    jobs: UniversalAgentWorkflowJob[],
  ): void {
    const hasTerminalConflict = isTerminalWorkflowStatus(latest)
      && latest.status !== run.status
      && !isReconciliationCreatedCancellation(latest);
    if (hasTerminalConflict) {
      const conflictRun: UniversalAgentRun = {
        ...structuredClone(run),
        status: latest.status,
      };
      this.commitReconciliation(run, latest, conflictRun, [{
        next: structuredClone(latest),
        expected: this.workflowJobExpectation(latest),
      }], 'terminal-conflict');
    }

    const activeJobs = jobs.filter((job) => !isTerminalWorkflowStatus(job));
    if (activeJobs.length === 0) {
      return;
    }
    const terminalRunStatus: 'completed' | 'failed' | 'cancelled' =
      run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled'
        ? run.status
        : 'cancelled';
    const affectedJobs = activeJobs.map((job) => {
      const status = !hasTerminalConflict && job.id === latest.id ? terminalRunStatus : 'cancelled';
      return {
        next: this.buildReconciledTerminalJob(job, status),
        expected: this.workflowJobExpectation(job),
        revokeFence: true,
      };
    });
    const cleanupAnchor = activeJobs.find((job) => job.id === latest.id) || activeJobs[0];
    this.commitReconciliation(run, cleanupAnchor, null, affectedJobs, 'terminal-cleanup');
  }

  private reconcileTerminalJob(
    run: UniversalAgentRun,
    latest: UniversalAgentWorkflowJob,
    jobs: UniversalAgentWorkflowJob[],
  ): void {
    const now = this.ctx.nowIso();
    const status = latest.status;
    const summary = status === 'failed'
      ? normalizeText(latest.lastError, 'Durable workflow failure recovered after an interrupted persistence transition.')
      : status === 'cancelled'
        ? 'Durable workflow cancellation recovered after an interrupted persistence transition.'
        : 'Durable workflow completion recovered after an interrupted persistence transition.';
    const nextRun: UniversalAgentRun = {
      ...structuredClone(run),
      status,
      summary,
      updatedAt: now,
      events: [
        ...structuredClone(run.events),
        {
          id: `${latest.id}:reconciled:${latest.version ?? 0}`,
          runId: run.id,
          kind: 'status',
          title: 'Durable workflow state reconciled',
          detail: summary,
          status: status === 'failed' ? 'failed' : 'done',
          createdAt: now,
          metadata: {
            workflowJobId: latest.id,
            reconciliation: 'terminal-job',
          },
        },
      ],
    };
    const affectedJobs: AgentRunWorkflowCommitRequest['affectedJobs'] = [{
      next: { ...structuredClone(latest), resultRunStatus: status },
      expected: this.workflowJobExpectation(latest),
    }];
    for (const job of jobs.slice(1)) {
      if (!isTerminalWorkflowStatus(job)) {
        affectedJobs.push({
          next: this.buildReconciledTerminalJob(job, 'cancelled'),
          expected: this.workflowJobExpectation(job),
          revokeFence: true,
        });
      }
    }
    this.commitReconciliation(run, latest, nextRun, affectedJobs);
  }

  private reconcileApprovalSplit(run: UniversalAgentRun, latest: UniversalAgentWorkflowJob): void {
    const approval = run.approvals.find((candidate) => candidate.id === latest.approvalId);
    if (approval?.status !== 'approved') {
      return;
    }
    const now = this.ctx.nowIso();
    if (run.status === 'queued' && latest.status === 'waiting_approval') {
      this.commitReconciliation(run, latest, null, [{
        next: {
          ...structuredClone(latest),
          status: 'queued',
          resultRunStatus: 'queued',
          nextRunAt: latest.nextRunAt || now,
          updatedAt: now,
        },
        expected: this.workflowJobExpectation(latest),
      }]);
      return;
    }
    if (run.status !== 'waiting_approval' || !['queued', 'running'].includes(latest.status)) {
      return;
    }
    const requeueExpiredLease = latest.status === 'running';
    if (requeueExpiredLease && hasLiveWorkflowLease(latest, now)) {
      return;
    }
    const nextRun: UniversalAgentRun = {
      ...structuredClone(run),
      status: 'queued',
      summary: 'Approved durable execution state recovered after an interrupted persistence transition.',
      updatedAt: now,
      events: [
        ...structuredClone(run.events),
        {
          id: `${latest.id}:approval-reconciled:${latest.version ?? 0}`,
          runId: run.id,
          kind: 'status',
          title: 'Approved workflow state reconciled',
          detail: requeueExpiredLease
            ? 'The expired workflow lease was requeued with its previous fence revoked.'
            : 'The approved workflow job remained authoritative while the run state was repaired.',
          status: 'done',
          createdAt: now,
          metadata: {
            workflowJobId: latest.id,
            reconciliation: requeueExpiredLease ? 'approval-lease-requeue' : 'approval-split',
          },
        },
      ],
    };
    const nextJob = structuredClone(latest);
    if (requeueExpiredLease) {
      nextJob.status = 'queued';
      nextJob.resultRunStatus = 'queued';
      nextJob.nextRunAt = now;
      nextJob.updatedAt = now;
      nextJob.metadata = {
        ...(nextJob.metadata || {}),
        leaseRecoveredAt: now,
      };
      this.clearWorkflowLease(nextJob);
    }
    this.commitReconciliation(run, latest, nextRun, [{
      next: nextJob,
      expected: this.workflowJobExpectation(latest),
      revokeFence: requeueExpiredLease,
    }], requeueExpiredLease ? 'approval-lease-requeue' : 'approval-split');
  }

  private buildReconciledTerminalJob(
    job: UniversalAgentWorkflowJob,
    status: 'completed' | 'failed' | 'cancelled',
  ): UniversalAgentWorkflowJob {
    const now = this.ctx.nowIso();
    const next = {
      ...structuredClone(job),
      status,
      resultRunStatus: status,
      completedAt: status === 'completed' ? now : null,
      failedAt: status === 'failed' ? now : null,
      cancelledAt: status === 'cancelled' ? now : null,
      nextRunAt: null,
      updatedAt: now,
      metadata: {
        ...(job.metadata || {}),
        reconciledAt: now,
        reconciliation: 'legacy-split-state',
      },
    };
    this.clearWorkflowLease(next);
    return next;
  }

  private commitReconciliation(
    run: UniversalAgentRun,
    anchor: UniversalAgentWorkflowJob,
    nextRun: UniversalAgentRun | null,
    affectedJobs: AgentRunWorkflowCommitRequest['affectedJobs'],
    purpose = 'state-repair',
  ): void {
    const operationId = `workflow.reconciled:${purpose}:${run.id}:${anchor.id}:${run.version ?? 0}:${anchor.version ?? 0}`;
    const committed = this.ctx.commitRunAndJobs({
      receiptKey: `${operationId}:${nextRun?.status || run.status}`,
      operationId,
      operation: 'run_reconciled',
      run: {
        next: nextRun,
        expected: {
          exists: true,
          version: run.version ?? 0,
          status: run.status,
        },
      },
      affectedJobs,
    });
    if (committed.outcome !== 'applied') {
      this.ctx.refreshRuns();
      this.ctx.refreshWorkflowJobs();
    }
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
      const updated = structuredClone(existing);
      updated.request = this.serializeRequestForWorkflow(request, run);
      updated.status = status;
      updated.updatedAt = now;
      updated.maxAttempts = Math.max(1, updated.maxAttempts || this.ctx.workflowMaxAttempts);
      if (status === 'queued') {
        updated.nextRunAt = updated.nextRunAt || now;
      }
      return updated;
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
    if ('toolRuntime' in override) {
      merged.toolRuntime = override.toolRuntime;
    }
    if ('signal' in override) {
      merged.signal = override.signal;
    }
    if ('authority' in override) {
      merged.authority = override.authority;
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
