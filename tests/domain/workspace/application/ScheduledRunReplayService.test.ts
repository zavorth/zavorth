import {
  ScheduledRunReplayService,
  type ScheduledRunReplayDeps,
} from '../../../../src/domain/workspace/application/ScheduledRunReplayService.js';
import { type ZavorthScheduledTaskRunRecord } from '../../../../src/domain/ecosystem/application/contracts/ZavorthScheduledTaskContract.js';

function buildRun(overrides: Partial<ZavorthScheduledTaskRunRecord> = {}): ZavorthScheduledTaskRunRecord {
  return {
    id: 'run-old-1',
    taskId: 'task-1',
    status: 'failed',
    startedAt: '2026-10-05T08:00:00.000Z',
    completedAt: '2026-10-05T08:00:03.000Z',
    durationMs: 3_000,
    sessionId: null,
    deliveryStatus: 'skipped',
    retryAttempt: 0,
    output: null,
    error: 'boom',
    ...overrides,
  };
}

function buildDeps(run: ZavorthScheduledTaskRunRecord | null) {
  const deps: ScheduledRunReplayDeps = {
    engine: {
      getTask: jest.fn().mockReturnValue({
        id: 'task-1',
        command: 'run the sweep',
        intent_text: 'Sweep',
        status: 'paused',
      }),
      manualTrigger: jest.fn().mockResolvedValue({
        ok: true,
        message: 'Task executed successfully',
        runId: 'run-new-1',
        sessionId: 'sess-new',
      }),
    },
    runRepository: {
      getRunById: jest.fn().mockReturnValue(run),
    },
    leaseService: {
      grantLease: jest.fn().mockImplementation((params: Record<string, unknown>) => ({
        leaseId: `lease-${String(params.subjectId)}`,
        subjectId: String(params.subjectId),
        workspaceId: String(params.workspaceId),
        toolQualifiedName: String(params.toolQualifiedName),
        toolFingerprint: String(params.toolFingerprint),
        riskClassAtGrant: String(params.riskClass),
        allowedOperations: params.allowedOperations as string[],
        createdAt: new Date().toISOString(),
        expiresAt: new Date().toISOString(),
        grantReason: String(params.grantReason),
        grantSource: String(params.grantSource),
        auditCorrelationId: String(params.auditCorrelationId),
      })),
    },
    proofLedger: {
      append: jest.fn().mockImplementation(() => ({ id: 'proof-1' })),
    },
  };
  return deps;
}

describe('ScheduledRunReplayService', () => {
  it('seeds a new run from the old one under a scoped approval lease', async () => {
    const deps = buildDeps(buildRun());
    const service = new ScheduledRunReplayService(deps);

    const outcome = await service.replayRun('run-old-1', { requestedBy: 'mara' });

    expect(outcome.ok).toBe(true);
    expect(outcome).toMatchObject({
      seededFromRunId: 'run-old-1',
      taskId: 'task-1',
      leaseId: 'lease-scheduled-task:task-1',
      runId: 'run-new-1',
      sessionId: 'sess-new',
    });

    // The lease must speak the exact keys the engine's budget gate reads:
    // same subject, workspace, and tool, or the gate would never see it.
    expect(deps.leaseService.grantLease).toHaveBeenCalledWith(expect.objectContaining({
      subjectId: 'scheduled-task:task-1',
      workspaceId: 'scheduled-tasks',
      toolQualifiedName: 'scheduled_task_dispatch',
      allowedOperations: ['dispatch'],
      grantSource: 'user_confirmed',
    }));
    expect(deps.leaseService.grantLease).toHaveBeenCalledWith(expect.objectContaining({
      grantReason: expect.stringContaining('Replay of scheduled run run-old-1 requested by mara'),
    }));
    expect(deps.engine.manualTrigger).toHaveBeenCalledWith('task-1');

    expect(deps.proofLedger?.append).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Scheduled run replayed',
      approvalId: 'lease-scheduled-task:task-1',
      metadata: expect.objectContaining({
        brake: 'replay',
        seededFromRunId: 'run-old-1',
      }),
    }));
  });

  it('requeues only dead-lettered runs and says so honestly otherwise', async () => {
    const dead = buildDeps(buildRun({ status: 'timed_out' }));
    const deadService = new ScheduledRunReplayService(dead);
    const deadOutcome = await deadService.replayRun('run-old-1', { mode: 'requeue' });
    expect(deadOutcome.ok).toBe(true);
    expect(dead.leaseService.grantLease).toHaveBeenCalledWith(expect.objectContaining({
      grantReason: expect.stringContaining('Requeue of scheduled run run-old-1'),
    }));

    const alive = buildDeps(buildRun({ status: 'success' }));
    const aliveService = new ScheduledRunReplayService(alive);
    const aliveOutcome = await aliveService.replayRun('run-old-1', { mode: 'requeue' });
    expect(aliveOutcome.ok).toBe(false);
    expect(aliveOutcome.message).toContain("is 'success', not dead-lettered");
    expect(alive.leaseService.grantLease).not.toHaveBeenCalled();
    expect(alive.engine.manualTrigger).not.toHaveBeenCalled();
  });

  it('refuses replays of runs or tasks that no longer exist', async () => {
    const missingRun = buildDeps(null);
    const missingRunService = new ScheduledRunReplayService(missingRun);
    const missingRunOutcome = await missingRunService.replayRun('run-ghost');
    expect(missingRunOutcome.ok).toBe(false);
    expect(missingRunOutcome.message).toContain("was not found");

    const deps = buildDeps(buildRun());
    (deps.engine.getTask as ReturnType<typeof jest.fn>).mockReturnValue(null);
    const missingTaskService = new ScheduledRunReplayService(deps);
    const missingTaskOutcome = await missingTaskService.replayRun('run-old-1');
    expect(missingTaskOutcome.ok).toBe(false);
    expect(missingTaskOutcome.message).toContain('no longer exists');
  });

  it('carries the dispatch failure through without inventing success', async () => {
    const deps = buildDeps(buildRun());
    (deps.engine.manualTrigger as ReturnType<typeof jest.fn>).mockResolvedValue({
      ok: false,
      message: 'budget boundary: daily shell allowance exhausted',
      runId: 'run-refused',
      sessionId: null,
    });
    const service = new ScheduledRunReplayService(deps);

    const outcome = await service.replayRun('run-old-1');

    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('budget boundary');
    expect(deps.proofLedger?.append).toHaveBeenCalledWith(expect.objectContaining({
      status: 'failed',
    }));
  });
});
