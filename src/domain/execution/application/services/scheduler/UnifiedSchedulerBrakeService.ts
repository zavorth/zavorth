import { logger } from '../../../../../logger.js';
import type { SchedulerService } from '../SchedulerService.js';
import type { AutonomySchedulePlane } from '../AutonomySchedulePlane.js';
import type { MaintenanceAutomationService } from '../../../infrastructure/action/MaintenanceAutomationService.js';

/**
 * Unified scheduler brake (U0.1): one "stop everything" for every recurring
 * work system in the process. It owns no state of its own — it orchestrates
 * the three existing, independently persisted brakes so a single command
 * reaches all of them:
 *
 *  - the governed scheduler engine's kill switch (SQLite guardrails),
 *  - the autonomy schedule plane's kill switch (_control.json),
 *  - the maintenance cycle's persisted `enabled` flag.
 *
 * A brake that stops at the first failure would not be a brake: every target
 * is attempted, every failure is reported and logged loudly.
 */
export type UnifiedBrakeSystem = 'scheduler_engine' | 'autonomy_plane' | 'maintenance_cycle';

export interface UnifiedBrakeTargetResult {
  readonly system: UnifiedBrakeSystem;
  readonly ok: boolean;
  readonly error?: string;
}

export interface UnifiedBrakeOutcome {
  readonly allApplied: boolean;
  readonly targets: readonly UnifiedBrakeTargetResult[];
}

export interface UnifiedBrakeStatus {
  readonly schedulerEngine: boolean;
  readonly autonomyPlane: boolean;
  readonly maintenanceCycle: boolean;
}

export interface UnifiedSchedulerBrakeDeps {
  readonly engine: Pick<SchedulerService, 'activateKillSwitch' | 'clearKillSwitch' | 'isKillSwitchActive'>;
  readonly autonomyPlane: Pick<AutonomySchedulePlane, 'activateKillSwitch' | 'clearKillSwitch' | 'isKillSwitchActive'>;
  readonly maintenance: Pick<MaintenanceAutomationService, 'disable' | 'enable' | 'getStatus'>;
}

export class UnifiedSchedulerBrakeService {
  private readonly deps: UnifiedSchedulerBrakeDeps;

  public constructor(deps: UnifiedSchedulerBrakeDeps) {
    this.deps = deps;
  }

  public engageAll(reason?: string | null, requestedBy?: string | null): UnifiedBrakeOutcome {
    const targets: UnifiedBrakeTargetResult[] = [
      this.apply('scheduler_engine', () =>
        this.deps.engine.activateKillSwitch(reason ?? null, requestedBy ?? null)),
      this.apply('autonomy_plane', () =>
        this.deps.autonomyPlane.activateKillSwitch(requestedBy ?? 'operator')),
      this.apply('maintenance_cycle', () => {
        this.deps.maintenance.disable(requestedBy ?? null, reason ?? null);
      }),
    ];
    return this.finalize('engage', targets);
  }

  public releaseAll(requestedBy?: string | null): UnifiedBrakeOutcome {
    const targets: UnifiedBrakeTargetResult[] = [
      this.apply('scheduler_engine', () => this.deps.engine.clearKillSwitch(requestedBy ?? null)),
      this.apply('autonomy_plane', () => this.deps.autonomyPlane.clearKillSwitch(requestedBy ?? 'operator')),
      this.apply('maintenance_cycle', () => {
        this.deps.maintenance.enable(requestedBy ?? null, 'Unified scheduler brake released.');
      }),
    ];
    return this.finalize('release', targets);
  }

  public status(): UnifiedBrakeStatus {
    return {
      schedulerEngine: this.deps.engine.isKillSwitchActive(),
      autonomyPlane: this.deps.autonomyPlane.isKillSwitchActive(),
      maintenanceCycle: this.deps.maintenance.getStatus().enabled === false,
    };
  }

  private apply(system: UnifiedBrakeSystem, operation: () => void): UnifiedBrakeTargetResult {
    try {
      operation();
      return { system, ok: true };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[UnifiedSchedulerBrake] Failed on '${system}'.`, { error: message });
      return { system, ok: false, error: message };
    }
  }

  private finalize(operation: 'engage' | 'release', targets: UnifiedBrakeTargetResult[]): UnifiedBrakeOutcome {
    const allApplied = targets.every((target) => target.ok);
    if (!allApplied) {
      const failed = targets.filter((target) => !target.ok).map((target) => target.system);
      logger.error(`[UnifiedSchedulerBrake] Partial ${operation}: failed on ${failed.join(', ')}.`);
    }
    return { allApplied, targets };
  }
}
