import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import {
  normalizeAgentWorkflowJobKind,
  type UniversalAgentRun,
  type UniversalAgentRunStatus,
  type UniversalAgentWorkflowJob,
  type UniversalAgentWorkflowJobKind,
  type UniversalAgentWorkflowJobStatus,
} from './UniversalAgentRuntimeTypes.js';
import {
  getAgentRunVersion,
  MemoryAgentRunStore,
  type AgentRunStore,
} from './flows/AgentRunStore.js';
export type AgentWorkflowQueueAdapterKind =
  | 'memory'
  | 'json-local'
  | 'sqlite'
  | 'postgres'
  | 'redis'
  | 'vercel-queues'
  | 'custom';

export type AgentWorkflowQueueStoreCapabilities = {
  durable: boolean;
  localOnly: boolean;
  multiHostSafe: boolean;
  atomicClaim: boolean;
  lease: boolean;
  heartbeat: boolean;
  backoff: boolean;
  retry: boolean;
  fencing: boolean;
  optimisticConcurrency: boolean;
  atomicRunJobCommit: boolean;
};

export type AgentWorkflowQueueStoreDescriptor = {
  kind: AgentWorkflowQueueAdapterKind;
  label: string;
  version: 'agent-workflow-queue-store/v1';
  capabilities: AgentWorkflowQueueStoreCapabilities;
  location?: string;
  notes?: string[];
};

export type AgentWorkflowQueueCursor = {
  updatedAt: string;
  id: string;
};

export type AgentWorkflowQueueListOptions = {
  limit?: number;
  cursor?: AgentWorkflowQueueCursor;
};

export type AgentWorkflowQueueClaimOptions = {
  workerId: string;
  now: string;
  leaseMs: number;
  limit: number;
  jobId?: string;
  kind?: UniversalAgentWorkflowJobKind;
};

export type AgentWorkflowQueueHeartbeatOptions = {
  jobId: string;
  workerId: string;
  now: string;
  leaseMs: number;
  fencingToken?: number;
};

export type AgentWorkflowQueueReleaseExpiredOptions = {
  now: string;
  kind?: UniversalAgentWorkflowJobKind;
};

export type AgentWorkflowQueueUpsertOptions = {
  expectedLeaseOwner?: string | null;
  expectedFencingToken?: number;
  expectedVersion?: number;
};

export type AgentRunWorkflowOperation =
  | 'waiting_approval'
  | 'approval_queued'
  | 'approval_rejected'
  | 'workflow_started'
  | 'workflow_completed'
  | 'workflow_retry'
  | 'workflow_failed'
  | 'workflow_orphaned'
  | 'run_cancelled'
  | 'run_reconciled';

export type AgentRunWorkflowRunExpectation =
  | { exists: false }
  | {
      exists: true;
      version: number;
      status?: UniversalAgentRunStatus;
    };

export type AgentRunWorkflowJobExpectation =
  | { exists: false }
  | {
      exists: true;
      version: number;
      status?: UniversalAgentWorkflowJobStatus;
      leaseOwner?: string | null;
      fencingToken?: number;
    };

export type AgentRunWorkflowCommitRequest = {
  receiptKey: string;
  operationId: string;
  operation: AgentRunWorkflowOperation;
  run: {
    next: UniversalAgentRun | null;
    expected: AgentRunWorkflowRunExpectation;
  };
  affectedJobs: Array<{
    next: UniversalAgentWorkflowJob;
    expected: AgentRunWorkflowJobExpectation;
    revokeFence?: boolean;
  }>;
};

export type AgentRunWorkflowCommitResult = {
  outcome: 'applied' | 'stale' | 'duplicate';
  run: UniversalAgentRun | null;
  jobs: UniversalAgentWorkflowJob[];
};

