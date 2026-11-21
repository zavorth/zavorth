/**
 * External Agent Invocation Queue Adapter (PLANO-5 L3).
 *
 * Bridges asynchronous external agent process invocations into the durable
 * SQLite workflow queue (AgentWorkflowQueueStore). Tracks invocation lifecycle,
 * lease ownership, heartbeats, and liveness signals.
 *
 * Strictly typed (Zero any) and EN-First.
 */

import type {
  AgentWorkflowQueueStore,
  AgentWorkflowQueueHeartbeatOptions,
} from '../../../domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';
import type {
  UniversalAgentWorkflowJob,
  UniversalAgentRequest,
} from '../../../domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';
import type {
  ExternalAgentInvocationState,
  ExternalAgentLivenessRecord,
} from '../../../domain/ecosystem/domain/external-agents/ExternalAgentInvocationState.js';

export interface ExternalAgentInvocationQueueAdapterRuntime {
  now?: () => string;
}

export interface ExternalAgentInvocationClaim {
  workerId: string;
  fencingToken: number;
}

export interface ExternalAgentInvocationClaimOptions {
  workerId: string;
  leaseMs: number;
}

export class ExternalAgentInvocationQueueAdapter {
  private readonly store: AgentWorkflowQueueStore;
  private readonly now: () => string;

  constructor(
    store: AgentWorkflowQueueStore,
    runtime: ExternalAgentInvocationQueueAdapterRuntime = {},
  ) {
    this.store = store;
    this.now = runtime.now ?? (() => new Date().toISOString());
  }

  public enqueueInvocation(
    state: ExternalAgentInvocationState,
    request?: Partial<UniversalAgentRequest>,
    claimOptions?: ExternalAgentInvocationClaimOptions,
  ): UniversalAgentWorkflowJob {
    let job = this.store.getJob(state.invocationId);
    if (!job) {
      const nowIso = this.now();
      const candidate: UniversalAgentWorkflowJob = {
        id: state.invocationId,
        kind: 'external_agent_invocation',
        runId: state.invocationId,
        approvalId: `ext-approval-${state.invocationId}`,
        request: {
          userId: request?.userId || 'operator',
          channel: request?.channel || 'unknown',
          text: request?.text || `External agent invocation ${state.profileId}`,
          workspace: request?.workspace || null,
          metadata: {
            profileId: state.profileId,
            invocationId: state.invocationId,
            ...(request?.metadata || {}),
          },
        },
        status: 'queued',
        createdAt: state.startedAt || nowIso,
        updatedAt: nowIso,
        attempts: 0,
        maxAttempts: 1,
        leaseOwner: null,
        leaseExpiresAt: null,
        lockedAt: null,
        heartbeatAt: null,
        nextRunAt: nowIso,
        backoffMs: 1000,
        completedAt: null,
        failedAt: null,
        cancelledAt: null,
        lastError: null,
        resultRunStatus: 'queued',
        metadata: {
          profileId: state.profileId,
          invocationId: state.invocationId,
          lastSignal: state.lastSignal,
          heartbeatMisses: state.heartbeatMisses,
          stdoutTail: state.stdoutTail,
          stderrTail: state.stderrTail,
          recentSignals: state.recentSignals || [],
        },
      };
      job = this.store.createJobIfAbsent(candidate) || this.store.getJob(state.invocationId);
      if (!job) {
        throw new Error(`Could not enqueue external agent invocation ${state.invocationId}.`);
      }
    }
    if (job.kind !== 'external_agent_invocation') {
      throw new Error(`Workflow job ${state.invocationId} belongs to another consumer kind.`);
    }

    if (!claimOptions) {
      return job;
    }
    const [claimed] = this.store.claimQueuedJobs({
      jobId: job.id,
      kind: 'external_agent_invocation',
      workerId: claimOptions.workerId,
      now: this.now(),
      leaseMs: claimOptions.leaseMs,
      limit: 1,
    });
    if (!claimed || typeof claimed.fencingToken !== 'number') {
      throw new Error(`Could not claim external agent invocation ${state.invocationId}.`);
    }
    return claimed;
  }

