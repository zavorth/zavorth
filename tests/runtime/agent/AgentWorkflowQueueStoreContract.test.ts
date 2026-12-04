import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  getAgentWorkflowJobCursor,
  JsonAgentWorkflowQueueStore,
  MemoryAgentWorkflowQueueStore,
  type AgentRunWorkflowCommitRequest,
  type AgentWorkflowQueueStore,
} from '../../../src/domain/execution/infrastructure/agent/AgentWorkflowQueueStore.js';
import {
  getAgentRunCursor,
  JsonAgentRunStore,
  MemoryAgentRunStore,
  type AgentRunStore,
} from '../../../src/domain/execution/infrastructure/agent/flows/AgentRunStore.js';
import { migrateAgentRuntimeJsonToSqlite } from '../../../src/domain/execution/infrastructure/agent/AgentRuntimeJsonMigration.js';
import { openAgentRuntimeSqliteDatabase } from '../../../src/domain/execution/infrastructure/agent/AgentRuntimeSqliteDatabase.js';
import { SqliteAgentWorkflowQueueStore } from '../../../src/domain/execution/infrastructure/agent/SqliteAgentWorkflowQueueStore.js';
import { SqliteAgentRunStore } from '../../../src/domain/execution/infrastructure/agent/flows/SqliteAgentRunStore.js';
import {
  type UniversalAgentRun,
  type UniversalAgentWorkflowJob,
} from '../../../src/domain/execution/infrastructure/agent/UniversalAgentRuntimeTypes.js';

function createJob(id: string): UniversalAgentWorkflowJob {
  return {
    id,
    kind: 'resume_after_approval',
    runId: `run-${id}`,
    approvalId: `approval-${id}`,
    request: {
      userId: 'grey',
      channel: 'web',
      sessionId: `session-${id}`,
      text: `execute ${id}`,
      requestedTools: ['write_file'],
    },
    status: 'queued',
    createdAt: '2026-04-26T15:00:00.000Z',
    updatedAt: '2026-04-26T15:00:00.000Z',
    attempts: 0,
    maxAttempts: 3,
    leaseOwner: null,
    leaseExpiresAt: null,
    lockedAt: null,
    heartbeatAt: null,
    nextRunAt: '2026-04-26T15:00:00.000Z',
    backoffMs: 1000,
    completedAt: null,
    failedAt: null,
    cancelledAt: null,
    lastError: null,
    resultRunStatus: 'queued',
    metadata: {},
  };
}

function createRun(
  id: string,
  updatedAt = '2026-04-26T15:00:00.000Z',
): UniversalAgentRun {
  return {
    id,
    traceId: `trace-${id}`,
    requestId: `request-${id}`,
    sessionId: `session-${id}`,
    userId: 'grey',
    channel: 'web',
    title: id,
    input: `execute ${id}`,
    status: 'running',
    createdAt: '2026-04-26T15:00:00.000Z',
    updatedAt,
    summary: id,
    events: [],
    toolExposure: {
      mode: 'safe',
      summary: 'safe',
      tools: [],
    },
    replyPorts: [],
    modelProfile: {
      providerLabel: 'test',
      modelLabel: 'test',
      routingPolicy: 'direct',
    },
    approvals: [],
    artifacts: [],
    memorySignals: [],
    metadata: {},
  };
}

function createAtomicCommitRequest(
  run: UniversalAgentRun,
  job: UniversalAgentWorkflowJob,
  operationId: string,
): AgentRunWorkflowCommitRequest {
  return {
    receiptKey: `${operationId}:receipt`,
    operationId,
    operation: 'workflow_completed',
    run: {
      next: {
        ...run,
        status: 'completed',
        summary: 'Committed atomically.',
        updatedAt: '2026-04-26T15:00:02.000Z',
      },
      expected: {
        exists: true,
        version: run.version ?? 0,
        status: run.status,
      },
    },
    affectedJobs: [{
      next: {
        ...job,
        status: 'completed',
        resultRunStatus: 'completed',
        completedAt: '2026-04-26T15:00:02.000Z',
        updatedAt: '2026-04-26T15:00:02.000Z',
        nextRunAt: null,
      },
      expected: {
        exists: true,
        version: job.version ?? 0,
        status: job.status,
      },
      revokeFence: true,
    }],
  };
}

