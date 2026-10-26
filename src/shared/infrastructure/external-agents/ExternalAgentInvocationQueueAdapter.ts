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
  ): UniversalAgentWorkflowJob {
    const nowIso = this.now();
    const job: UniversalAgentWorkflowJob = {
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
      status: state.status === 'queued' ? 'queued' : 'running',
      createdAt: state.startedAt || nowIso,
      updatedAt: nowIso,
      attempts: 0,
      maxAttempts: 1,
      leaseOwner: null,
      leaseExpiresAt: null,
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

    const upserted = this.store.upsertJob(job);
    return upserted || job;
  }

  public heartbeatInvocation(
    jobId: string,
    workerId: string,
    leaseMs: number,
    liveness?: ExternalAgentLivenessRecord,
  ): UniversalAgentWorkflowJob | null {
    const nowIso = this.now();
    const options: AgentWorkflowQueueHeartbeatOptions = {
      jobId,
      workerId,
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
      return this.store.upsertJob(updated, { expectedLeaseOwner: workerId });
    }

    return job;
  }

  public completeInvocation(
    jobId: string,
    exitCode: number | null = 0,
    stdoutTail?: string,
    stderrTail?: string,
  ): UniversalAgentWorkflowJob | null {
    const jobs = this.store.listJobs();
    const existing = jobs.find((j) => j.id === jobId);
    if (!existing) {
      return null;
    }

    const nowIso = this.now();
    const updated: UniversalAgentWorkflowJob = {
      ...existing,
      status: 'completed',
      updatedAt: nowIso,
      metadata: {
        ...(existing.metadata || {}),
        exitCode,
        stdoutTail: stdoutTail ?? existing.metadata?.stdoutTail ?? '',
        stderrTail: stderrTail ?? existing.metadata?.stderrTail ?? '',
        completedAt: nowIso,
      },
    };
    return this.store.upsertJob(updated);
  }

  public failInvocation(
    jobId: string,
    status: 'failed' | 'timeout-heartbeat' | 'cancelled',
    reason: string,
    stdoutTail?: string,
    stderrTail?: string,
  ): UniversalAgentWorkflowJob | null {
    const jobs = this.store.listJobs();
    const existing = jobs.find((j) => j.id === jobId);
    if (!existing) {
      return null;
    }

    const nowIso = this.now();
    const mappedStatus = status === 'cancelled' ? 'cancelled' : 'failed';
    const updated: UniversalAgentWorkflowJob = {
      ...existing,
      status: mappedStatus,
      updatedAt: nowIso,
      lastError: reason,
      metadata: {
        ...(existing.metadata || {}),
        detailedStatus: status,
        terminationReason: reason,
        stdoutTail: stdoutTail ?? existing.metadata?.stdoutTail ?? '',
        stderrTail: stderrTail ?? existing.metadata?.stderrTail ?? '',
        failedAt: nowIso,
      },
    };
    return this.store.upsertJob(updated);
  }

  public getInvocation(jobId: string): UniversalAgentWorkflowJob | null {
    const jobs = this.store.listJobs();
    return jobs.find((j) => j.id === jobId) || null;
  }
}
