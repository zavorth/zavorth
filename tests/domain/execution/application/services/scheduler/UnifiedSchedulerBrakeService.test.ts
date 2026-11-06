import { describe, expect, test } from '@jest/globals';
import {
  UnifiedSchedulerBrakeService,
  type UnifiedSchedulerBrakeDeps,
  type UnifiedBrakeSystem,
} from '../../../../../../src/domain/execution/application/services/scheduler/UnifiedSchedulerBrakeService.js';
import type { MaintenanceAutomationStatus } from '../../../../../../src/domain/execution/infrastructure/action/MaintenanceAutomationService.js';

type FailingSystem = UnifiedBrakeSystem | null;

function makeDeps(failing: FailingSystem = null): { deps: UnifiedSchedulerBrakeDeps; calls: string[] } {
  const calls: string[] = [];
  const deps: UnifiedSchedulerBrakeDeps = {
    engine: {
      activateKillSwitch: () => {
        calls.push('engine:engage');
        if (failing === 'scheduler_engine') throw new Error('engine store down');
      },
      clearKillSwitch: () => {
        calls.push('engine:release');
        if (failing === 'scheduler_engine') throw new Error('engine store down');
      },
      isKillSwitchActive: () => true,
    },
    autonomyPlane: {
      activateKillSwitch: () => {
        calls.push('plane:engage');
        if (failing === 'autonomy_plane') throw new Error('control file locked');
      },
      clearKillSwitch: () => {
        calls.push('plane:release');
        if (failing === 'autonomy_plane') throw new Error('control file locked');
      },
      isKillSwitchActive: () => true,
    },
    maintenance: {
      disable: () => {
        calls.push('maintenance:engage');
        if (failing === 'maintenance_cycle') throw new Error('state file read-only');
      },
      enable: () => {
        calls.push('maintenance:release');
        if (failing === 'maintenance_cycle') throw new Error('state file read-only');
      },
      // Test fake: only the `enabled` flag is consumed by the brake.
      getStatus: () => ({ enabled: false }) as unknown as MaintenanceAutomationStatus,
    },
  };
  return { deps, calls };
}

describe('UnifiedSchedulerBrakeService (U0.1)', () => {
  test('engages every scheduling system brake', () => {
    const { deps, calls } = makeDeps();
    const brake = new UnifiedSchedulerBrakeService(deps);

    const outcome = brake.engageAll('emergency', 'operator');

    expect(outcome.allApplied).toBe(true);
    expect(outcome.targets).toHaveLength(3);
    expect(outcome.targets.every((target) => target.ok)).toBe(true);
    expect(calls).toEqual(['engine:engage', 'plane:engage', 'maintenance:engage']);
  });

  test('a failing target never skips the other brakes', () => {
    const { deps, calls } = makeDeps('autonomy_plane');
    const brake = new UnifiedSchedulerBrakeService(deps);

    const outcome = brake.engageAll('emergency', 'operator');

    expect(outcome.allApplied).toBe(false);
    expect(calls).toEqual(['engine:engage', 'plane:engage', 'maintenance:engage']);
    const failed = outcome.targets.find((target) => !target.ok);
    expect(failed?.system).toBe('autonomy_plane');
    expect(failed?.error).toBe('control file locked');
  });

  test('releases every scheduling system brake', () => {
    const { deps, calls } = makeDeps();
    const brake = new UnifiedSchedulerBrakeService(deps);

    const outcome = brake.releaseAll('operator');

    expect(outcome.allApplied).toBe(true);
    expect(calls).toEqual(['engine:release', 'plane:release', 'maintenance:release']);
  });

  test('reports per-system brake status', () => {
    const { deps } = makeDeps();
    const brake = new UnifiedSchedulerBrakeService(deps);

    const status = brake.status();

    expect(status.schedulerEngine).toBe(true);
    expect(status.autonomyPlane).toBe(true);
    expect(status.maintenanceCycle).toBe(true);
  });
});