function runQueueStoreContract(
  name: string,
  createStore: () => { store: AgentWorkflowQueueStore; cleanup: () => void },
): void {
  describe(name, () => {
    it('exposes stable v1 metadata and required operational methods', () => {
      const { store, cleanup } = createStore();

      expect(store.describe()).toEqual(expect.objectContaining({
        version: 'agent-workflow-queue-store/v1',
        capabilities: expect.objectContaining({
          atomicClaim: true,
          lease: true,
          heartbeat: true,
          backoff: true,
          retry: true,
        }),
      }));
      expect(typeof store.listJobs).toBe('function');
      expect(typeof store.createJobIfAbsent).toBe('function');
      expect(typeof store.upsertJob).toBe('function');
      expect(typeof store.claimQueuedJobs).toBe('function');
      expect(typeof store.heartbeatJob).toBe('function');
      expect(typeof store.releaseExpiredLeases).toBe('function');

      cleanup();
    });

    it('claims, heartbeats and recovers jobs through the same adapter contract', () => {
      const { store, cleanup } = createStore();
      store.upsertJob(createJob('contract-1'));

      const claimed = store.claimQueuedJobs({
        workerId: 'worker-a',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
      });

      expect(claimed).toEqual([
        expect.objectContaining({
          id: 'contract-1',
          status: 'running',
          attempts: 1,
          leaseOwner: 'worker-a',
        }),
      ]);
      expect(store.claimQueuedJobs({
        workerId: 'worker-b',
        now: '2026-04-26T15:00:01.500Z',
        leaseMs: 1000,
        limit: 1,
      })).toHaveLength(0);

      const heartbeat = store.heartbeatJob({
        jobId: 'contract-1',
        workerId: 'worker-a',
        now: '2026-04-26T15:00:01.800Z',
        leaseMs: 1000,
      });

      expect(heartbeat).toEqual(expect.objectContaining({
        heartbeatAt: '2026-04-26T15:00:01.800Z',
        leaseOwner: 'worker-a',
      }));
      expect(store.releaseExpiredLeases({
        now: '2026-04-26T15:00:03.000Z',
      })).toEqual([
        expect.objectContaining({
          id: 'contract-1',
          status: 'queued',
          leaseOwner: null,
        }),
      ]);

      cleanup();
    });

    it('fences stale heartbeats and completions after a newer claim', () => {
      const { store, cleanup } = createStore();
      store.upsertJob(createJob('contract-fencing'));

      const [firstClaim] = store.claimQueuedJobs({
        workerId: 'worker-a',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
      });
      expect(firstClaim).toEqual(expect.objectContaining({
        version: 1,
        fencingToken: 1,
      }));

      store.releaseExpiredLeases({ now: '2026-04-26T15:00:03.000Z' });
      const [secondClaim] = store.claimQueuedJobs({
        workerId: 'worker-b',
        now: '2026-04-26T15:00:03.100Z',
        leaseMs: 1000,
        limit: 1,
      });
      expect(secondClaim).toEqual(expect.objectContaining({
        version: 3,
        fencingToken: 2,
        leaseOwner: 'worker-b',
      }));

      expect(store.heartbeatJob({
        jobId: 'contract-fencing',
        workerId: 'worker-a',
        fencingToken: firstClaim.fencingToken,
        now: '2026-04-26T15:00:03.200Z',
        leaseMs: 1000,
      })).toBeNull();

      const staleCompletion: UniversalAgentWorkflowJob = {
        ...firstClaim,
        status: 'completed',
        completedAt: '2026-04-26T15:00:03.300Z',
        updatedAt: '2026-04-26T15:00:03.300Z',
        leaseOwner: null,
        leaseExpiresAt: null,
        lockedAt: null,
        heartbeatAt: null,
      };
      expect(store.upsertJob(staleCompletion, {
        expectedLeaseOwner: 'worker-a',
        expectedFencingToken: firstClaim.fencingToken,
        expectedVersion: firstClaim.version,
      })).toBeNull();
      expect(store.listJobs({ limit: 1 })[0]).toEqual(expect.objectContaining({
        status: 'running',
        leaseOwner: 'worker-b',
        fencingToken: secondClaim.fencingToken,
        version: secondClaim.version,
      }));

      cleanup();
    });

    it('requires exact lease ownership and keeps the first terminal state', () => {
      const { store, cleanup } = createStore();
      store.upsertJob(createJob('contract-terminal'));

      expect(store.upsertJob({
        ...createJob('contract-terminal'),
        status: 'running',
      }, {
        expectedLeaseOwner: 'worker-a',
      })).toBeNull();

      const [claim] = store.claimQueuedJobs({
        workerId: 'worker-a',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
      });
      const completion = store.upsertJob({
        ...claim,
        status: 'completed',
        completedAt: '2026-04-26T15:00:02.000Z',
        updatedAt: '2026-04-26T15:00:02.000Z',
        leaseOwner: null,
        leaseExpiresAt: null,
      }, {
        expectedLeaseOwner: 'worker-a',
        expectedFencingToken: claim.fencingToken,
      });
      expect(completion).toEqual(expect.objectContaining({
        status: 'completed',
        version: 2,
        fencingToken: 1,
      }));

      expect(store.upsertJob({
        ...createJob('contract-terminal'),
        status: 'queued',
        attempts: 2,
      })).toBeNull();
      expect(store.listJobs({ limit: 1 })[0]).toEqual(expect.objectContaining({
        status: 'completed',
        attempts: 1,
        version: 2,
      }));

      cleanup();
    });
    it('creates same-ID jobs without replacing active leases or terminal records', () => {
      const { store, cleanup } = createStore();
      const candidate = createJob('contract-create-if-absent');
      expect(store.createJobIfAbsent(candidate)).toEqual(expect.objectContaining({
        id: candidate.id,
        kind: 'resume_after_approval',
        version: 0,
        fencingToken: 0,
      }));
      const [claim] = store.claimQueuedJobs({
        workerId: 'worker-create',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
        jobId: candidate.id,
      });
      expect(claim).toEqual(expect.objectContaining({
        id: candidate.id,
        status: 'running',
        leaseOwner: 'worker-create',
      }));

      expect(store.createJobIfAbsent({
        ...createJob(candidate.id),
        metadata: { replacement: true },
      })).toBeNull();
      expect(store.getJob(candidate.id)).toEqual(claim);

      const completed = store.upsertJob({
        ...claim,
        status: 'completed',
        completedAt: '2026-04-26T15:00:02.000Z',
        updatedAt: '2026-04-26T15:00:02.000Z',
        leaseOwner: null,
        leaseExpiresAt: null,
        lockedAt: null,
        heartbeatAt: null,
      }, {
        expectedLeaseOwner: 'worker-create',
        expectedFencingToken: claim.fencingToken,
        expectedVersion: claim.version,
      });
      expect(completed).not.toBeNull();
      expect(store.createJobIfAbsent(createJob(candidate.id))).toBeNull();
      expect(store.getJob(candidate.id)).toEqual(completed);

      cleanup();
    });

    it('recovers a leased job whose owner has no expiry timestamp', () => {
      const { store, cleanup } = createStore();
      const leased = store.upsertJob({
        ...createJob('contract-owner-without-expiry'),
        status: 'running',
        attempts: 1,
        leaseOwner: 'legacy-owner',
        leaseExpiresAt: null,
        lockedAt: '2026-04-26T15:00:00.000Z',
        heartbeatAt: '2026-04-26T15:00:00.000Z',
      });
      expect(leased).not.toBeNull();

      expect(store.releaseExpiredLeases({
        now: '2026-04-26T15:00:01.000Z',
        kind: 'resume_after_approval',
      })).toEqual([
        expect.objectContaining({
          id: 'contract-owner-without-expiry',
          status: 'queued',
          leaseOwner: null,
          leaseExpiresAt: null,
        }),
      ]);
      expect(store.claimQueuedJobs({
        workerId: 'recovery-worker',
        now: '2026-04-26T15:00:02.000Z',
        leaseMs: 1000,
        limit: 1,
        kind: 'resume_after_approval',
      })).toEqual([
        expect.objectContaining({
          id: 'contract-owner-without-expiry',
          status: 'running',
          attempts: 2,
          leaseOwner: 'recovery-worker',
        }),
      ]);

      cleanup();
    });

    it('scopes claim and explicit recovery writes to the requested kind', () => {
      const { store, cleanup } = createStore();
      const approval = createJob('contract-scoped-approval');
      const external = {
        ...createJob('contract-scoped-external'),
        kind: 'external_agent_invocation' as const,
      };
      store.upsertJob({
        ...approval,
        status: 'running',
        attempts: 1,
        leaseOwner: 'expired-approval-owner',
        leaseExpiresAt: '2026-04-26T15:00:01.000Z',
      });
      store.upsertJob({
        ...external,
        status: 'running',
        attempts: 1,
        leaseOwner: 'expired-external-owner',
        leaseExpiresAt: '2026-04-26T15:00:01.000Z',
      });
      const externalBefore = store.getJob(external.id);
      expect(externalBefore).not.toBeNull();

      expect(store.claimQueuedJobs({
        workerId: 'approval-recovery-worker',
        now: '2026-04-26T15:00:03.000Z',
        leaseMs: 1000,
        limit: 2,
        kind: 'resume_after_approval',
      }).map((job) => job.id)).toEqual([approval.id]);
      expect(store.getJob(external.id)).toEqual(externalBefore);

      expect(store.releaseExpiredLeases({
        now: '2026-04-26T15:00:05.000Z',
        kind: 'resume_after_approval',
      }).map((job) => job.id)).toEqual([approval.id]);
      expect(store.getJob(external.id)).toEqual(externalBefore);
      expect(store.getJob(approval.id)).toEqual(expect.objectContaining({
        status: 'queued',
        leaseOwner: null,
      }));

      cleanup();
    });

    it('fails an expired final attempt instead of leaving it queued forever', () => {
      const { store, cleanup } = createStore();
      const finalAttempt = { ...createJob('contract-final-attempt'), maxAttempts: 1 };
      store.upsertJob(finalAttempt);
      store.claimQueuedJobs({
        workerId: 'worker-final',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
        kind: 'resume_after_approval',
      });

      expect(store.releaseExpiredLeases({
        now: '2026-04-26T15:00:03.000Z',
      })).toEqual([
        expect.objectContaining({
          id: finalAttempt.id,
          status: 'failed',
          attempts: 1,
          nextRunAt: null,
          leaseOwner: null,
        }),
      ]);
      expect(store.claimQueuedJobs({
        workerId: 'worker-recovery',
        now: '2026-04-26T15:00:04.000Z',
        leaseMs: 1000,
        limit: 1,
        kind: 'resume_after_approval',
      })).toEqual([]);

      cleanup();
    });

    it('scopes claims to the requested workflow job kind', () => {
      const { store, cleanup } = createStore();
      store.upsertJob(createJob('contract-approval-kind'));
      store.upsertJob({
        ...createJob('contract-external-kind'),
        kind: 'external_agent_invocation',
      });

      expect(store.claimQueuedJobs({
        workerId: 'external-worker',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 2,
        kind: 'external_agent_invocation',
      }).map((job) => job.id)).toEqual(['contract-external-kind']);
      expect(store.claimQueuedJobs({
        workerId: 'approval-worker',
        now: '2026-04-26T15:00:01.100Z',
        leaseMs: 1000,
        limit: 2,
        kind: 'resume_after_approval',
      }).map((job) => job.id)).toEqual(['contract-approval-kind']);

      cleanup();
    });

    it('keeps cursor pages stable when newer jobs are inserted between reads', () => {
      const { store, cleanup } = createStore();
      for (const [id, second] of [['cursor-a', 0], ['cursor-b', 1], ['cursor-c', 2]] as const) {
        const job = createJob(id);
        job.updatedAt = `2026-04-26T15:00:0${second}.000Z`;
        job.nextRunAt = job.updatedAt;
        store.upsertJob(job);
      }

      const firstPage = store.listJobs({ limit: 2 });
      expect(firstPage.map((job) => job.id)).toEqual(['cursor-c', 'cursor-b']);
      const newest = createJob('cursor-newer');
      newest.updatedAt = '2026-04-26T15:00:03.000Z';
      newest.nextRunAt = newest.updatedAt;
      store.upsertJob(newest);

      const cursor = getAgentWorkflowJobCursor(firstPage[firstPage.length - 1]);
      const secondPage = store.listJobs({ limit: 2, cursor });
      expect(secondPage.map((job) => job.id)).toEqual(['cursor-a']);
      expect(store.getJob('cursor-a')?.id).toBe('cursor-a');
      expect(store.getJob('missing')).toBeNull();

      cleanup();
    });
  });
}

