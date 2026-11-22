import {
  normalizeAgentWorkflowJobKind,
  type UniversalAgentRun,
  type UniversalAgentWorkflowJob,
} from './UniversalAgentRuntimeTypes.js';
import type { AgentRunStore } from './flows/AgentRunStore.js';
import { SqliteAgentRunStore } from './flows/SqliteAgentRunStore.js';
import {
  AgentRuntimeSqliteDatabase,
  type AgentRuntimeSqliteDatabaseOptions,
} from './AgentRuntimeSqliteDatabase.js';
import {
  claimAgentWorkflowJob,
  findAgentRunWorkflowExpectationFailures,
  getAgentRunWorkflowJobUpsertOptions,
  getAgentRunWorkflowRequestFingerprint,
  getAgentRunWorkflowRunId,
  getAgentWorkflowJobFencingToken,
  getAgentWorkflowJobVersion,
  hasSameAgentWorkflowJobData,
  isTerminalAgentWorkflowJob,
  matchesAgentWorkflowJobUpsertExpectations,
  releaseExpiredAgentWorkflowJobLease,
  type AgentRunWorkflowCommitRequest,
  type AgentRunWorkflowCommitResult,
  type AgentWorkflowQueueClaimOptions,
  type AgentWorkflowQueueHeartbeatOptions,
  type AgentWorkflowQueueListOptions,
  type AgentWorkflowQueueReleaseExpiredOptions,
  type AgentWorkflowQueueStore,
  type AgentWorkflowQueueStoreDescriptor,
  type AgentWorkflowQueueUpsertOptions,
} from './AgentWorkflowQueueStore.js';

export type SqliteAgentWorkflowQueueStoreOptions = AgentRuntimeSqliteDatabaseOptions & {
  maxJobs?: number;
};

type AgentWorkflowJobRow = {
  id: string;
  run_id: string;
  kind: UniversalAgentWorkflowJob['kind'];
  status: UniversalAgentWorkflowJob['status'];
  version: number;
  fencing_token: number;
  updated_at: string;
  next_run_at: string | null;
  lease_owner: string | null;
  lease_expires_at: string | null;
  attempts: number;
  max_attempts: number;
  job_json: string;
};

const JOB_COLUMNS = `
  id, run_id, kind, status, version, fencing_token, updated_at, next_run_at,
  lease_owner, lease_expires_at, attempts, max_attempts, job_json
`;
const MAX_JOB_PAGE_SIZE = 1000;

export class SqliteAgentWorkflowQueueStore implements AgentWorkflowQueueStore {
  private readonly database: AgentRuntimeSqliteDatabase;
  private readonly maxJobs: number;
  private readonly location: string;

  public constructor(options: SqliteAgentWorkflowQueueStoreOptions = {}) {
    this.database = new AgentRuntimeSqliteDatabase(options);
    this.maxJobs = Math.max(1, options.maxJobs || 200);
    this.location = options.dbPath || 'shared-runtime-database';
  }

