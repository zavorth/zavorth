import { createHash } from 'node:crypto';
import type { ZavorthScheduledTaskRunRecord } from '../../../contracts/scheduler/ZavorthScheduledTaskContract.js';
import { ApprovalLeaseService } from '../../governance/approval-leases/ApprovalLeaseService.js';
import type { ApprovalLeaseAuditSink } from '../../governance/approval-leases/ApprovalLeaseAudit.js';
import { Database } from '../../../shared/infrastructure/storage/Database.js';
import { SchedulerRunRepository } from '../../../shared/infrastructure/storage/SchedulerRunRepository.js';
import { resolveProofLedgerOnce } from '../../execution/infrastructure/proof/ProofLedgerComposition.js';
import { resolveSchedulerEngineOnce } from '../../execution/infrastructure/composition/SchedulerEngineComposition.js';
import type { SchedulerProofLedger, SchedulerService } from '../../execution/application/services/SchedulerService.js';
import { SCHEDULER_BUDGET_WORKSPACE, SCHEDULER_DISPATCH_TOOL } from '../../execution/application/services/SchedulerService.js';
import { logger } from '../../../logger.js';

/** A replay lease only needs to cover the dispatch it approves. */
const REPLAY_LEASE_DURATION_MS = 15 * 60 * 1000;

export type ScheduledRunReplayOutcome = {
  ok: boolean;
  message: string;
  seededFromRunId: string;
  taskId: string | null;
  leaseId: string | null;
  runId: string | null;
  sessionId: string | null;
};

export type ScheduledRunReplayDeps = {
  engine: Pick<SchedulerService, 'getTask' | 'manualTrigger'>;
  runRepository: {
    getRunById(runId: string): ZavorthScheduledTaskRunRecord | null;
  };
  leaseService: Pick<ApprovalLeaseService, 'grantLease'>;
  proofLedger: SchedulerProofLedger | null;
};

/**
 * Replays a recorded scheduled run as a NEW run seeded from the old one.
 * Replay is an explicit, leased operation: an approval lease scoped to the
 * exact task is granted first (visible to the engine's budget gate through
 * the shared grant store), the dispatch then runs through the same engine
 * every other dispatch uses, and the whole act lands in the one proof ledger.
 * Nothing about the old run is mutated — the new run is fresh evidence.
 */
export class ScheduledRunReplayService {
  constructor(private readonly deps: ScheduledRunReplayDeps) {}

  public async replayRun(
    runId: string,
    input: { requestedBy?: string | null; mode?: 'replay' | 'requeue' } = {},
  ): Promise<ScheduledRunReplayOutcome> {
    const requestedBy = String(input.requestedBy || '').trim() || 'operator';
    const mode = input.mode === 'requeue' ? 'requeue' : 'replay';

    const run = this.deps.runRepository.getRunById(runId);
    if (!run) {
      return {
        ok: false,
        message: `Run '${runId}' was not found.`,
        seededFromRunId: runId,
        taskId: null,
        leaseId: null,
        runId: null,
        sessionId: null,
      };
    }

    if (mode === 'requeue' && run.status !== 'failed' && run.status !== 'timed_out') {
      return {
        ok: false,
        message: `Run '${runId}' is '${run.status}', not dead-lettered; requeue only replays failed or timed-out runs.`,
        seededFromRunId: runId,
        taskId: run.taskId,
        leaseId: null,
        runId: null,
        sessionId: null,
      };
    }

    const task = this.deps.engine.getTask(run.taskId);
    if (!task) {
      return {
        ok: false,
        message: `The task behind run '${runId}' no longer exists.`,
        seededFromRunId: runId,
        taskId: run.taskId,
        leaseId: null,
        runId: null,
        sessionId: null,
      };
    }

    const lease = this.deps.leaseService.grantLease({
      subjectId: `scheduled-task:${task.id}`,
      workspaceId: SCHEDULER_BUDGET_WORKSPACE,
      toolQualifiedName: SCHEDULER_DISPATCH_TOOL,
      toolFingerprint: createHash('sha256').update(`${task.id}:${task.command}`).digest('hex'),
      riskClass: 'medium',
      allowedOperations: ['dispatch'],
      durationMs: REPLAY_LEASE_DURATION_MS,
      grantReason: `${mode === 'requeue' ? 'Requeue' : 'Replay'} of scheduled run ${runId} requested by ${requestedBy}`,
      grantSource: 'user_confirmed',
      auditCorrelationId: `scheduler-${mode}-${runId}-${Date.now().toString(36)}`,
    });

    const dispatch = await this.deps.engine.manualTrigger(task.id);

    this.appendReplayReceipt({
      seededFromRunId: runId,
      taskId: task.id,
      leaseId: lease.leaseId,
      ok: dispatch.ok,
      mode,
      message: dispatch.message,
    });

    return {
      ok: dispatch.ok,
      message: dispatch.message,
      seededFromRunId: runId,
      taskId: task.id,
      leaseId: lease.leaseId,
      runId: dispatch.runId,
      sessionId: dispatch.sessionId,
    };
  }