function runRunStoreContract(
  name: string,
  createStore: () => { store: AgentRunStore; cleanup: () => void },
): void {
  describe(name, () => {
    it('uses optimistic versions and preserves the first terminal state', () => {
      const { store, cleanup } = createStore();
      const inserted = store.upsertRun(createRun('run-cas'));
      expect(inserted).toEqual(expect.objectContaining({ version: 0 }));
      if (!inserted) {
        throw new Error('Expected the initial run insert to succeed.');
      }

      const firstUpdate = store.upsertRun({
        ...inserted,
        summary: 'first update',
        updatedAt: '2026-04-26T15:00:01.000Z',
      }, { expectedVersion: 0 });
      expect(firstUpdate).toEqual(expect.objectContaining({ version: 1 }));
      if (!firstUpdate) {
        throw new Error('Expected the first run update to succeed.');
      }
      expect(store.upsertRun({
        ...inserted,
        summary: 'stale update',
      }, { expectedVersion: 0 })).toBeNull();

      const completed = store.upsertRun({
        ...firstUpdate,
        status: 'completed',
        summary: 'completed',
        updatedAt: '2026-04-26T15:00:02.000Z',
      }, { expectedVersion: firstUpdate.version });
      expect(completed).toEqual(expect.objectContaining({
        status: 'completed',
        version: 2,
      }));
      expect(store.upsertRun({
        ...createRun('run-cas'),
        status: 'queued',
        summary: 'terminal overwrite',
      })).toBeNull();
      expect(store.getRun('run-cas')).toEqual(expect.objectContaining({
        status: 'completed',
        summary: 'completed',
        version: 2,
      }));

      cleanup();
    });

    it('keeps cursor pages stable when newer runs are inserted between reads', () => {
      const { store, cleanup } = createStore();
      store.upsertRun(createRun('run-cursor-a', '2026-04-26T15:00:00.000Z'));
      store.upsertRun(createRun('run-cursor-b', '2026-04-26T15:00:01.000Z'));
      store.upsertRun(createRun('run-cursor-c', '2026-04-26T15:00:02.000Z'));

      const firstPage = store.listRuns({ limit: 2 });
      expect(firstPage.map((run) => run.id)).toEqual(['run-cursor-c', 'run-cursor-b']);
      store.upsertRun(createRun('run-cursor-newer', '2026-04-26T15:00:03.000Z'));
      const secondPage = store.listRuns({
        limit: 2,
        cursor: getAgentRunCursor(firstPage[firstPage.length - 1]),
      });
      expect(secondPage.map((run) => run.id)).toEqual(['run-cursor-a']);
      expect(store.getRun('missing')).toBeNull();

      cleanup();
    });
  });
}