export type AgentWorkflowQueueStore = {
  describe: () => AgentWorkflowQueueStoreDescriptor;
  listJobs: (options?: AgentWorkflowQueueListOptions) => UniversalAgentWorkflowJob[];
  getJob: (jobId: string) => UniversalAgentWorkflowJob | null;
  createJobIfAbsent: (job: UniversalAgentWorkflowJob) => UniversalAgentWorkflowJob | null;
  upsertJob: (job: UniversalAgentWorkflowJob, options?: AgentWorkflowQueueUpsertOptions) => UniversalAgentWorkflowJob | null;
  commitRunAndJobs?: (
    runStore: AgentRunStore,
    request: AgentRunWorkflowCommitRequest,
  ) => AgentRunWorkflowCommitResult;
  claimQueuedJobs: (options: AgentWorkflowQueueClaimOptions) => UniversalAgentWorkflowJob[];
  heartbeatJob: (options: AgentWorkflowQueueHeartbeatOptions) => UniversalAgentWorkflowJob | null;
  releaseExpiredLeases: (options: AgentWorkflowQueueReleaseExpiredOptions) => UniversalAgentWorkflowJob[];
  replaceJobs?: (jobs: UniversalAgentWorkflowJob[]) => void;
  loadJobs?: () => UniversalAgentWorkflowJob[];
  saveJobs?: (jobs: UniversalAgentWorkflowJob[]) => void;
};

function parseTime(value: unknown): number {
  const time = new Date(String(value || '')).getTime();
  return Number.isFinite(time) ? time : 0;
}

function addMs(value: string, ms: number): string {
  return new Date(parseTime(value) + Math.max(1, ms)).toISOString();
}

function isLeaseExpired(job: UniversalAgentWorkflowJob, now: string): boolean {
  return Boolean(job.leaseOwner) && parseTime(job.leaseExpiresAt) <= parseTime(now);
}

function isEligibleForClaim(job: UniversalAgentWorkflowJob, now: string): boolean {
  if (job.status !== 'queued') {
    return false;
  }
  if (job.nextRunAt && parseTime(job.nextRunAt) > parseTime(now)) {
    return false;
  }
  if (job.leaseOwner && !isLeaseExpired(job, now)) {
    return false;
  }
  return job.attempts < job.maxAttempts;
}

export function getAgentWorkflowJobVersion(job: UniversalAgentWorkflowJob): number {
  return Math.max(0, job.version ?? 0);
}

export function getAgentWorkflowJobFencingToken(job: UniversalAgentWorkflowJob): number {
  return Math.max(0, job.fencingToken ?? 0);
}

export function isTerminalAgentWorkflowJob(job: UniversalAgentWorkflowJob): boolean {
  return job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled';
}

export function releaseExpiredAgentWorkflowJobLease(job: UniversalAgentWorkflowJob, now: string): UniversalAgentWorkflowJob {
  if (isTerminalAgentWorkflowJob(job) || !isLeaseExpired(job, now)) {
    return job;
  }
  const attemptsExhausted = job.attempts >= job.maxAttempts;
  return {
    ...job,
    version: getAgentWorkflowJobVersion(job) + 1,
    fencingToken: getAgentWorkflowJobFencingToken(job),
    status: attemptsExhausted ? 'failed' : job.status === 'running' ? 'queued' : job.status,
    leaseOwner: null,
    leaseExpiresAt: null,
    lockedAt: null,
    heartbeatAt: null,
    nextRunAt: attemptsExhausted ? null : job.nextRunAt,
    failedAt: attemptsExhausted ? now : job.failedAt,
    resultRunStatus: attemptsExhausted ? 'failed' : job.resultRunStatus,
    lastError: attemptsExhausted ? 'Workflow job lease expired after its final attempt.' : job.lastError,
    updatedAt: now,
    metadata: {
      ...(job.metadata || {}),
      leaseRecoveredAt: now,
    },
  };
}

export function claimAgentWorkflowJob(
  job: UniversalAgentWorkflowJob,
  options: AgentWorkflowQueueClaimOptions,
): UniversalAgentWorkflowJob {
  return {
    ...job,
    version: getAgentWorkflowJobVersion(job) + 1,
    fencingToken: getAgentWorkflowJobFencingToken(job) + 1,
    status: 'running',
    attempts: job.attempts + 1,
    leaseOwner: options.workerId,
    leaseExpiresAt: addMs(options.now, options.leaseMs),
    lockedAt: options.now,
    heartbeatAt: options.now,
    updatedAt: options.now,
    lastError: null,
    metadata: {
      ...(job.metadata || {}),
      claimedAt: options.now,
      claimedBy: options.workerId,
    },
  };
}

function sortJobs(jobs: UniversalAgentWorkflowJob[]): UniversalAgentWorkflowJob[] {
  return [...jobs].sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || a.id.localeCompare(b.id),
  );
}

export function getAgentWorkflowJobCursor(
  job: UniversalAgentWorkflowJob,
): AgentWorkflowQueueCursor {
  return { updatedAt: job.updatedAt, id: job.id };
}

