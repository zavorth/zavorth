import { config } from '../shared/config/index.js';
import type { CapabilityLifecycleService } from '../domain/ecosystem/application/CapabilityLifecycleService.js';
import type { RuntimeArtifactMaintenanceService } from '../domain/workspace/application/RuntimeArtifactMaintenanceService.js';
import type { RuntimeLogMaintenanceService } from '../domain/infrastructure/application/RuntimeLogMaintenanceService.js';
import type { SkillCuratorPlaneService } from '../domain/ecosystem/skills/SkillCuratorPlaneService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { DORMANT_BOOT_CAPABILITIES } from './bootstrapFoundation.CoreServices.js';
import { errorMessage } from '../logger.js';

/**
 * Periodic runtime maintenance loop: oversized log rotation, visual smoke
 * profile cleanup, idle capability expiry, dormant capability cleanup and
 * the opportunistic skill curator run. The timer is cleared by the
 * foundation's stopRuntimeMaintenance teardown.
 */
export function createFoundationRuntimeMaintenanceTimer(services: {
  runtimeLogMaintenanceService: RuntimeLogMaintenanceService;
  runtimeArtifactMaintenanceService: RuntimeArtifactMaintenanceService;
  capabilityLifecycleService: CapabilityLifecycleService;
  skillCuratorPlaneService: SkillCuratorPlaneService;
  logRepo: LogRepository;
  /** Runs on every maintenance tick, after the built-in housekeeping. */
  onMaintenanceTick?: () => void;
}): { stop(): void } {
  const {
    runtimeLogMaintenanceService,
    runtimeArtifactMaintenanceService,
    capabilityLifecycleService,
    skillCuratorPlaneService,
    logRepo,
  } = services;

  let runtimeMaintenanceTimer: ReturnType<typeof setInterval> | null = null;
  const runRuntimeMaintenance = () => {
    runtimeLogMaintenanceService.rotateOversizedLogs();
    runtimeArtifactMaintenanceService.cleanupVisualSmokeProfiles();
    capabilityLifecycleService.expireIdleCapabilities();
    capabilityLifecycleService.cleanupDormantCapabilityArtifacts(DORMANT_BOOT_CAPABILITIES);
    void skillCuratorPlaneService
      .maybeRunCurator({
        idleForSeconds: config.skillsCuratorMinIdleHours * 3600,
        reason: 'runtime-maintenance',
        triggeredBy: 'bootstrap-maintenance',
      })
      .catch((error: unknown) => {
        logRepo.log('warn', 'SkillCurator', `Skill maintenance failed: ${errorMessage(error)}`);
      });

    // A tick hook that throws must not stop the housekeeping it runs after, and
    // must not surface as an unhandled rejection from a timer nobody awaits.
    try {
      services.onMaintenanceTick?.();
    } catch (error: unknown) {
      logRepo.log('warn', 'Sentinel', `Maintenance tick failed: ${errorMessage(error)}`);
    }
  };

  if (config.runtimeMaintenanceIntervalMs > 0) {
    runtimeMaintenanceTimer = setInterval(runRuntimeMaintenance, config.runtimeMaintenanceIntervalMs);
    runtimeMaintenanceTimer.unref?.();
  }

  return {
    /**
     * Runs one maintenance pass now.
     *
     * Exposed because the interval is unref'd and a caller that wants the work
     * done - a shutdown path, an operator command, a test - should not have to
     * wait for the clock.
     */
    runOnce: runRuntimeMaintenance,
    stop() {
      if (!runtimeMaintenanceTimer) {
        return;
      }

      clearInterval(runtimeMaintenanceTimer);
      runtimeMaintenanceTimer = null;
    },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