function runAtomicCommitContract(
  name: string,
  createStores: () => {
    runStore: AgentRunStore;
    queueStore: AgentWorkflowQueueStore;
    cleanup: () => void;
  },
): void {
  const commit = (
    runStore: AgentRunStore,
    queueStore: AgentWorkflowQueueStore,
    request: AgentRunWorkflowCommitRequest,
  ) => {
    if (!queueStore.commitRunAndJobs) {
      throw new Error('Expected an atomic run/workflow store.');
    }
    return queueStore.commitRunAndJobs(runStore, request);
  };

  describe(name, () => {
    it('commits and exactly replays a run-only cancellation without workflow jobs', () => {
      const { runStore, queueStore, cleanup } = createStores();
      try {
        const run = runStore.upsertRun(createRun('atomic-run-only-cancel'));
        if (!run) {
          throw new Error('Expected a seeded run-only cancellation state.');
        }
        const request: AgentRunWorkflowCommitRequest = {
          receiptKey: 'run-only-cancel:receipt',
          operationId: 'run-only-cancel',
          operation: 'run_cancelled',
          run: {
            next: {
              ...run,
              status: 'cancelled',
              summary: 'Cancelled without workflow jobs.',
              updatedAt: '2026-04-26T15:00:02.000Z',
            },
            expected: { exists: true, version: run.version ?? 0, status: 'running' },
          },
          affectedJobs: [],
        };

        expect(commit(runStore, queueStore, request).outcome).toBe('applied');
        expect(commit(runStore, queueStore, structuredClone(request)).outcome).toBe('applied');
        expect(runStore.getRun(run.id)).toEqual(expect.objectContaining({
          status: 'cancelled',
          version: 1,
        }));
      } finally {
        cleanup();
      }
    });

    it('replays the original outcome and rejects receipt identity collisions without mutation', () => {
      const { runStore, queueStore, cleanup } = createStores();
      try {
        const run = runStore.upsertRun(createRun('atomic-replay-run'));
        const job = queueStore.upsertJob({
          ...createJob('atomic-replay-job'),
          runId: 'atomic-replay-run',
        });
        if (!run || !job) {
          throw new Error('Expected seeded atomic replay state.');
        }
        const request = createAtomicCommitRequest(run, job, 'atomic-replay-operation');
        expect(commit(runStore, queueStore, request).outcome).toBe('applied');
        expect(commit(runStore, queueStore, structuredClone(request)).outcome).toBe('applied');
        expect(runStore.getRun(run.id)).toEqual(expect.objectContaining({ version: 1 }));
        expect(queueStore.getJob(job.id)).toEqual(expect.objectContaining({ version: 1, fencingToken: 1 }));

        const staleRequest = createAtomicCommitRequest(run, job, 'atomic-stale-replay-operation');
        staleRequest.affectedJobs[0].expected = { exists: true, version: 99, status: 'queued' };
        expect(commit(runStore, queueStore, staleRequest).outcome).toBe('stale');
        expect(commit(runStore, queueStore, structuredClone(staleRequest)).outcome).toBe('stale');

        const beforeRun = runStore.getRun(run.id);
        const beforeJob = queueStore.getJob(job.id);
        const changedPayload = structuredClone(request);
        changedPayload.run.next!.summary = 'A different payload must not replay.';
        expect(() => commit(runStore, queueStore, changedPayload)).toThrow('receipt identity collision');
        expect(() => commit(runStore, queueStore, {
          ...structuredClone(request),
          receiptKey: 'a-different-receipt-key',
        })).toThrow('receipt identity collision');
        expect(() => commit(runStore, queueStore, {
          ...structuredClone(request),
          operationId: 'a-different-operation-id',
        })).toThrow('receipt identity collision');
        expect(runStore.getRun(run.id)).toEqual(beforeRun);
        expect(queueStore.getJob(job.id)).toEqual(beforeJob);
      } finally {
        cleanup();
      }
    });

    it('rejects duplicate job IDs and stages every job before publishing any run mutation', () => {
      const { runStore, queueStore, cleanup } = createStores();
      try {
        const run = runStore.upsertRun(createRun('atomic-staging-run'));
        const firstJob = queueStore.upsertJob({
          ...createJob('atomic-staging-first'),
          runId: 'atomic-staging-run',
        });
        const secondJob = queueStore.upsertJob({
          ...createJob('atomic-staging-second'),
          runId: 'atomic-staging-run',
        });
        if (!run || !firstJob || !secondJob) {
          throw new Error('Expected seeded atomic staging state.');
        }
        const staleRequest = createAtomicCommitRequest(run, firstJob, 'atomic-staging-stale');
        staleRequest.affectedJobs.push({
          next: {
            ...secondJob,
            status: 'cancelled',
            resultRunStatus: 'cancelled',
          },
          expected: { exists: true, version: 99, status: 'queued' },
          revokeFence: true,
        });
        expect(commit(runStore, queueStore, staleRequest).outcome).toBe('stale');
        expect(runStore.getRun(run.id)).toEqual(run);
        expect(queueStore.getJob(firstJob.id)).toEqual(firstJob);
        expect(queueStore.getJob(secondJob.id)).toEqual(secondJob);

        const duplicateRequest = createAtomicCommitRequest(run, firstJob, 'atomic-staging-duplicate');
        duplicateRequest.affectedJobs.push({
          ...structuredClone(duplicateRequest.affectedJobs[0]),
          next: {
            ...structuredClone(duplicateRequest.affectedJobs[0].next),
            metadata: { conflictingDuplicate: true },
          },
        });
        expect(() => commit(runStore, queueStore, duplicateRequest)).toThrow('duplicate workflow job');
        expect(runStore.getRun(run.id)).toEqual(run);
        expect(queueStore.getJob(firstJob.id)).toEqual(firstJob);
        expect(queueStore.getJob(secondJob.id)).toEqual(secondJob);

        duplicateRequest.affectedJobs.pop();
        expect(commit(runStore, queueStore, duplicateRequest).outcome).toBe('applied');
        expect(runStore.getRun(run.id)?.status).toBe('completed');
      } finally {
        cleanup();
      }
    });

    it('revokes a fence even when no other job data changes', () => {
      const { runStore, queueStore, cleanup } = createStores();
      try {
        const run = runStore.upsertRun(createRun('atomic-revoke-run'));
        const seeded = queueStore.upsertJob({
          ...createJob('atomic-revoke-job'),
          runId: 'atomic-revoke-run',
        });
        if (!run || !seeded) {
          throw new Error('Expected seeded atomic revoke state.');
        }
        const [claim] = queueStore.claimQueuedJobs({
          workerId: 'worker-revoke',
          now: '2026-04-26T15:00:01.000Z',
          leaseMs: 60_000,
          limit: 1,
          jobId: seeded.id,
        });
        const result = commit(runStore, queueStore, {
          receiptKey: 'atomic-revoke-only:receipt',
          operationId: 'atomic-revoke-only',
          operation: 'run_reconciled',
          run: {
            next: null,
            expected: { exists: true, version: run.version ?? 0, status: 'running' },
          },
          affectedJobs: [{
            next: structuredClone(claim),
            expected: {
              exists: true,
              version: claim.version ?? 0,
              status: 'running',
              leaseOwner: 'worker-revoke',
              fencingToken: claim.fencingToken,
            },
            revokeFence: true,
          }],
        });
        expect(result.outcome).toBe('applied');
        expect(result.jobs[0]).toEqual(expect.objectContaining({
          version: (claim.version ?? 0) + 1,
          fencingToken: (claim.fencingToken ?? 0) + 1,
          status: 'running',
          leaseOwner: 'worker-revoke',
        }));
        expect(queueStore.heartbeatJob({
          jobId: claim.id,
          workerId: 'worker-revoke',
          fencingToken: claim.fencingToken,
          now: '2026-04-26T15:00:02.000Z',
          leaseMs: 60_000,
        })).toBeNull();
      } finally {
        cleanup();
      }
    });
  });
}

runAtomicCommitContract('Memory atomic run/workflow commits', () => ({
  runStore: new MemoryAgentRunStore(),
  queueStore: new MemoryAgentWorkflowQueueStore(),
  cleanup: () => undefined,
}));