function isAfterCursor(
  job: UniversalAgentWorkflowJob,
  cursor?: AgentWorkflowQueueCursor,
): boolean {
  if (!cursor) {
    return true;
  }
  return job.updatedAt < cursor.updatedAt
    || (job.updatedAt === cursor.updatedAt && job.id > cursor.id);
}

export function matchesAgentWorkflowJobUpsertExpectations(
  job: UniversalAgentWorkflowJob,
  options: AgentWorkflowQueueUpsertOptions,
): boolean {
  if (options.expectedVersion !== undefined && getAgentWorkflowJobVersion(job) !== options.expectedVersion) {
    return false;
  }
  if (
    options.expectedLeaseOwner !== undefined
    && (job.leaseOwner ?? null) !== options.expectedLeaseOwner
  ) {
    return false;
  }
  return options.expectedFencingToken === undefined
    || getAgentWorkflowJobFencingToken(job) === options.expectedFencingToken;
}

export function hasSameAgentWorkflowJobData(current: UniversalAgentWorkflowJob, updated: UniversalAgentWorkflowJob): boolean {
  return JSON.stringify(current) === JSON.stringify({
    ...updated,
    version: getAgentWorkflowJobVersion(current),
    fencingToken: getAgentWorkflowJobFencingToken(current),
  });
}

function canonicalizeAgentRunWorkflowValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeAgentRunWorkflowValue);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalizeAgentRunWorkflowValue(entry)]),
    );
  }
  return value;
}

