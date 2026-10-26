import { CapabilityLifecycleService } from '../domain/ecosystem/application/CapabilityLifecycleService.js';
import { ConfigVersioningService } from '../domain/infrastructure/application/ConfigVersioningService.js';
import { MaintenanceAutomationService } from '../../src/domain/execution/infrastructure/action/MaintenanceAutomationService.js';
import { OperationsActionService } from '../../src/domain/execution/infrastructure/action/OperationsActionService.js';
import { RuntimeProfileService } from '../../src/domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import { SkillCuratorPlaneService } from '../domain/ecosystem/skills/SkillCuratorPlaneService.js';
import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';

export const DORMANT_BOOT_CAPABILITIES = ['remote', 'qa', 'sandbox', 'public-tunnel'];

export type FoundationCoreServices = {
  runtimeProfileService: RuntimeProfileService;
  capabilityLifecycleService: CapabilityLifecycleService;
  configVersioningService: ConfigVersioningService;
  maintenanceAutomation: MaintenanceAutomationService;
  skillCuratorPlaneService: SkillCuratorPlaneService;
  dormantCapabilityCleanup: ReturnType<CapabilityLifecycleService['cleanupDormantCapabilityArtifacts']>;
};

/**
 * Core runtime services constructed before any plane, gateway or sidecar:
 * the runtime profile, the capability lifecycle service (with its dormant
 * capability cleanup at boot), config versioning, operations actions,
 * maintenance automation and the skill curator plane.
 */
export function createFoundationCoreServices(logRepo: LogRepository): FoundationCoreServices {
  const runtimeProfileService = new RuntimeProfileService();
  const capabilityLifecycleService = new CapabilityLifecycleService({
    runtimeProfileService,
  });
  const dormantCapabilityCleanup =
    capabilityLifecycleService.cleanupDormantCapabilityArtifacts(DORMANT_BOOT_CAPABILITIES);
  const configVersioningService = new ConfigVersioningService();
  const operationsActionService = new OperationsActionService(logRepo);
  const maintenanceAutomation = new MaintenanceAutomationService(operationsActionService, logRepo);
  const skillCuratorPlaneService = new SkillCuratorPlaneService();

  capabilityLifecycleService.markCapabilityState(
    'core-runtime',
    'active',
    `Boot active no profile ${runtimeProfileService.getProfile()}.`,
  );

  return {
    runtimeProfileService,
    capabilityLifecycleService,
    configVersioningService,
    maintenanceAutomation,
    skillCuratorPlaneService,
    dormantCapabilityCleanup,
  };
}