runAtomicCommitContract('SQLite atomic run/workflow commits', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-atomic-commit-contract-'));
  const db = openAgentRuntimeSqliteDatabase(path.join(dir, 'runtime.db'));
  return {
    runStore: new SqliteAgentRunStore({ db }),
    queueStore: new SqliteAgentWorkflowQueueStore({ db }),
    cleanup: () => {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
});

runQueueStoreContract('MemoryAgentWorkflowQueueStore contract', () => ({
  store: new MemoryAgentWorkflowQueueStore(),
  cleanup: () => undefined,
}));

runQueueStoreContract('JsonAgentWorkflowQueueStore contract', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-workflow-store-contract-'));
  return {
    store: new JsonAgentWorkflowQueueStore({
      filePath: path.join(dir, 'queue.json'),
    }),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
});

runRunStoreContract('MemoryAgentRunStore contract', () => ({
  store: new MemoryAgentRunStore(),
  cleanup: () => undefined,
}));

runRunStoreContract('JsonAgentRunStore contract', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-run-store-contract-'));
  return {
    store: new JsonAgentRunStore({
      filePath: path.join(dir, 'runs.json'),
    }),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  };
});

runQueueStoreContract('SqliteAgentWorkflowQueueStore contract', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite-workflow-store-contract-'));
  const store = new SqliteAgentWorkflowQueueStore({
    dbPath: path.join(dir, 'runtime.db'),
  });
  return {
    store,
    cleanup: () => {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
});

runRunStoreContract('SqliteAgentRunStore contract', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite-run-store-contract-'));
  const store = new SqliteAgentRunStore({
    dbPath: path.join(dir, 'runtime.db'),
  });
  return {
    store,
    cleanup: () => {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
});

describe('SQLite runtime persistence connections', () => {
  it('preserves claims and run CAS across connections and restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite-runtime-connections-'));
    const dbPath = path.join(dir, 'runtime.db');
    const firstQueue = new SqliteAgentWorkflowQueueStore({ dbPath });
    const secondQueue = new SqliteAgentWorkflowQueueStore({ dbPath });
    const firstRuns = new SqliteAgentRunStore({ dbPath });
    const secondRuns = new SqliteAgentRunStore({ dbPath });
    let reopenedQueue: SqliteAgentWorkflowQueueStore | null = null;
    let reopenedRuns: SqliteAgentRunStore | null = null;

    try {
      firstQueue.upsertJob(createJob('sqlite-shared'));
      const [claim] = firstQueue.claimQueuedJobs({
        workerId: 'worker-a',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
      });
      expect(secondQueue.claimQueuedJobs({
        workerId: 'worker-b',
        now: '2026-04-26T15:00:01.100Z',
        leaseMs: 1000,
        limit: 1,
      })).toHaveLength(0);
      expect(secondQueue.upsertJob({
        ...claim,
        status: 'completed',
      }, {
        expectedVersion: 0,
      })).toBeNull();

      const insertedRun = firstRuns.upsertRun(createRun('sqlite-shared-run'));
      expect(insertedRun).not.toBeNull();
      if (!insertedRun) {
        throw new Error('Expected the initial SQLite run insert to succeed.');
      }
      const updated = firstRuns.upsertRun({
        ...insertedRun,
        summary: 'current writer',
      }, { expectedVersion: 0 });
      expect(updated?.version).toBe(1);
      expect(secondRuns.upsertRun({
        ...createRun('sqlite-shared-run'),
        summary: 'stale writer',
      }, { expectedVersion: 0 })).toBeNull();

      firstQueue.close();
      secondQueue.close();
      firstRuns.close();
      secondRuns.close();
      reopenedQueue = new SqliteAgentWorkflowQueueStore({ dbPath });
      reopenedRuns = new SqliteAgentRunStore({ dbPath });
      expect(reopenedQueue.getJob('sqlite-shared')).toEqual(expect.objectContaining({
        status: 'running',
        fencingToken: 1,
      }));
      expect(reopenedRuns.getRun('sqlite-shared-run')).toEqual(expect.objectContaining({
        summary: 'current writer',
        version: 1,
      }));
    } finally {
      firstQueue.close();
      secondQueue.close();
      firstRuns.close();
      secondRuns.close();
      reopenedQueue?.close();
      reopenedRuns?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps a same-ID live lease when two connections race to enqueue', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-sqlite-enqueue-race-'));
    const dbPath = path.join(dir, 'runtime.db');
    const firstQueue = new SqliteAgentWorkflowQueueStore({ dbPath });
    const secondQueue = new SqliteAgentWorkflowQueueStore({ dbPath });
    const jobId = 'sqlite-same-id-race';

    try {
      expect(firstQueue.getJob(jobId)).toBeNull();
      expect(secondQueue.getJob(jobId)).toBeNull();
      expect(firstQueue.createJobIfAbsent(createJob(jobId))).not.toBeNull();
      const [claim] = firstQueue.claimQueuedJobs({
        workerId: 'first-enqueue-worker',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 60_000,
        limit: 1,
        jobId,
        kind: 'resume_after_approval',
      });
      expect(claim).toEqual(expect.objectContaining({
        id: jobId,
        leaseOwner: 'first-enqueue-worker',
      }));

      expect(secondQueue.createJobIfAbsent({
        ...createJob(jobId),
        metadata: { staleCompetingWriter: true },
      })).toBeNull();
      expect(secondQueue.claimQueuedJobs({
        workerId: 'second-enqueue-worker',
        now: '2026-04-26T15:00:02.000Z',
        leaseMs: 60_000,
        limit: 1,
        jobId,
        kind: 'resume_after_approval',
      })).toEqual([]);
      expect(secondQueue.getJob(jobId)).toEqual(claim);
    } finally {
      firstQueue.close();
      secondQueue.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rolls back both stores and their receipts when one legacy import fails', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-json-cutover-rollback-'));
    const dbPath = path.join(dir, 'runtime.db');
    const runsJsonPath = path.join(dir, 'runs.json');
    const jobsJsonPath = path.join(dir, 'jobs.json');
    const existingQueue = new SqliteAgentWorkflowQueueStore({ dbPath });
    existingQueue.upsertJob(createJob('existing-target-job'));
    existingQueue.close();
    new JsonAgentRunStore({ filePath: runsJsonPath }).upsertRun(createRun('json-atomic-run'));
    new JsonAgentWorkflowQueueStore({ filePath: jobsJsonPath }).upsertJob(createJob('json-atomic-job'));
    let verificationDb: ReturnType<typeof openAgentRuntimeSqliteDatabase> | null = null;

    try {
      expect(() => migrateAgentRuntimeJsonToSqlite({
        dbPath,
        runsJsonPath,
        jobsJsonPath,
        snapshotDir: path.join(dir, 'backups'),
      })).toThrow('non-empty SQLite queue');

      verificationDb = openAgentRuntimeSqliteDatabase(dbPath);
      const runStore = new SqliteAgentRunStore({ db: verificationDb });
      const queueStore = new SqliteAgentWorkflowQueueStore({ db: verificationDb });
      expect(runStore.getRun('json-atomic-run')).toBeNull();
      expect(queueStore.getJob('existing-target-job')).not.toBeNull();
      expect(queueStore.getJob('json-atomic-job')).toBeNull();
      expect(verificationDb.prepare(
        'SELECT version FROM _zavorth_migrations WHERE version LIKE ?',
      ).all('agent-runtime-json/%')).toEqual([]);
    } finally {
      verificationDb?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('migrates JSON sources with snapshots, counts and restarted read-back', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-json-cutover-'));
    const dbPath = path.join(dir, 'runtime.db');
    const runsJsonPath = path.join(dir, 'runs.json');
    const jobsJsonPath = path.join(dir, 'jobs.json');
    const snapshotDir = path.join(dir, 'backups');
    const jsonRuns = new JsonAgentRunStore({ filePath: runsJsonPath });
    const jsonJobs = new JsonAgentWorkflowQueueStore({ filePath: jobsJsonPath });
    jsonRuns.upsertRun(createRun('json-cutover-run'));
    jsonJobs.upsertJob(createJob('json-cutover-job'));
    const legacyJson = JSON.parse(fs.readFileSync(jobsJsonPath, 'utf8')) as {
      jobs: Array<Record<string, unknown>>;
    };
    delete legacyJson.jobs[0].kind;
    fs.writeFileSync(jobsJsonPath, `${JSON.stringify(legacyJson, null, 2)}\n`, 'utf8');
    let runStore: SqliteAgentRunStore | null = null;
    let queueStore: SqliteAgentWorkflowQueueStore | null = null;

    try {
      const report = migrateAgentRuntimeJsonToSqlite({
        dbPath,
        runsJsonPath,
        jobsJsonPath,
        snapshotDir,
      });
      expect(report).toEqual(expect.objectContaining({
        runs: { source: 1, target: 1 },
        jobs: { source: 1, target: 1 },
        readBack: true,
      }));
      expect(report.snapshotDir).not.toBeNull();
      expect(fs.existsSync(path.join(report.snapshotDir as string, 'runs.json'))).toBe(true);
      expect(fs.existsSync(path.join(report.snapshotDir as string, 'jobs.json'))).toBe(true);

      runStore = new SqliteAgentRunStore({ dbPath });
      queueStore = new SqliteAgentWorkflowQueueStore({ dbPath });
      expect(runStore.getRun('json-cutover-run')).toEqual(expect.objectContaining({
        id: 'json-cutover-run',
        traceId: 'trace-json-cutover-run',
        version: 0,
      }));
      expect(queueStore.getJob('json-cutover-job')).toEqual(expect.objectContaining({
        id: 'json-cutover-job',
        runId: 'run-json-cutover-job',
        kind: 'resume_after_approval',
        version: 0,
      }));

      const secondReport = migrateAgentRuntimeJsonToSqlite({
        dbPath,
        runsJsonPath,
        jobsJsonPath,
        snapshotDir,
      });
      expect(secondReport.runs).toEqual({ source: 1, target: 1 });
      expect(runStore.getRun('json-cutover-run')?.version).toBe(0);
    } finally {
      runStore?.close();
      queueStore?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('verifies every imported field and retries an unverified read-back after restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-json-full-read-back-'));
    const dbPath = path.join(dir, 'runtime.db');
    const runsJsonPath = path.join(dir, 'runs.json');
    const jobsJsonPath = path.join(dir, 'jobs.json');
    const migrationOptions = {
      dbPath,
      runsJsonPath,
      jobsJsonPath,
      snapshotDir: path.join(dir, 'backups'),
    };
    new JsonAgentRunStore({ filePath: runsJsonPath }).upsertRun(createRun('json-read-back-run'));
    let db: ReturnType<typeof openAgentRuntimeSqliteDatabase> | null = null;

    try {
      const setup = new SqliteAgentRunStore({ dbPath });
      setup.close();
      db = openAgentRuntimeSqliteDatabase(dbPath);
      db.exec(`
        CREATE TRIGGER corrupt_agent_run_payload
        AFTER INSERT ON agent_runs
        BEGIN
          UPDATE agent_runs
          SET run_json = json_set(run_json, '$.summary', 'corrupted-during-import')
          WHERE id = NEW.id;
        END;
      `);
      db.close();
      db = null;

      expect(() => migrateAgentRuntimeJsonToSqlite(migrationOptions)).toThrow(
        'SQLite read-back did not preserve agent run json-read-back-run',
      );
      expect(() => migrateAgentRuntimeJsonToSqlite(migrationOptions)).toThrow(
        'SQLite read-back did not preserve agent run json-read-back-run',
      );

      db = openAgentRuntimeSqliteDatabase(dbPath);
      const receipt = db.prepare(
        'SELECT receipt_json FROM _zavorth_migrations WHERE version = ?',
      ).get('agent-runtime-json/cutover/001') as { receipt_json: string };
      expect(JSON.parse(receipt.receipt_json)).toEqual(expect.objectContaining({
        readBackVerified: false,
      }));
    } finally {
      db?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses a verified receipt before legacy sources and allows later record evolution', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-json-receipt-first-'));
    const dbPath = path.join(dir, 'runtime.db');
    const runsJsonPath = path.join(dir, 'runs.json');
    const jobsJsonPath = path.join(dir, 'jobs.json');
    const migrationOptions = {
      dbPath,
      runsJsonPath,
      jobsJsonPath,
      snapshotDir: path.join(dir, 'backups'),
    };
    new JsonAgentRunStore({ filePath: runsJsonPath }).upsertRun(createRun('json-receipt-run'));
    new JsonAgentWorkflowQueueStore({ filePath: jobsJsonPath }).upsertJob(createJob('json-receipt-job'));
    let runStore: SqliteAgentRunStore | null = null;
    let queueStore: SqliteAgentWorkflowQueueStore | null = null;

    try {
      migrateAgentRuntimeJsonToSqlite(migrationOptions);
      runStore = new SqliteAgentRunStore({ dbPath });
      queueStore = new SqliteAgentWorkflowQueueStore({ dbPath });
      const migratedRun = runStore.getRun('json-receipt-run');
      const migratedJob = queueStore.getJob('json-receipt-job');
      if (!migratedRun || !migratedJob) {
        throw new Error('Expected receipted run and job records.');
      }
      expect(runStore.upsertRun({
        ...migratedRun,
        summary: 'evolved-after-cutover',
        updatedAt: '2026-04-26T15:00:01.000Z',
      }, { expectedVersion: migratedRun.version })?.version).toBe(1);
      expect(queueStore.upsertJob({
        ...migratedJob,
        metadata: { evolvedAfterCutover: true },
      }, { expectedVersion: migratedJob.version })?.version).toBe(1);

      fs.writeFileSync(runsJsonPath, '{corrupt-json', 'utf8');
      fs.rmSync(jobsJsonPath);
      const report = migrateAgentRuntimeJsonToSqlite(migrationOptions);

      expect(report).toEqual(expect.objectContaining({
        runs: { source: 1, target: 1 },
        jobs: { source: 1, target: 1 },
        readBack: true,
      }));
      expect(runStore.getRun('json-receipt-run')).toEqual(expect.objectContaining({
        summary: 'evolved-after-cutover',
        version: 1,
      }));
      expect(queueStore.getJob('json-receipt-job')).toEqual(expect.objectContaining({
        version: 1,
        metadata: { evolvedAfterCutover: true },
      }));
    } finally {
      runStore?.close();
      queueStore?.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('upgrades the existing schema and backfills missing and external invocation kinds', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-schema-upgrade-'));
    const db = openAgentRuntimeSqliteDatabase(path.join(dir, 'runtime.db'));
    let store: SqliteAgentWorkflowQueueStore | null = null;
    const legacyJob: UniversalAgentWorkflowJob = {
      ...createJob('legacy-external-job'),
      kind: 'external_agent_invocation',
    };
    const legacyApprovalJob = createJob('legacy-approval-job');
    const legacyApprovalPayload: Record<string, unknown> = { ...legacyApprovalJob };
    delete legacyApprovalPayload.kind;

    try {
      db.exec(`
        CREATE TABLE _zavorth_migrations (
          version TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE agent_runs (
          id TEXT PRIMARY KEY,
          version INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          session_id TEXT,
          trace_id TEXT,
          run_json TEXT NOT NULL
        );
        CREATE TABLE agent_workflow_jobs (
          id TEXT PRIMARY KEY,
          run_id TEXT NOT NULL,
          status TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 0,
          fencing_token INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL,
          next_run_at TEXT,
          lease_owner TEXT,
          lease_expires_at TEXT,
          attempts INTEGER NOT NULL DEFAULT 0,
          max_attempts INTEGER NOT NULL DEFAULT 1,
          job_json TEXT NOT NULL
        );
      `);
      db.prepare(
        'INSERT INTO _zavorth_migrations (version, name) VALUES (?, ?)',
      ).run('agent-runtime/001', 'agent_runtime_persistence');
      const insertLegacyJob = db.prepare(`
        INSERT INTO agent_workflow_jobs (
          id, run_id, status, version, fencing_token, updated_at, next_run_at,
          lease_owner, lease_expires_at, attempts, max_attempts, job_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertLegacyJob.run(
        legacyJob.id,
        legacyJob.runId,
        legacyJob.status,
        0,
        0,
        legacyJob.updatedAt,
        legacyJob.nextRunAt,
        null,
        null,
        legacyJob.attempts,
        legacyJob.maxAttempts,
        JSON.stringify(legacyJob),
      );
      insertLegacyJob.run(
        legacyApprovalJob.id,
        legacyApprovalJob.runId,
        legacyApprovalJob.status,
        0,
        0,
        legacyApprovalJob.updatedAt,
        legacyApprovalJob.nextRunAt,
        null,
        null,
        legacyApprovalJob.attempts,
        legacyApprovalJob.maxAttempts,
        JSON.stringify(legacyApprovalPayload),
      );

      store = new SqliteAgentWorkflowQueueStore({ db });

      expect(store.getJob(legacyJob.id)?.kind).toBe('external_agent_invocation');
      expect(store.getJob(legacyApprovalJob.id)?.kind).toBe('resume_after_approval');
      const backfilledPayload = db.prepare(
        'SELECT job_json FROM agent_workflow_jobs WHERE id = ?',
      ).get(legacyApprovalJob.id) as { job_json: string };
      expect(JSON.parse(backfilledPayload.job_json)).toEqual(expect.objectContaining({
        kind: 'resume_after_approval',
      }));
      expect(store.claimQueuedJobs({
        workerId: 'external-upgrade-worker',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
        kind: 'external_agent_invocation',
      }).map((job) => job.id)).toEqual([legacyJob.id]);
      expect(db.prepare('PRAGMA table_info(_zavorth_migrations)').all()).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: 'receipt_json' })]),
      );
      expect(db.prepare(
        'SELECT version FROM _zavorth_migrations WHERE version = ?',
      ).get('agent-runtime/002')).toEqual(expect.objectContaining({
        version: 'agent-runtime/002',
      }));
    } finally {
      store?.close();
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('commits one run and multiple affected jobs together across restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-multi-job-commit-'));
    const dbPath = path.join(dir, 'runtime.db');
    let db = openAgentRuntimeSqliteDatabase(dbPath);
    let runStore = new SqliteAgentRunStore({ db });
    let queueStore = new SqliteAgentWorkflowQueueStore({ db });

    try {
      const run = runStore.upsertRun(createRun('multi-job-run'));
      const firstJob = queueStore.upsertJob({
        ...createJob('multi-job-a'),
        runId: 'multi-job-run',
      });
      const secondJob = queueStore.upsertJob({
        ...createJob('multi-job-b'),
        runId: 'multi-job-run',
      });
      if (!run || !firstJob || !secondJob) {
        throw new Error('Expected seeded run and jobs.');
      }
      const committed = queueStore.commitRunAndJobs(runStore, {
        receiptKey: 'reconcile:multi-job-run:cancelled',
        operationId: 'reconcile:multi-job-run',
        operation: 'run_cancelled',
        run: {
          next: {
            ...run,
            status: 'cancelled',
            summary: 'Cancelled with both jobs.',
            updatedAt: '2026-04-26T15:00:02.000Z',
          },
          expected: { exists: true, version: 0, status: 'running' },
        },
        affectedJobs: [firstJob, secondJob].map((job) => ({
          next: {
            ...job,
            status: 'cancelled' as const,
            cancelledAt: '2026-04-26T15:00:02.000Z',
            updatedAt: '2026-04-26T15:00:02.000Z',
            resultRunStatus: 'cancelled' as const,
          },
          expected: { exists: true, version: 0, status: 'queued' as const },
          revokeFence: true,
        })),
      });

      expect(committed).toEqual(expect.objectContaining({ outcome: 'applied' }));
      expect(committed.run).toEqual(expect.objectContaining({ status: 'cancelled', version: 1 }));
      expect(committed.jobs).toEqual([
        expect.objectContaining({ status: 'cancelled', version: 1, fencingToken: 1 }),
        expect.objectContaining({ status: 'cancelled', version: 1, fencingToken: 1 }),
      ]);
      db.close();
      db = openAgentRuntimeSqliteDatabase(dbPath);
      runStore = new SqliteAgentRunStore({ db });
      queueStore = new SqliteAgentWorkflowQueueStore({ db });
      expect(runStore.getRun('multi-job-run')?.status).toBe('cancelled');
      expect(queueStore.getJob('multi-job-a')?.status).toBe('cancelled');
      expect(queueStore.getJob('multi-job-b')?.status).toBe('cancelled');
      expect(db.prepare(`
        SELECT outcome FROM agent_run_workflow_receipts WHERE receipt_key = ?
      `).get('reconcile:multi-job-run:cancelled')).toEqual({ outcome: 'applied' });
    } finally {
      runStore.close();
      queueStore.close();
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes only a stale receipt when one affected job expectation fails', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-multi-job-stale-'));
    const db = openAgentRuntimeSqliteDatabase(path.join(dir, 'runtime.db'));
    const runStore = new SqliteAgentRunStore({ db });
    const queueStore = new SqliteAgentWorkflowQueueStore({ db });

    try {
      const run = runStore.upsertRun(createRun('multi-job-stale-run'));
      const firstJob = queueStore.upsertJob({
        ...createJob('multi-job-stale-a'),
        runId: 'multi-job-stale-run',
      });
      const secondJob = queueStore.upsertJob({
        ...createJob('multi-job-stale-b'),
        runId: 'multi-job-stale-run',
      });
      if (!run || !firstJob || !secondJob) {
        throw new Error('Expected seeded run and jobs.');
      }
      const committed = queueStore.commitRunAndJobs(runStore, {
        receiptKey: 'reconcile:multi-job-stale-run:cancelled',
        operationId: 'reconcile:multi-job-stale-run',
        operation: 'run_cancelled',
        run: {
          next: { ...run, status: 'cancelled', summary: 'Must not commit.' },
          expected: { exists: true, version: 0, status: 'running' },
        },
        affectedJobs: [firstJob, secondJob].map((job, index) => ({
          next: { ...job, status: 'cancelled' as const, resultRunStatus: 'cancelled' as const },
          expected: {
            exists: true,
            version: index === 0 ? 0 : 99,
            status: 'queued' as const,
          },
        })),
      });

      expect(committed.outcome).toBe('stale');
      expect(runStore.getRun(run.id)).toEqual(run);
      expect(queueStore.getJob(firstJob.id)).toEqual(firstJob);
      expect(queueStore.getJob(secondJob.id)).toEqual(secondJob);
      const receipt = db.prepare(`
        SELECT outcome, reason FROM agent_run_workflow_receipts WHERE receipt_key = ?
      `).get('reconcile:multi-job-stale-run:cancelled') as { outcome: string; reason: string };
      expect(receipt.outcome).toBe('stale');
      expect(receipt.reason).toContain('version 99 does not match 0');
    } finally {
      runStore.close();
      queueStore.close();
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rolls back run, job and applied receipt when receipt insertion fails', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-receipt-rollback-'));
    const db = openAgentRuntimeSqliteDatabase(path.join(dir, 'runtime.db'));
    const runStore = new SqliteAgentRunStore({ db });
    const queueStore = new SqliteAgentWorkflowQueueStore({ db });

    try {
      const run = runStore.upsertRun(createRun('receipt-rollback-run'));
      const job = queueStore.upsertJob({
        ...createJob('receipt-rollback-job'),
        runId: 'receipt-rollback-run',
      });
      if (!run || !job) {
        throw new Error('Expected seeded run and job.');
      }
      const request = {
        receiptKey: 'workflow.completed:receipt-rollback-job:1',
        operationId: 'workflow.completed:receipt-rollback-job:1',
        operation: 'workflow_completed' as const,
        run: {
          next: { ...run, status: 'completed' as const, summary: 'Completed.' },
          expected: { exists: true, version: 0, status: 'running' as const },
        },
        affectedJobs: [{
          next: { ...job, status: 'completed' as const, resultRunStatus: 'completed' as const },
          expected: { exists: true, version: 0, status: 'queued' as const },
          revokeFence: true,
        }],
      };
      db.exec(`
        CREATE TRIGGER fail_transition_receipt
        BEFORE INSERT ON agent_run_workflow_receipts
        BEGIN
          SELECT RAISE(ABORT, 'injected transition receipt failure');
        END;
      `);

      expect(() => queueStore.commitRunAndJobs(runStore, request)).toThrow(
        'injected transition receipt failure',
      );
      expect(runStore.getRun(run.id)).toEqual(run);
      expect(queueStore.getJob(job.id)).toEqual(job);
      expect(db.prepare('SELECT COUNT(*) AS count FROM agent_run_workflow_receipts').get()).toEqual({ count: 0 });

      db.exec('DROP TRIGGER fail_transition_receipt');
      expect(queueStore.commitRunAndJobs(runStore, request).outcome).toBe('applied');
      expect(runStore.getRun(run.id)?.status).toBe('completed');
      expect(queueStore.getJob(job.id)?.status).toBe('completed');
    } finally {
      runStore.close();
      queueStore.close();
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects a stale fenced completion across two SQLite connections', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-runtime-two-writer-commit-'));
    const dbPath = path.join(dir, 'runtime.db');
    const firstDb = openAgentRuntimeSqliteDatabase(dbPath);
    const secondDb = openAgentRuntimeSqliteDatabase(dbPath);
    const firstRuns = new SqliteAgentRunStore({ db: firstDb });
    const firstQueue = new SqliteAgentWorkflowQueueStore({ db: firstDb });
    const secondRuns = new SqliteAgentRunStore({ db: secondDb });
    const secondQueue = new SqliteAgentWorkflowQueueStore({ db: secondDb });

    try {
      const run = firstRuns.upsertRun(createRun('two-writer-run'));
      const job = firstQueue.upsertJob({
        ...createJob('two-writer-job'),
        runId: 'two-writer-run',
      });
      if (!run || !job) {
        throw new Error('Expected seeded run and job.');
      }
      const [firstClaim] = firstQueue.claimQueuedJobs({
        workerId: 'worker-a',
        now: '2026-04-26T15:00:01.000Z',
        leaseMs: 1000,
        limit: 1,
      });
      secondQueue.releaseExpiredLeases({ now: '2026-04-26T15:00:03.000Z' });
      const [secondClaim] = secondQueue.claimQueuedJobs({
        workerId: 'worker-b',
        now: '2026-04-26T15:00:03.100Z',
        leaseMs: 1000,
        limit: 1,
      });
      const completion = (claim: UniversalAgentWorkflowJob, key: string) => ({
        receiptKey: key,
        operationId: key,
        operation: 'workflow_completed' as const,
        run: {
          next: { ...run, status: 'completed' as const, summary: `Completed by ${claim.leaseOwner || 'worker'}.` },
          expected: { exists: true, version: 0, status: 'running' as const },
        },
        affectedJobs: [{
          next: {
            ...claim,
            status: 'completed' as const,
            resultRunStatus: 'completed' as const,
            leaseOwner: null,
            leaseExpiresAt: null,
          },
          expected: {
            exists: true,
            version: claim.version ?? 0,
            status: 'running' as const,
            leaseOwner: claim.leaseOwner ?? null,
            fencingToken: claim.fencingToken,
          },
          revokeFence: true,
        }],
      });

      expect(firstQueue.commitRunAndJobs(
        firstRuns,
        completion(firstClaim, 'workflow.completed:two-writer-job:worker-a'),
      ).outcome).toBe('stale');
      expect(secondQueue.getJob(job.id)).toEqual(expect.objectContaining({
        status: 'running',
        leaseOwner: 'worker-b',
        fencingToken: 2,
      }));
      expect(secondRuns.getRun(run.id)?.status).toBe('running');
      expect(secondQueue.commitRunAndJobs(
        secondRuns,
        completion(secondClaim, 'workflow.completed:two-writer-job:worker-b'),
      ).outcome).toBe('applied');
      expect(firstRuns.getRun(run.id)?.status).toBe('completed');
      expect(firstQueue.getJob(job.id)?.status).toBe('completed');
    } finally {
      firstRuns.close();
      firstQueue.close();
      secondRuns.close();
      secondQueue.close();
      firstDb.close();
      secondDb.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
