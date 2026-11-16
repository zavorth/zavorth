import { ServiceRegistry } from './ServiceRegistry.js';
import { registerDynamicToken } from './ServiceTokens.js';
import { SparkRegistryToken } from './sparkRegistryToken.js';
import { SparkRegistryService } from '../domain/ecosystem/sparks/application/services/SparkRegistryService.js';
import { logger } from '../logger.js';
import { EngineRegistryService } from '../domain/container-runtime/application/EngineRegistryService.js';
import { ContainerRuntimeManager } from '../domain/container-runtime/application/ContainerRuntimeManager.js';
import { HealthMonitorService } from '../domain/container-runtime/application/HealthMonitorService.js';
import { EngineSelector } from '../domain/container-runtime/domain/services/EngineSelector.js';
import { registerAllContainerEngines } from '../domain/container-runtime/infrastructure/engines/ContainerRuntimeEngineRegistry.js';
import { SubsystemRegistry } from '../domain/governance/infrastructure/self-modification/SubsystemRegistry.js';
import { registerContainerEngineSubsystem } from './containerEngineSubsystemWiring.js';
import { registerSandboxProvisioningSubsystem } from './sandboxProvisioningSubsystemWiring.js';

export { SparkRegistryToken };

/**
 * Service token keys for the CRM (Container Runtime Manager) stack.
 */
export const CrmTokens = {
  EngineRegistry: registerDynamicToken<EngineRegistryService>('crm.engineRegistry'),
  ContainerRuntimeManager: registerDynamicToken<ContainerRuntimeManager>('crm.containerRuntimeManager'),
  HealthMonitor: registerDynamicToken<HealthMonitorService>('crm.healthMonitor'),
} as const;

/**
 * SubsystemRegistry shared between the CRM bootstrap and the
 * system_config meta-tool. Created on first access; used to register the
 * container-engine subsystem so that meta-tools can read and steer the CRM
 * engine through natural language.
 */
let subsystemRegistry: SubsystemRegistry | null = null;

/**
 * Returns the shared SubsystemRegistry, creating it on first access.
 */
export function getSubsystemRegistry(): SubsystemRegistry {
  if (!subsystemRegistry) {
    subsystemRegistry = new SubsystemRegistry();
  }
  return subsystemRegistry;
}

/**
 * Registers the ContainerEngineSubsystem into the shared SubsystemRegistry
 * so that system_config can inspect and change the active container engine.
 * Must be called after registerCrmServices().
 */
export function registerContainerEngineSubsystemInRegistry(): void {
  const registry = getSubsystemRegistry();
  const engineRegistry = ServiceRegistry.has(CrmTokens.EngineRegistry)
    ? (ServiceRegistry.get(CrmTokens.EngineRegistry) as EngineRegistryService)
    : null;
  const crm = ServiceRegistry.has(CrmTokens.ContainerRuntimeManager)
    ? (ServiceRegistry.get(CrmTokens.ContainerRuntimeManager) as ContainerRuntimeManager)
    : null;
  registerContainerEngineSubsystem(registry, crm, engineRegistry);
}

/**
 * Registers the SparkRegistryService as a singleton in the ServiceRegistry.
 * This makes the spark registry available globally for mention resolution
 * (@thea, @coder, etc.) across all surfaces (channels, bot, CLI, etc.).
 */
export function registerSparkServices(): void {
  ServiceRegistry.registerOnce(SparkRegistryToken, () => {
    const registry = new SparkRegistryService();
    // Ensure Thea spark exists (isolationMode='desktop')
    registry.getOrCreateTheaSpark();
    // Migrate any legacy companion mode state
    registry.migrateCompanionModeIfNeeded().catch((error: unknown) => {
      logger.warn('[Spark] Legacy companion mode migration failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    });
    return registry;
  });

  logger.info('[Spark] SparkRegistryService registered with Thea spark (isolationMode=desktop).');
}

/**
 * Registers the full Container Runtime Manager stack:
 * 1. All 7 container engines (Docker, Podman, Firecracker, LocalJail, Wasm, Desktop, RemoteSSH)
 * 2. EngineRegistryService
 * 3. HealthMonitorService
 * 4. ContainerRuntimeManager
 *
 * This is called once at bootstrap. Consumers resolve IContainerRuntimeManager
 * from the ServiceRegistry and never import concrete engines.
 */
export function registerCrmServices(): void {
  // Engine registry
  ServiceRegistry.registerOnce(CrmTokens.EngineRegistry, () => {
    const registry = new EngineRegistryService();
    registerAllContainerEngines(registry);
    return registry;
  });

  // Health monitor
  ServiceRegistry.registerOnce(CrmTokens.HealthMonitor, () => {
    return new HealthMonitorService();
  });

  // Container runtime manager (orchestrates engines + fallback + health)
  ServiceRegistry.registerOnce(CrmTokens.ContainerRuntimeManager, () => {
    const engineRegistry = ServiceRegistry.get(CrmTokens.EngineRegistry) as EngineRegistryService;
    const healthMonitor = ServiceRegistry.get(CrmTokens.HealthMonitor) as HealthMonitorService;
    const selector = new EngineSelector();
    return new ContainerRuntimeManager(engineRegistry, selector, healthMonitor);
  });

  // Register the container-engine and sandbox-provisioning subsystems into the
  // shared SubsystemRegistry so system_config can inspect and govern them.
  registerContainerEngineSubsystemInRegistry();
  const registry = getSubsystemRegistry();
  const crm = ServiceRegistry.has(CrmTokens.ContainerRuntimeManager)
    ? (ServiceRegistry.get(CrmTokens.ContainerRuntimeManager) as ContainerRuntimeManager)
    : null;
  registerSandboxProvisioningSubsystem(registry, crm);

  logger.info('[CRM] Container Runtime Manager stack registered (7 engines).');
}

/**
 * Resolves the SparkRegistryService from the registry.
 * Returns null if not yet registered.
 */
export function resolveSparkRegistry(): SparkRegistryService | null {
  if (!ServiceRegistry.has(SparkRegistryToken)) {
    return null;
  }
  return ServiceRegistry.get(SparkRegistryToken);
}

/**
 * Resolves the ContainerRuntimeManager from the registry.
 * Returns null if not yet registered.
 */
export function resolveContainerRuntimeManager(): ContainerRuntimeManager | null {
  if (!ServiceRegistry.has(CrmTokens.ContainerRuntimeManager)) {
    return null;
  }
  return ServiceRegistry.get(CrmTokens.ContainerRuntimeManager);
}