  private appendReplayReceipt(input: {
    seededFromRunId: string;
    taskId: string;
    leaseId: string;
    ok: boolean;
    mode: 'replay' | 'requeue';
    message: string;
  }): void {
    if (!this.deps.proofLedger) {
      return;
    }
    try {
      this.deps.proofLedger.append({
        runId: input.seededFromRunId,
        kind: 'system',
        surface: 'scheduler',
        title: `Scheduled run ${input.mode === 'requeue' ? 'requeued' : 'replayed'}`,
        summary: `Task ${input.taskId} re-dispatched from run ${input.seededFromRunId} under lease ${input.leaseId}: ${input.message}`,
        status: input.ok ? 'ok' : 'failed',
        riskLevel: 'medium',
        approvalId: input.leaseId,
        artifacts: [],
        source: 'scheduler-engine',
        metadata: {
          brake: 'replay',
          mode: input.mode,
          seededFromRunId: input.seededFromRunId,
          taskId: input.taskId,
          leaseId: input.leaseId,
        },
      });
    } catch (error) { logger.debug('A receipt failure never blocks the replay result; the dispatch already recorded its own evidence in the run store.', error); }
  }
}

/**
 * Production wiring: the replay's approval lease audits into the one proof
 * ledger, the engine and run store come from the container, and the lease
 * lives in the shared grant store the engine's budget gate already reads.
 */
export function createDefaultScheduledRunReplayService(): ScheduledRunReplayService {
  const db = Database.getInstanceSync();
  const ledger = resolveProofLedgerOnce();
  const auditSink: ApprovalLeaseAuditSink = {
    logApprovalLeaseEvent: (event) => {
      ledger.append({
        runId: null,
        kind: 'approval',
        surface: 'scheduler',
        title: event.eventType === 'lease_granted'
          ? 'Scheduled replay lease granted'
          : `Scheduled replay lease ${event.eventType}`,
        summary: `${event.status}: ${event.reason} (lease ${event.leaseId}, tool ${event.toolQualifiedName})`,
        status: event.status === 'granted' || event.status === 'valid' ? 'ok' : 'info',
        riskLevel: 'low',
        approvalId: event.leaseId,
        artifacts: [],
        source: 'scheduler-replay',
        metadata: {
          leaseId: event.leaseId,
          subjectId: event.subjectId,
          workspaceId: event.workspaceId,
          toolQualifiedName: event.toolQualifiedName,
          riskClassAtGrant: event.riskClassAtGrant,
          auditCorrelationId: event.auditCorrelationId,
        },
      });
    },
  };

  return new ScheduledRunReplayService({
    engine: resolveSchedulerEngineOnce(),
    runRepository: new SchedulerRunRepository(db),
    leaseService: new ApprovalLeaseService(auditSink),
    proofLedger: ledger,
  });
}
