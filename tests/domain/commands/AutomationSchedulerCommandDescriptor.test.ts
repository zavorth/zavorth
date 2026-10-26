import {
  createAutomationSchedulerCommandDescriptor,
  type AutomationSchedulerCommandDeps,
} from '../../../src/domain/execution/infrastructure/commands/builtin/AutomationSchedulerCommandDescriptor.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.js';

function buildDeps(): AutomationSchedulerCommandDeps {
  return {
    engine: {
      listTasks: jest.fn().mockReturnValue([
        { id: 'task-1', intent_text: 'Sweep', command: 'sweep', status: 'active' },
      ]),
      pauseTask: jest.fn().mockImplementation((id: string, reason?: string | null) => ({
        id,
        intent_text: 'Sweep',
        status: 'paused',
        paused_reason: reason ?? null,
      })),
      resumeTask: jest.fn().mockImplementation((id: string) => ({
        id,
        intent_text: 'Sweep',
        status: 'active',
        paused_reason: null,
      })),
      manualTrigger: jest.fn().mockResolvedValue({
        ok: true,
        message: 'Task executed successfully',
        runId: 'run-2',
        sessionId: 'sess-2',
      }),
      activateKillSwitch: jest.fn(),
      clearKillSwitch: jest.fn(),
      freezeScope: jest.fn(),
      unfreezeScope: jest.fn().mockReturnValue([]),
      listFrozenScopes: jest.fn().mockReturnValue([]),
    },
    runRepository: {
      listDeadLetterRuns: jest.fn().mockReturnValue([
        { id: 'run-dead-1', taskId: 'task-1', status: 'failed' },
      ]),
    },
    replay: {
      replayRun: jest.fn().mockImplementation(async (
        runId: string,
        input: { requestedBy?: string | null; mode?: 'replay' | 'requeue' },
      ) => ({
        ok: true,
        message: 'Task executed successfully',
        seededFromRunId: runId,
        taskId: 'task-1',
        leaseId: `lease-${input.mode === 'requeue' ? 'requeue' : 'replay'}`,
        runId: 'run-2',
        sessionId: 'sess-2',
      })),
    },
  };
}

function buildRegistry(deps: AutomationSchedulerCommandDeps): UniversalCommandRegistry {
  const registry = new UniversalCommandRegistry();
  registry.register(createAutomationSchedulerCommandDescriptor(deps));
  return registry;
}

describe('automation.scheduler universal command', () => {
  it('pauses and resumes by task id with localized confirmations', async () => {
    const deps = buildDeps();
    const registry = buildRegistry(deps);

    const paused = await registry.executeByAlias('automation', { action: 'pause', jobId: 'task-1' });
    expect(paused.success).toBe(true);
    expect(paused.message).toContain('paused');
    expect(deps.engine.pauseTask).toHaveBeenCalledWith('task-1', 'paused via universal command by operator');

    const resumed = await registry.executeByAlias('/sched', { action: 'resume', jobId: 'task-1' });
    expect(resumed.success).toBe(true);
    expect(resumed.message).toContain('resumed');
  });

  it('triggers live and dry-run dispatches through the same engine port', async () => {
    const deps = buildDeps();
    const registry = buildRegistry(deps);

    const live = await registry.executeByAlias('automation', { action: 'trigger', jobId: 'task-1' });
    expect(live.success).toBe(true);
    expect(deps.engine.manualTrigger).toHaveBeenCalledWith('task-1', { dryRun: false });

    const preview = await registry.executeByAlias('automation', { action: 'dry_run', jobId: 'task-1' });
    expect(preview.success).toBe(true);
    expect(deps.engine.manualTrigger).toHaveBeenCalledWith('task-1', { dryRun: true });
  });

  it('replays and requeues runs through the leased replay service', async () => {
    const deps = buildDeps();
    const registry = buildRegistry(deps);

    const replay = await registry.executeByAlias('automation', {
      action: 'replay',
      runId: 'run-old-1',
      requestedBy: 'mara',
    });
    expect(replay.success).toBe(true);
    expect(deps.replay.replayRun).toHaveBeenCalledWith('run-old-1', {
      requestedBy: 'mara',
      mode: 'replay',
    });
    expect(replay.data).toMatchObject({ seededFromRunId: 'run-old-1', leaseId: 'lease-replay' });

    const requeue = await registry.executeByAlias('automation', {
      action: 'requeue',
      runId: 'run-dead-1',
    });
    expect(requeue.success).toBe(true);
    expect(deps.replay.replayRun).toHaveBeenCalledWith('run-dead-1', {
      requestedBy: 'operator',
      mode: 'requeue',
    });
  });

  it('lists tasks and dead-lettered runs from the run store', async () => {
    const deps = buildDeps();
    const registry = buildRegistry(deps);

    const listed = await registry.executeByAlias('automation', { action: 'list' });
    expect(listed.success).toBe(true);
    expect(listed.message).toContain('1 scheduled task');

    const dead = await registry.executeByAlias('automation', { action: 'dead_letter', jobId: 'task-1' });
    expect(dead.success).toBe(true);
    expect(deps.runRepository.listDeadLetterRuns).toHaveBeenCalledWith('task-1', 25);
  });

  it('refuses missing ids with typed errors instead of guessing', async () => {
    const deps = buildDeps();
    const registry = buildRegistry(deps);

    const noJob = await registry.executeByAlias('automation', { action: 'pause' });
    expect(noJob.success).toBe(false);
    expect(noJob.error).toBe('MISSING_JOB_ID');

    const noRun = await registry.executeByAlias('automation', { action: 'replay' });
    expect(noRun.success).toBe(false);
    expect(noRun.error).toBe('MISSING_RUN_ID');
  });

  it('operates the emergency brakes every surface shares', async () => {
    const deps = buildDeps();
    const registry = buildRegistry(deps);

    const active = await registry.executeByAlias('automation', {
      action: 'kill_switch',
      reason: 'incident review',
      requestedBy: 'mara',
    });
    expect(active.success).toBe(true);
    expect(deps.engine.activateKillSwitch).toHaveBeenCalledWith('incident review', 'mara');

    const cleared = await registry.executeByAlias('automation', { action: 'clear_kill_switch' });
    expect(cleared.success).toBe(true);
    expect(deps.engine.clearKillSwitch).toHaveBeenCalledWith('operator');

    const frozen = await registry.executeByAlias('automation', {
      action: 'freeze_scope',
      scopeTag: 'reports',
    });
    expect(frozen.success).toBe(true);
    expect(deps.engine.freezeScope).toHaveBeenCalledWith('reports', 'operator');
    expect(frozen.data).toMatchObject({ scope: 'reports' });

    const noScope = await registry.executeByAlias('automation', { action: 'unfreeze_scope' });
    expect(noScope.success).toBe(false);
    expect(noScope.error).toBe('MISSING_SCOPE_TAG');
  });
});
