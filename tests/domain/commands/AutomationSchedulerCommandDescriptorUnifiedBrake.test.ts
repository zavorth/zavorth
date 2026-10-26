import {
  createAutomationSchedulerCommandDescriptor,
  type AutomationSchedulerCommandDeps,
} from '../../../src/domain/execution/infrastructure/commands/builtin/AutomationSchedulerCommandDescriptor.js';
import type { UnifiedBrakeOutcome } from '../../../src/domain/execution/application/services/scheduler/UnifiedSchedulerBrakeService.js';

function allOkOutcome(): UnifiedBrakeOutcome {
  return {
    allApplied: true,
    targets: [
      { system: 'scheduler_engine', ok: true },
      { system: 'autonomy_plane', ok: true },
      { system: 'maintenance_cycle', ok: true },
    ],
  };
}

function partialOutcome(): UnifiedBrakeOutcome {
  return {
    allApplied: false,
    targets: [
      { system: 'scheduler_engine', ok: true },
      { system: 'autonomy_plane', ok: false, error: 'control file locked' },
      { system: 'maintenance_cycle', ok: true },
    ],
  };
}

function buildDeps(outcome: UnifiedBrakeOutcome): {
  deps: AutomationSchedulerCommandDeps;
  engageAll: jest.Mock;
  releaseAll: jest.Mock;
  activateKillSwitch: jest.Mock;
  clearKillSwitch: jest.Mock;
} {
  const engageAll = jest.fn(() => outcome);
  const releaseAll = jest.fn(() => outcome);
  const activateKillSwitch = jest.fn();
  const clearKillSwitch = jest.fn();
  const deps: AutomationSchedulerCommandDeps = {
    engine: {
      listTasks: jest.fn().mockReturnValue([]),
      pauseTask: jest.fn(),
      resumeTask: jest.fn(),
      manualTrigger: jest.fn(),
      activateKillSwitch,
      clearKillSwitch,
      freezeScope: jest.fn(),
      unfreezeScope: jest.fn().mockReturnValue([]),
      listFrozenScopes: jest.fn().mockReturnValue([]),
    },
    runRepository: { listDeadLetterRuns: jest.fn().mockReturnValue([]) },
    replay: { replayRun: jest.fn() },
    unifiedBrake: { engageAll, releaseAll, status: jest.fn() },
  };
  return { deps, engageAll, releaseAll, activateKillSwitch, clearKillSwitch };
}

describe('AutomationSchedulerCommandDescriptor unified brake (U0.1)', () => {
  test('kill_switch engages every scheduling system through the unified brake', async () => {
    const { deps, engageAll, activateKillSwitch } = buildDeps(allOkOutcome());
    const descriptor = createAutomationSchedulerCommandDescriptor(deps);

    const result = await descriptor.execute({ action: 'kill_switch', reason: 'emergency stop' }, undefined);

    expect(result.success).toBe(true);
    expect(engageAll).toHaveBeenCalledWith('emergency stop', 'operator');
    expect(activateKillSwitch).not.toHaveBeenCalled();
    expect(result.message).toContain('scheduler_engine');
    expect(result.message).toContain('autonomy_plane');
    expect(result.message).toContain('maintenance_cycle');
  });

  test('kill_switch reports partial failure honestly', async () => {
    const { deps } = buildDeps(partialOutcome());
    const descriptor = createAutomationSchedulerCommandDescriptor(deps);

    const result = await descriptor.execute({ action: 'kill_switch' }, undefined);

    expect(result.success).toBe(false);
    expect(result.message).toContain('Failed to engage');
    expect(result.message).toContain('autonomy_plane');
  });

  test('clear_kill_switch releases every scheduling system through the unified brake', async () => {
    const { deps, releaseAll, clearKillSwitch } = buildDeps(allOkOutcome());
    const descriptor = createAutomationSchedulerCommandDescriptor(deps);

    const result = await descriptor.execute({ action: 'clear_kill_switch' }, undefined);

    expect(result.success).toBe(true);
    expect(releaseAll).toHaveBeenCalledWith('operator');
    expect(clearKillSwitch).not.toHaveBeenCalled();
    expect(result.message).toContain('maintenance_cycle');
  });

  test('without the unified brake the engine-only fallback is preserved', async () => {
    const engageAll = jest.fn();
    const deps: AutomationSchedulerCommandDeps = {
      engine: {
        listTasks: jest.fn().mockReturnValue([]),
        pauseTask: jest.fn(),
        resumeTask: jest.fn(),
        manualTrigger: jest.fn(),
        activateKillSwitch: jest.fn(),
        clearKillSwitch: jest.fn(),
        freezeScope: jest.fn(),
        unfreezeScope: jest.fn().mockReturnValue([]),
        listFrozenScopes: jest.fn().mockReturnValue([]),
      },
      runRepository: { listDeadLetterRuns: jest.fn().mockReturnValue([]) },
      replay: { replayRun: jest.fn() },
    };
    const descriptor = createAutomationSchedulerCommandDescriptor(deps);

    const result = await descriptor.execute({ action: 'kill_switch' }, undefined);

    expect(result.success).toBe(true);
    expect(engageAll).not.toHaveBeenCalled();
    expect(result.message).toContain('every scheduled dispatch is blocked');
  });
});