  public describe(): AgentWorkflowQueueStoreDescriptor {
    return {
      kind: 'sqlite',
      label: 'Local SQLite workflow queue',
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
        atomicRunJobCommit: true,
      },
      location: this.location,
      notes: [
        'Uses WAL, bounded busy timeouts, immediate transactions and compare-and-swap mutations.',
        'Does not support multiple hosts or network filesystems.',
      ],
    };
  }

  public listJobs(options: AgentWorkflowQueueListOptions = {}): UniversalAgentWorkflowJob[] {
    const limit = Math.min(MAX_JOB_PAGE_SIZE, Math.max(1, options.limit || this.maxJobs));
    const cursor = options.cursor;
    const where = cursor
      ? 'WHERE updated_at < ? OR (updated_at = ? AND id > ?)'
      : '';
    const params: Array<string | number> = cursor
      ? [cursor.updatedAt, cursor.updatedAt, cursor.id, limit]
      : [limit];
    const rows = this.database.get().prepare(`
      SELECT ${JOB_COLUMNS}
      FROM agent_workflow_jobs
      ${where}
      ORDER BY updated_at DESC, id ASC
      LIMIT ?
    `).all(...params) as AgentWorkflowJobRow[];
    return rows.map((row) => this.mapRow(row));
  }

  public getJob(jobId: string): UniversalAgentWorkflowJob | null {
    const row = this.getRow(jobId);
    return row ? this.mapRow(row) : null;
  }

  public createJobIfAbsent(job: UniversalAgentWorkflowJob): UniversalAgentWorkflowJob | null {
    const create = this.database.get().transaction(() => {
      if (this.getRow(job.id)) {
        return null;
      }
      return this.insertJob({
        ...job,
        kind: normalizeAgentWorkflowJobKind(job.kind),
        version: getAgentWorkflowJobVersion(job),
        fencingToken: getAgentWorkflowJobFencingToken(job),
      });
    });
    return create.immediate();
  }

  public upsertJob(
    job: UniversalAgentWorkflowJob,
    options: AgentWorkflowQueueUpsertOptions = {},
  ): UniversalAgentWorkflowJob | null {
    const upsert = this.database.get().transaction(() => this.upsertJobInTransaction(job, options));
    return upsert.immediate();
  }

  public commitRunAndJobs(
    runStore: AgentRunStore,
    request: AgentRunWorkflowCommitRequest,
  ): AgentRunWorkflowCommitResult {
    const runId = getAgentRunWorkflowRunId(request);
    const requestFingerprint = getAgentRunWorkflowRequestFingerprint(request);
    const db = this.database.get();
    if (!(runStore instanceof SqliteAgentRunStore) || !runStore.usesAgentRuntimeDatabase(db)) {
      throw new Error('SQLite atomic run/workflow commits require both stores on the same injected database.');
    }
    const readCurrent = (): Omit<AgentRunWorkflowCommitResult, 'outcome'> => ({
      run: runStore.getRun(runId),
      jobs: request.affectedJobs
        .map((job) => this.getJob(job.next.id))
        .filter((job): job is UniversalAgentWorkflowJob => Boolean(job)),
    });
    const commit = db.transaction((): AgentRunWorkflowCommitResult => {
      const existingReceipts = db.prepare(`
        SELECT receipt_key, operation_id, request_fingerprint, outcome
        FROM agent_run_workflow_receipts
        WHERE operation_id = ? OR receipt_key = ?
      `).all(request.operationId, request.receiptKey) as Array<{
        receipt_key: string;
        operation_id: string;
        request_fingerprint: string | null;
        outcome: 'applied' | 'stale';
      }>;
      if (existingReceipts.length > 0) {
        const exact = existingReceipts.length === 1
          && existingReceipts[0].receipt_key === request.receiptKey
          && existingReceipts[0].operation_id === request.operationId
          && existingReceipts[0].request_fingerprint === requestFingerprint
          ? existingReceipts[0]
          : null;
        if (!exact) {
          throw new Error(`Atomic run/workflow receipt identity collision for operation ${request.operationId}.`);
        }
        return { ...readCurrent(), outcome: exact.outcome };
      }

      const currentRun = runStore.getRun(runId);
      const currentJobs = request.affectedJobs.map((job) => this.getJob(job.next.id));
      const failures = findAgentRunWorkflowExpectationFailures(request, currentRun, currentJobs);
      if (failures.length > 0) {
        this.insertTransitionReceipt(request, runId, requestFingerprint, 'stale', failures.join(' '));
        return { ...readCurrent(), outcome: 'stale' };
      }

      let persistedRun: UniversalAgentRun | null = null;
      if (request.run.next) {
        persistedRun = runStore.upsertRunInTransaction(request.run.next, request.run.expected.exists
          ? { expectedVersion: request.run.expected.version }
          : {});
        if (!persistedRun) {
          throw new Error(`Optimistic concurrency conflict while committing agent run ${runId}.`);
        }
      }
      const persistedJobs = request.affectedJobs.map((job) => {
        const persisted = this.upsertJobInTransaction(
          job.next,
          getAgentRunWorkflowJobUpsertOptions(job.expected),
          job.revokeFence,
        );
        if (!persisted) {
          throw new Error(`Optimistic concurrency conflict while committing workflow job ${job.next.id}.`);
        }
        return persisted;
      });
      this.insertTransitionReceipt(request, runId, requestFingerprint, 'applied', null);
      return { outcome: 'applied', run: persistedRun, jobs: persistedJobs };
    });
    return commit.immediate();
  }

  public claimQueuedJobs(options: AgentWorkflowQueueClaimOptions): UniversalAgentWorkflowJob[] {
    const claim = this.database.get().transaction(() => {
      this.releaseExpiredLeasesInTransaction(options.now, options.kind);
      const limit = Math.min(MAX_JOB_PAGE_SIZE, Math.max(1, options.limit));
      const params: Array<string | number> = [options.now, options.now];
      const jobFilter = options.jobId ? 'AND id = ?' : '';
      if (options.jobId) {
        params.push(options.jobId);
      }
      const kindFilter = options.kind ? 'AND kind = ?' : '';
      if (options.kind) {
        params.push(options.kind);
      }
      params.push(limit);
      const rows = this.database.get().prepare(`
        SELECT ${JOB_COLUMNS}
        FROM agent_workflow_jobs
        WHERE
          status = 'queued'
          AND attempts < max_attempts
          AND (next_run_at IS NULL OR next_run_at <= ?)
          AND (
            lease_owner IS NULL
            OR lease_expires_at IS NULL
            OR lease_expires_at <= ?
          )
          ${jobFilter}
          ${kindFilter}
        ORDER BY COALESCE(next_run_at, updated_at) ASC, id ASC
        LIMIT ?
      `).all(...params) as AgentWorkflowJobRow[];
      const claimed: UniversalAgentWorkflowJob[] = [];
      for (const row of rows) {
        const nextJob = claimAgentWorkflowJob(this.mapRow(row), options);
        const persisted = this.updateJob(nextJob, row.version);
        claimed.push(persisted);
      }
      return claimed;
    });
    return claim.immediate();
  }

  public heartbeatJob(options: AgentWorkflowQueueHeartbeatOptions): UniversalAgentWorkflowJob | null {
    const heartbeat = this.database.get().transaction(() => {
      const row = this.getRow(options.jobId);
      if (!row || row.status !== 'running') {
        return null;
      }
      const job = this.mapRow(row);
      return this.upsertJobInTransaction({
        ...job,
        heartbeatAt: options.now,
        leaseExpiresAt: this.addMs(options.now, options.leaseMs),
        updatedAt: options.now,
      }, {
        expectedLeaseOwner: options.workerId,
        expectedFencingToken: options.fencingToken,
        expectedVersion: row.version,
      });
    });
    return heartbeat.immediate();
  }

  public releaseExpiredLeases(
    options: AgentWorkflowQueueReleaseExpiredOptions,
  ): UniversalAgentWorkflowJob[] {
    const release = this.database.get().transaction(() =>
      this.releaseExpiredLeasesInTransaction(options.now, options.kind),
    );
    return release.immediate();
  }

  public importLegacyJobs(jobs: UniversalAgentWorkflowJob[]): void {
    const importJobs = this.database.get().transaction(() => {
      const markerVersion = 'agent-runtime-json/jobs/001';
      const migrated = this.database.get().prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get(markerVersion);
      if (migrated) {
        return;
      }
      const target = this.database.get().prepare(
        'SELECT COUNT(*) AS count FROM agent_workflow_jobs',
      ).get() as { count: number };
      if (target.count > 0 && jobs.length > 0) {
        throw new Error('Cannot import JSON jobs into a non-empty SQLite queue without a migration receipt.');
      }
      for (const job of jobs) {
        if (!this.upsertJobInTransaction(job, {})) {
          throw new Error(`Could not import legacy workflow job ${job.id}.`);
        }
      }
      this.database.get().prepare(
        'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
      ).run(markerVersion, 'agent_runtime_json_jobs_cutover');
    });
    importJobs.immediate();
  }

  public close(): void {
    this.database.close();
  }

  private insertTransitionReceipt(
    request: AgentRunWorkflowCommitRequest,
    runId: string,
    requestFingerprint: string,
    outcome: 'applied' | 'stale',
    reason: string | null,
  ): void {
    const createdAt = request.run.next?.updatedAt || request.affectedJobs[0].next.updatedAt;
    const receipt = {
      receiptKey: request.receiptKey,
      operationId: request.operationId,
      requestFingerprint,
      operation: request.operation,
      runId,
      jobIds: request.affectedJobs.map((job) => job.next.id),
      outcome,
      reason,
      runExpectation: request.run.expected,
      jobExpectations: request.affectedJobs.map((job) => ({
        jobId: job.next.id,
        expected: job.expected,
        revokeFence: Boolean(job.revokeFence),
      })),
      createdAt,
    };
    this.database.get().prepare(`
      INSERT INTO agent_run_workflow_receipts (
        receipt_key, operation_id, request_fingerprint, operation, run_id, job_ids_json,
        outcome, reason, created_at, receipt_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      request.receiptKey,
      request.operationId,
      requestFingerprint,
      request.operation,
      runId,
      JSON.stringify(receipt.jobIds),
      outcome,
      reason,
      createdAt,
      JSON.stringify(receipt),
    );
  }

  private upsertJobInTransaction(
    job: UniversalAgentWorkflowJob,
    options: AgentWorkflowQueueUpsertOptions,
    revokeFence = false,
  ): UniversalAgentWorkflowJob | null {
    if (!this.database.get().inTransaction) {
      throw new Error('Workflow job transaction participation requires an active SQLite transaction.');
    }
    job = { ...job, kind: normalizeAgentWorkflowJobKind(job.kind) };
    const currentRow = this.getRow(job.id);
    if (!currentRow) {
      if (
        options.expectedVersion !== undefined
        || options.expectedLeaseOwner !== undefined
        || options.expectedFencingToken !== undefined
      ) {
        return null;
      }
      return this.insertJob({
        ...job,
        version: getAgentWorkflowJobVersion(job),
        fencingToken: getAgentWorkflowJobFencingToken(job),
      });
    }

    const current = this.mapRow(currentRow);
    if (!matchesAgentWorkflowJobUpsertExpectations(current, options)) {
      return null;
    }
    if (isTerminalAgentWorkflowJob(current) && current.status !== job.status) {
      return null;
    }
    if (!revokeFence && (isTerminalAgentWorkflowJob(current) || hasSameAgentWorkflowJobData(current, job))) {
      return current;
    }
    return this.updateJob({
      ...job,
      version: currentRow.version + 1,
      fencingToken: currentRow.fencing_token + (revokeFence ? 1 : 0),
    }, currentRow.version);
  }

  private releaseExpiredLeasesInTransaction(
    now: string,
    kind: AgentWorkflowQueueReleaseExpiredOptions['kind'],
  ): UniversalAgentWorkflowJob[] {
    const params: string[] = [now];
    const kindFilter = kind ? 'AND kind = ?' : '';
    if (kind) {
      params.push(kind);
    }
    const rows = this.database.get().prepare(`
      SELECT ${JOB_COLUMNS}
      FROM agent_workflow_jobs
      WHERE
        lease_owner IS NOT NULL
        AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
        ${kindFilter}
    `).all(...params) as AgentWorkflowJobRow[];
    const recovered: UniversalAgentWorkflowJob[] = [];
    for (const row of rows) {
      const job = this.mapRow(row);
      const released = releaseExpiredAgentWorkflowJobLease(job, now);
      if (released === job) {
        continue;
      }
      recovered.push(this.updateJob(released, row.version));
    }
    return recovered;
  }

  private insertJob(job: UniversalAgentWorkflowJob): UniversalAgentWorkflowJob {
    this.database.get().prepare(`
      INSERT INTO agent_workflow_jobs (
        id, run_id, kind, status, version, fencing_token, updated_at, next_run_at,
        lease_owner, lease_expires_at, attempts, max_attempts, job_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      job.id,
      job.runId,
      job.kind,
      job.status,
      getAgentWorkflowJobVersion(job),
      getAgentWorkflowJobFencingToken(job),
      job.updatedAt,
      job.nextRunAt ?? null,
      job.leaseOwner ?? null,
      job.leaseExpiresAt ?? null,
      job.attempts,
      job.maxAttempts,
      JSON.stringify(job),
    );
    return job;
  }

  private updateJob(
    job: UniversalAgentWorkflowJob,
    expectedVersion: number,
  ): UniversalAgentWorkflowJob {
    const result = this.database.get().prepare(`
      UPDATE agent_workflow_jobs
      SET
        run_id = ?,
        kind = ?,
        status = ?,
        version = ?,
        fencing_token = ?,
        updated_at = ?,
        next_run_at = ?,
        lease_owner = ?,
        lease_expires_at = ?,
        attempts = ?,
        max_attempts = ?,
        job_json = ?
      WHERE id = ? AND version = ?
    `).run(
      job.runId,
      job.kind,
      job.status,
      getAgentWorkflowJobVersion(job),
      getAgentWorkflowJobFencingToken(job),
      job.updatedAt,
      job.nextRunAt ?? null,
      job.leaseOwner ?? null,
      job.leaseExpiresAt ?? null,
      job.attempts,
      job.maxAttempts,
      JSON.stringify(job),
      job.id,
      expectedVersion,
    );
    if (result.changes !== 1) {
      throw new Error(`Optimistic concurrency conflict while writing workflow job ${job.id}.`);
    }
    return job;
  }

  private getRow(jobId: string): AgentWorkflowJobRow | undefined {
    return this.database.get().prepare(`
      SELECT ${JOB_COLUMNS} FROM agent_workflow_jobs WHERE id = ?
    `).get(jobId) as AgentWorkflowJobRow | undefined;
  }

  private mapRow(row: AgentWorkflowJobRow): UniversalAgentWorkflowJob {
    const parsed = JSON.parse(row.job_json) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error(`Invalid JSON payload for workflow job ${row.id}.`);
    }
    const job = parsed as UniversalAgentWorkflowJob;
    job.kind = normalizeAgentWorkflowJobKind(job.kind);
    if (
      job.id !== row.id
      || job.runId !== row.run_id
      || job.kind !== row.kind
      || job.status !== row.status
      || job.updatedAt !== row.updated_at
      || (job.nextRunAt ?? null) !== row.next_run_at
      || (job.leaseOwner ?? null) !== row.lease_owner
      || (job.leaseExpiresAt ?? null) !== row.lease_expires_at
      || job.attempts !== row.attempts
      || job.maxAttempts !== row.max_attempts
    ) {
      throw new Error(`Inconsistent coordination columns for workflow job ${row.id}.`);
    }
    return {
      ...job,
      version: row.version,
      fencingToken: row.fencing_token,
    };
  }

  private addMs(value: string, leaseMs: number): string {
    const time = new Date(value).getTime();
    if (!Number.isFinite(time)) {
      throw new Error(`Invalid heartbeat timestamp: ${value}.`);
    }
    return new Date(time + Math.max(1, leaseMs)).toISOString();
  }
}