  public heartbeatInvocation(
    jobId: string,
    claim: ExternalAgentInvocationClaim,
    leaseMs: number,
    liveness?: ExternalAgentLivenessRecord,
  ): UniversalAgentWorkflowJob | null {
    const nowIso = this.now();
    const options: AgentWorkflowQueueHeartbeatOptions = {
      jobId,
      workerId: claim.workerId,
      fencingToken: claim.fencingToken,
      now: nowIso,
      leaseMs,
    };
    const job = this.store.heartbeatJob(options);
    if (!job) {
      return null;
    }

    if (liveness) {
      const recent = Array.isArray(job.metadata?.recentSignals)
        ? [...job.metadata.recentSignals, liveness].slice(-10)
        : [liveness];
      const updated: UniversalAgentWorkflowJob = {
        ...job,
        updatedAt: nowIso,
        metadata: {
          ...(job.metadata || {}),
          lastSignal: liveness.signal,
          lastSignalAt: liveness.timestamp,
          recentSignals: recent,
        },
      };
      return this.store.upsertJob(updated, {
        expectedLeaseOwner: claim.workerId,
        expectedFencingToken: claim.fencingToken,
        expectedVersion: job.version,
      });
    }

    return job;
  }

  public completeInvocation(
    jobId: string,
    claim: ExternalAgentInvocationClaim,
    exitCode: number | null = 0,
    stdoutTail?: string,
    stderrTail?: string,
  ): UniversalAgentWorkflowJob | null {
    const existing = this.store.getJob(jobId);
    if (!existing) {
      return null;
    }

    const nowIso = this.now();
    const updated: UniversalAgentWorkflowJob = {
      ...existing,
      status: 'completed',
      updatedAt: nowIso,
      completedAt: nowIso,
      nextRunAt: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      lockedAt: null,
      heartbeatAt: null,
      resultRunStatus: 'completed',
      metadata: {
        ...(existing.metadata || {}),
        exitCode,
        stdoutTail: stdoutTail ?? existing.metadata?.stdoutTail ?? '',
        stderrTail: stderrTail ?? existing.metadata?.stderrTail ?? '',
        completedAt: nowIso,
      },
    };
    return this.store.upsertJob(updated, {
      expectedLeaseOwner: claim.workerId,
      expectedFencingToken: claim.fencingToken,
      expectedVersion: existing.version,
    });
  }

  public failInvocation(
    jobId: string,
    claim: ExternalAgentInvocationClaim,
    status: 'failed' | 'timeout-heartbeat' | 'cancelled',
    reason: string,
    stdoutTail?: string,
    stderrTail?: string,
  ): UniversalAgentWorkflowJob | null {
    const existing = this.store.getJob(jobId);
    if (!existing) {
      return null;
    }

    const nowIso = this.now();
    const mappedStatus = status === 'cancelled' ? 'cancelled' : 'failed';
    const updated: UniversalAgentWorkflowJob = {
      ...existing,
      status: mappedStatus,
      updatedAt: nowIso,
      failedAt: nowIso,
      cancelledAt: status === 'cancelled' ? nowIso : existing.cancelledAt,
      nextRunAt: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      lockedAt: null,
      heartbeatAt: null,
      lastError: reason,
      resultRunStatus: mappedStatus,
      metadata: {
        ...(existing.metadata || {}),
        detailedStatus: status,
        terminationReason: reason,
        stdoutTail: stdoutTail ?? existing.metadata?.stdoutTail ?? '',
        stderrTail: stderrTail ?? existing.metadata?.stderrTail ?? '',
        failedAt: nowIso,
      },
    };
    return this.store.upsertJob(updated, {
      expectedLeaseOwner: claim.workerId,
      expectedFencingToken: claim.fencingToken,
      expectedVersion: existing.version,
    });
  }

  public getInvocation(jobId: string): UniversalAgentWorkflowJob | null {
    return this.store.getJob(jobId);
  }
}