export function getAgentRunWorkflowRequestFingerprint(request: AgentRunWorkflowCommitRequest): string {
  const canonical = canonicalizeAgentRunWorkflowValue({
    operationId: request.operationId,
    operation: request.operation,
    run: request.run,
    affectedJobs: request.affectedJobs,
  });
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function getAgentRunWorkflowRunId(request: AgentRunWorkflowCommitRequest): string {
  if (!request.receiptKey.trim() || !request.operationId.trim()) {
    throw new Error('Atomic run/workflow commits require a receipt and operation.');
  }
  const runId = request.run.next?.id || request.affectedJobs[0]?.next.runId;
  if (!runId) {
    throw new Error('Atomic run/workflow commits require a run or at least one affected job.');
  }
  const jobIds = new Set<string>();
  for (const job of request.affectedJobs) {
    if (jobIds.has(job.next.id)) {
      throw new Error(`Atomic run/workflow commits cannot contain duplicate workflow job ${job.next.id}.`);
    }
    jobIds.add(job.next.id);
  }
  if (request.affectedJobs.some((job) => job.next.runId !== runId)) {
    throw new Error('Every affected workflow job must belong to the committed run.');
  }
  return runId;
}

export function findAgentRunWorkflowExpectationFailures(
  request: AgentRunWorkflowCommitRequest,
  currentRun: UniversalAgentRun | null,
  currentJobs: Array<UniversalAgentWorkflowJob | null>,
): string[] {
  const failures: string[] = [];
  const runExpectation = request.run.expected;
  if (!runExpectation.exists && currentRun) {
    failures.push(`Run ${currentRun.id} already exists.`);
  }
  if (runExpectation.exists) {
    if (!currentRun) {
      failures.push('The expected run does not exist.');
    } else {
      if (getAgentRunVersion(currentRun) !== runExpectation.version) {
        failures.push(`Run version ${runExpectation.version} does not match ${getAgentRunVersion(currentRun)}.`);
      }
      if (runExpectation.status && currentRun.status !== runExpectation.status) {
        failures.push(`Run status ${runExpectation.status} does not match ${currentRun.status}.`);
      }
    }
  }
  if (
    currentRun
    && request.run.next
    && ['completed', 'failed', 'cancelled'].includes(currentRun.status)
    && currentRun.status !== request.run.next.status
  ) {
    failures.push(`Run ${currentRun.id} is already terminal with status ${currentRun.status}.`);
  }
  request.affectedJobs.forEach((job, index) => {
    const current = currentJobs[index] || null;
    const expectation = job.expected;
    if (!expectation.exists) {
      if (current) {
        failures.push(`Workflow job ${current.id} already exists.`);
      }
      return;
    }
    if (!current) {
      failures.push(`Workflow job ${job.next.id} does not exist.`);
      return;
    }
    if (isTerminalAgentWorkflowJob(current) && current.status !== job.next.status) {
      failures.push(`Workflow job ${job.next.id} is already terminal with status ${current.status}.`);
    }
    if (getAgentWorkflowJobVersion(current) !== expectation.version) {
      failures.push(`Workflow job ${job.next.id} version ${expectation.version} does not match ${getAgentWorkflowJobVersion(current)}.`);
    }
    if (expectation.status && current.status !== expectation.status) {
      failures.push(`Workflow job ${job.next.id} status ${expectation.status} does not match ${current.status}.`);
    }
    if (expectation.leaseOwner !== undefined && (current.leaseOwner ?? null) !== expectation.leaseOwner) {
      failures.push(`Workflow job ${job.next.id} lease owner does not match.`);
    }
    if (
      expectation.fencingToken !== undefined
      && getAgentWorkflowJobFencingToken(current) !== expectation.fencingToken
    ) {
      failures.push(`Workflow job ${job.next.id} fencing token does not match.`);
    }
  });
  return failures;
}

export function getAgentRunWorkflowJobUpsertOptions(
  expectation: AgentRunWorkflowJobExpectation,
): AgentWorkflowQueueUpsertOptions {
  if (!expectation.exists) {
    return {};
  }
  return {
    expectedVersion: expectation.version,
    ...(expectation.leaseOwner !== undefined ? { expectedLeaseOwner: expectation.leaseOwner } : {}),
    ...(expectation.fencingToken !== undefined ? { expectedFencingToken: expectation.fencingToken } : {}),
  };
}

function updateJobInList(
  jobs: UniversalAgentWorkflowJob[],
  updatedJob: UniversalAgentWorkflowJob,
  options: AgentWorkflowQueueUpsertOptions = {},
  revokeFence = false,
): { jobs: UniversalAgentWorkflowJob[]; job: UniversalAgentWorkflowJob | null } {
  const index = jobs.findIndex((job) => job.id === updatedJob.id);
  if (index < 0) {
    if (
      options.expectedVersion !== undefined
      || options.expectedLeaseOwner !== undefined
      || options.expectedFencingToken !== undefined
    ) {
      return { jobs, job: null };
    }
    const inserted = {
      ...updatedJob,
      kind: normalizeAgentWorkflowJobKind(updatedJob.kind),
      version: getAgentWorkflowJobVersion(updatedJob),
      fencingToken: getAgentWorkflowJobFencingToken(updatedJob),
    };
    return { jobs: [...jobs, inserted], job: inserted };
  }

  const current = jobs[index];
  if (!matchesAgentWorkflowJobUpsertExpectations(current, options)) {
    return { jobs, job: null };
  }
  if (isTerminalAgentWorkflowJob(current) && current.status !== updatedJob.status) {
    return { jobs, job: null };
  }
  if (!revokeFence && (isTerminalAgentWorkflowJob(current) || hasSameAgentWorkflowJobData(current, updatedJob))) {
    return { jobs, job: current };
  }

  const persisted = {
    ...updatedJob,
    kind: normalizeAgentWorkflowJobKind(updatedJob.kind),
    version: getAgentWorkflowJobVersion(current) + 1,
    fencingToken: getAgentWorkflowJobFencingToken(current) + (revokeFence ? 1 : 0),
  };
  const nextJobs = [...jobs];
  nextJobs[index] = persisted;
  return { jobs: nextJobs, job: persisted };
}

function cloneMemoryWorkflowJob(job: UniversalAgentWorkflowJob): UniversalAgentWorkflowJob {
  return structuredClone(job);
}

type MemoryAgentRunWorkflowReceipt = {
  receiptKey: string;
  requestFingerprint: string;
  outcome: 'applied' | 'stale';
};

export class MemoryAgentWorkflowQueueStore implements AgentWorkflowQueueStore {
  private jobs: UniversalAgentWorkflowJob[] = [];
  private readonly transitionReceipts = new Map<string, MemoryAgentRunWorkflowReceipt>();

  public describe(): AgentWorkflowQueueStoreDescriptor {
    return {
      kind: 'memory',
      label: 'In-memory workflow queue',
      version: 'agent-workflow-queue-store/v1',
      capabilities: {
        durable: false,
        localOnly: true,
        multiHostSafe: false,
        atomicClaim: true,
        lease: true,
        heartbeat: true,
        backoff: true,
        retry: true,
        fencing: true,
        optimisticConcurrency: true,
        atomicRunJobCommit: true,
      },
      notes: [
        'Used for tests and ephemeral executions.',
        'Does not survive restart.',
      ],
    };
  }

  public listJobs(options: AgentWorkflowQueueListOptions = {}): UniversalAgentWorkflowJob[] {
    const limit = Math.max(1, options.limit || this.jobs.length || 1);
    return sortJobs(this.jobs)
      .filter((job) => isAfterCursor(job, options.cursor))
      .slice(0, limit)
      .map(cloneMemoryWorkflowJob);
  }

  public getJob(jobId: string): UniversalAgentWorkflowJob | null {
    const job = this.jobs.find((candidate) => candidate.id === jobId);
    return job ? cloneMemoryWorkflowJob(job) : null;
  }

  public createJobIfAbsent(job: UniversalAgentWorkflowJob): UniversalAgentWorkflowJob | null {
    if (this.jobs.some((candidate) => candidate.id === job.id)) {
      return null;
    }
    const created = {
      ...cloneMemoryWorkflowJob(job),
      kind: normalizeAgentWorkflowJobKind(job.kind),
      version: getAgentWorkflowJobVersion(job),
      fencingToken: getAgentWorkflowJobFencingToken(job),
    };
    this.jobs = [...this.jobs, created];
    return cloneMemoryWorkflowJob(created);
  }

  public loadJobs(): UniversalAgentWorkflowJob[] {
    return this.listJobs({ limit: this.jobs.length || 1 });
  }

  public replaceJobs(jobs: UniversalAgentWorkflowJob[]): void {
    this.jobs = jobs.map((job) => ({
      ...cloneMemoryWorkflowJob(job),
      kind: normalizeAgentWorkflowJobKind(job.kind),
      version: getAgentWorkflowJobVersion(job),
      fencingToken: getAgentWorkflowJobFencingToken(job),
    }));
  }

  public saveJobs(jobs: UniversalAgentWorkflowJob[]): void {
    this.replaceJobs(jobs);
  }

  public upsertJob(
    job: UniversalAgentWorkflowJob,
    options: AgentWorkflowQueueUpsertOptions = {},
    revokeFence = false,
  ): UniversalAgentWorkflowJob | null {
    const result = updateJobInList(this.jobs, cloneMemoryWorkflowJob(job), options, revokeFence);
    this.jobs = result.jobs;
    return result.job ? cloneMemoryWorkflowJob(result.job) : null;
  }

  public commitRunAndJobs(
    runStore: AgentRunStore,
    request: AgentRunWorkflowCommitRequest,
  ): AgentRunWorkflowCommitResult {
    if (!(runStore instanceof MemoryAgentRunStore)) {
      throw new Error('The in-memory atomic run/workflow commit requires MemoryAgentRunStore.');
    }
    const runId = getAgentRunWorkflowRunId(request);
    const requestFingerprint = getAgentRunWorkflowRequestFingerprint(request);
    const readCurrent = (): Omit<AgentRunWorkflowCommitResult, 'outcome'> => ({
      run: runStore.getRun(runId),
      jobs: request.affectedJobs
        .map((job) => this.getJob(job.next.id))
        .filter((job): job is UniversalAgentWorkflowJob => Boolean(job)),
    });
    const operationReceipt = this.transitionReceipts.get(request.operationId);
    const receiptKeyReceipt = Array.from(this.transitionReceipts.values())
      .find((receipt) => receipt.receiptKey === request.receiptKey);
    if (operationReceipt || receiptKeyReceipt) {
      if (
        !operationReceipt
        || receiptKeyReceipt !== operationReceipt
        || operationReceipt.receiptKey !== request.receiptKey
        || operationReceipt.requestFingerprint !== requestFingerprint
      ) {
        throw new Error(`Atomic run/workflow receipt identity collision for operation ${request.operationId}.`);
      }
      return { ...readCurrent(), outcome: operationReceipt.outcome };
    }

    const nextRun = request.run.next ? structuredClone(request.run.next) : null;
    const nextJobs = request.affectedJobs.map((job) => structuredClone(job.next));
    JSON.stringify(nextRun);
    JSON.stringify(nextJobs);
    const currentJobs = request.affectedJobs.map((job) => this.getJob(job.next.id));
    const failures = findAgentRunWorkflowExpectationFailures(request, runStore.getRun(runId), currentJobs);
    if (failures.length > 0) {
      this.transitionReceipts.set(request.operationId, {
        receiptKey: request.receiptKey,
        requestFingerprint,
        outcome: 'stale',
      });
      return { ...readCurrent(), outcome: 'stale' };
    }

    let stagedJobs = this.jobs;
    const stagedPersistedJobs: UniversalAgentWorkflowJob[] = [];
    for (const [index, job] of request.affectedJobs.entries()) {
      const staged = updateJobInList(
        stagedJobs,
        nextJobs[index],
        getAgentRunWorkflowJobUpsertOptions(job.expected),
        job.revokeFence,
      );
      if (!staged.job) {
        throw new Error(`Optimistic concurrency conflict while committing workflow job ${job.next.id}.`);
      }
      stagedJobs = staged.jobs;
      stagedPersistedJobs.push(staged.job);
    }
    const returnedJobs = stagedPersistedJobs.map(cloneMemoryWorkflowJob);

    let persistedRun = nextRun;
    if (nextRun) {
      persistedRun = runStore.upsertRun(nextRun, request.run.expected.exists
        ? { expectedVersion: request.run.expected.version }
        : {});
      if (!persistedRun) {
        throw new Error(`Optimistic concurrency conflict while committing agent run ${runId}.`);
      }
    }
    this.jobs = stagedJobs;
    this.transitionReceipts.set(request.operationId, {
      receiptKey: request.receiptKey,
      requestFingerprint,
      outcome: 'applied',
    });
    return { outcome: 'applied', run: persistedRun, jobs: returnedJobs };
  }

  public claimQueuedJobs(options: AgentWorkflowQueueClaimOptions): UniversalAgentWorkflowJob[] {
    this.jobs = this.jobs.map((job) =>
      options.kind && job.kind !== options.kind
        ? job
        : releaseExpiredAgentWorkflowJobLease(job, options.now),
    );
    const claimedIds = new Set(
      [...this.jobs]
        .filter((job) =>
          (!options.jobId || job.id === options.jobId)
          && (!options.kind || job.kind === options.kind)
          && isEligibleForClaim(job, options.now),
        )
        .sort((a, b) =>
          String(a.nextRunAt || a.updatedAt || '').localeCompare(String(b.nextRunAt || b.updatedAt || '')),
        )
        .slice(0, Math.max(1, options.limit))
        .map((job) => job.id),
    );
    const claimed: UniversalAgentWorkflowJob[] = [];
    this.jobs = this.jobs.map((job) => {
      if (!claimedIds.has(job.id)) {
        return job;
      }
      const nextJob = claimAgentWorkflowJob(job, options);
      claimed.push(cloneMemoryWorkflowJob(nextJob));
      return nextJob;
    });
    return claimed;
  }

  public heartbeatJob(options: AgentWorkflowQueueHeartbeatOptions): UniversalAgentWorkflowJob | null {
    const job = this.jobs.find((candidate) => candidate.id === options.jobId);
    if (
      !job
      || job.leaseOwner !== options.workerId
      || job.status !== 'running'
      || (options.fencingToken !== undefined && getAgentWorkflowJobFencingToken(job) !== options.fencingToken)
    ) {
      return null;
    }
    return this.upsertJob({
      ...job,
      heartbeatAt: options.now,
      leaseExpiresAt: addMs(options.now, options.leaseMs),
      updatedAt: options.now,
    }, {
      expectedLeaseOwner: options.workerId,
      expectedFencingToken: options.fencingToken,
    });
  }

  public releaseExpiredLeases(options: AgentWorkflowQueueReleaseExpiredOptions): UniversalAgentWorkflowJob[] {
    const recovered: UniversalAgentWorkflowJob[] = [];
    this.jobs = this.jobs.map((job) => {
      if (options.kind && job.kind !== options.kind) {
        return job;
      }
      const nextJob = releaseExpiredAgentWorkflowJobLease(job, options.now);
      if (nextJob !== job) {
        recovered.push(cloneMemoryWorkflowJob(nextJob));
      }
      return nextJob;
    });
    return recovered;
  }
}

export type JsonAgentWorkflowQueueStoreOptions = {
  filePath?: string;
  maxJobs?: number;
  lockTimeoutMs?: number;
};

export class JsonAgentWorkflowQueueStore implements AgentWorkflowQueueStore {
  private readonly filePath: string;
  private readonly maxJobs: number;
  private readonly lockTimeoutMs: number;

  constructor(options: JsonAgentWorkflowQueueStoreOptions = {}) {
    const zavorthHome = String(process.env.ZAVORTH_HOME || '').trim();
    const defaultDir = zavorthHome
      ? path.join(path.resolve(zavorthHome), 'runtime')
      : path.resolve(process.cwd(), 'data', 'runtime');
    this.filePath = options.filePath || path.join(defaultDir, 'universal-agent-workflow-jobs.json');
    this.maxJobs = Math.max(1, options.maxJobs || 200);
    this.lockTimeoutMs = Math.max(50, options.lockTimeoutMs || 2000);
  }

  public describe(): AgentWorkflowQueueStoreDescriptor {
    return {
      kind: 'json-local',
      label: 'local JSON workflow queue',
      version: 'agent-workflow-queue-store/v1',
      capabilities: {
        durable: true,
        localOnly: true,
        multiHostSafe: false,
        atomicClaim: true,
        lease: true,
        heartbeat: true,
        backoff: true,
        retry: true,
        fencing: true,
        optimisticConcurrency: true,
        atomicRunJobCommit: false,
      },
      location: this.filePath,
      notes: [
        'Uses a file lock for local concurrency.',
        'Does not replace a distributed adapter for multi-host operation.',
      ],
    };
  }

  public listJobs(options: AgentWorkflowQueueListOptions = {}): UniversalAgentWorkflowJob[] {
    const limit = Math.max(1, options.limit || this.maxJobs);
    return sortJobs(this.readJobs())
      .filter((job) => isAfterCursor(job, options.cursor))
      .slice(0, limit);
  }

  public getJob(jobId: string): UniversalAgentWorkflowJob | null {
    return this.readJobs().find((job) => job.id === jobId) || null;
  }

  public createJobIfAbsent(job: UniversalAgentWorkflowJob): UniversalAgentWorkflowJob | null {
    return this.withLockedJobs((jobs) => {
      if (jobs.some((candidate) => candidate.id === job.id)) {
        return { jobs, result: null };
      }
      const result = updateJobInList(jobs, job, {});
      return {
        jobs: sortJobs(result.jobs),
        result: result.job,
      };
    });
  }

  public loadJobs(): UniversalAgentWorkflowJob[] {
    return this.listJobs({ limit: this.maxJobs });
  }

  public replaceJobs(jobs: UniversalAgentWorkflowJob[]): void {
    this.withLockedJobs(() => {
      const nextJobs = sortJobs(jobs).map((job) => ({
        ...job,
        kind: normalizeAgentWorkflowJobKind(job.kind),
        version: getAgentWorkflowJobVersion(job),
        fencingToken: getAgentWorkflowJobFencingToken(job),
      }));
      return {
        jobs: nextJobs,
        result: undefined,
      };
    });
  }

  public saveJobs(jobs: UniversalAgentWorkflowJob[]): void {
    this.replaceJobs(jobs);
  }

  public upsertJob(
    job: UniversalAgentWorkflowJob,
    options: AgentWorkflowQueueUpsertOptions = {},
  ): UniversalAgentWorkflowJob | null {
    return this.withLockedJobs((jobs) => {
      const result = updateJobInList(jobs, job, options);
      return {
        jobs: sortJobs(result.jobs),
        result: result.job,
      };
    });
  }

  public claimQueuedJobs(options: AgentWorkflowQueueClaimOptions): UniversalAgentWorkflowJob[] {
    return this.withLockedJobs((jobs) => {
      const recoveredJobs = jobs.map((job) =>
        options.kind && job.kind !== options.kind
          ? job
          : releaseExpiredAgentWorkflowJobLease(job, options.now),
      );
      const claimedIds = new Set(
        recoveredJobs
          .filter((job) =>
          (!options.jobId || job.id === options.jobId)
          && (!options.kind || job.kind === options.kind)
          && isEligibleForClaim(job, options.now),
        )
          .sort((a, b) =>
            String(a.nextRunAt || a.updatedAt || '').localeCompare(String(b.nextRunAt || b.updatedAt || '')),
          )
          .slice(0, Math.max(1, options.limit))
          .map((job) => job.id),
      );
      const claimed: UniversalAgentWorkflowJob[] = [];
      const nextJobs = recoveredJobs.map((job) => {
        if (!claimedIds.has(job.id)) {
          return job;
        }
        const nextJob = claimAgentWorkflowJob(job, options);
        claimed.push(nextJob);
        return nextJob;
      });

      return {
        jobs: sortJobs(nextJobs),
        result: claimed,
      };
    });
  }

  public heartbeatJob(options: AgentWorkflowQueueHeartbeatOptions): UniversalAgentWorkflowJob | null {
    return this.withLockedJobs((jobs) => {
      const job = jobs.find((candidate) => candidate.id === options.jobId);
      if (!job || job.status !== 'running') {
        return { jobs, result: null };
      }
      const result = updateJobInList(jobs, {
        ...job,
        heartbeatAt: options.now,
        leaseExpiresAt: addMs(options.now, options.leaseMs),
        updatedAt: options.now,
      }, {
        expectedLeaseOwner: options.workerId,
        expectedFencingToken: options.fencingToken,
      });
      return {
        jobs: sortJobs(result.jobs),
        result: result.job,
      };
    });
  }

  public releaseExpiredLeases(options: AgentWorkflowQueueReleaseExpiredOptions): UniversalAgentWorkflowJob[] {
    return this.withLockedJobs((jobs) => {
      const recovered: UniversalAgentWorkflowJob[] = [];
      const nextJobs = jobs.map((job) => {
        if (options.kind && job.kind !== options.kind) {
          return job;
        }
        const nextJob = releaseExpiredAgentWorkflowJobLease(job, options.now);
        if (nextJob !== job) {
          recovered.push(nextJob);
        }
        return nextJob;
      });

      return {
        jobs: sortJobs(nextJobs),
        result: recovered,
      };
    });
  }

  private readJobs(): UniversalAgentWorkflowJob[] {
    if (!fs.existsSync(this.filePath)) {
      return [];
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as { jobs?: unknown } | unknown[];
      const jobs = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.jobs)
          ? parsed.jobs
          : null;
      if (!jobs) {
        throw new Error('Expected a job array or an object containing a job array.');
      }
      return jobs.map((job: unknown, index) => {
        if (!job || typeof job !== 'object' || typeof (job as { id?: unknown }).id !== 'string') {
          throw new Error(`Invalid workflow job at index ${index}.`);
        }
        const typedJob = job as UniversalAgentWorkflowJob;
        return {
          ...typedJob,
          kind: normalizeAgentWorkflowJobKind(typedJob.kind),
          version: getAgentWorkflowJobVersion(typedJob),
          fencingToken: getAgentWorkflowJobFencingToken(typedJob),
        };
      });
    } catch (error: unknown) {
      throw new Error(`Could not read durable workflow queue at ${this.filePath}.`, { cause: error });
    }
  }

  private writeJobs(jobs: UniversalAgentWorkflowJob[]): void {
    const sortedJobs = sortJobs(jobs);
    const payload = {
      version: 'zavorth-universal-agent-workflow-queue/1',
      savedAt: new Date().toISOString(),
      jobs: sortedJobs,
    };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }

  private withLockedJobs<T>(
    operation: (jobs: UniversalAgentWorkflowJob[]) => { jobs: UniversalAgentWorkflowJob[]; result: T },
  ): T {
    const lockPath = `${this.filePath}.lock`;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const startedAt = Date.now();
    let lockFd: number | null = null;

    while (lockFd === null) {
      try {
        lockFd = fs.openSync(lockPath, 'wx');
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
          throw new Error(`Could not create local queue lock: ${lockPath}`, { cause: error });
        }
        this.removeStaleLock(lockPath);
        if (Date.now() - startedAt > this.lockTimeoutMs) {
          throw new Error(`Could not acquire local queue lock: ${lockPath}`);
        }
        this.sleepSync(10);
      }
    }

    try {
      const result = operation(this.readJobs());
      this.writeJobs(result.jobs);
      return result.result;
    } finally {
      try {
        fs.closeSync(lockFd);
      } finally {
        if (fs.existsSync(lockPath)) {
          fs.unlinkSync(lockPath);
        }
      }
    }
  }

  private removeStaleLock(lockPath: string): void {
    try {
      const stat = fs.statSync(lockPath);
      if (Date.now() - stat.mtimeMs > this.lockTimeoutMs * 5) {
        fs.unlinkSync(lockPath);
      }
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw new Error(`Could not inspect local queue lock: ${lockPath}`, { cause: error });
      }
    }
  }

  private sleepSync(ms: number): void {
    const buffer = new SharedArrayBuffer(4);
    const view = new Int32Array(buffer);
    Atomics.wait(view, 0, 0, Math.max(1, ms));
  }
}
