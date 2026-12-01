import { initializeConnectorRegistry } from '../core/ConnectorRegistryWrapper.js';
import { RuntimeArtifactMaintenanceService } from '../domain/workspace/application/RuntimeArtifactMaintenanceService.js';
import { RuntimeLogMaintenanceService } from '../domain/infrastructure/application/RuntimeLogMaintenanceService.js';
import { ServiceCompositionRoot } from './ServiceCompositionRoot.js';
import { composeOperatorSurface } from './operatorSurfaceComposition.js';
import { ensureProviderPluginsLoaded } from '../domain/providers/infrastructure/plugin/ProviderPluginDiscovery.js';
import { logger } from '../logger.js';
import { initializeBootstrapFoundation, runCapabilityPreflight, startRemoteRuntimeServices } from './bootstrapFoundation.js';
import {
  registerBootstrapFoundationServices,
  resolveBootstrapFoundationFromContainer,
} from './bootstrapFoundationComposition.js';
import { attachCompanionToScheduler, registerCompanionServices } from './companionComposition.js';
import { registerSparkServices, registerCrmServices, registerContainerEngineSubsystemInRegistry } from './sparkComposition.js';
import { composeSurfaceRuntime, registerShutdownHandlers, startChannelGateways, startZavorthControlSurface, startRuntimeWatchers } from './bootstrapSurface.js';
import { createBootstrapSupervisor, printBootstrapBanner, runInitialRuntimeMaintenance } from './bootstrapSupervisor.js';
import { configureRuntimeMemoryScope } from './memoryScopeComposition.js';

export async function bootstrapZavorthRuntime(): Promise<void> {
  printBootstrapBanner();

  // Composition root first: environment-derived defaults and disposable
  // core-service registrations precede anything that could read them.
  ServiceCompositionRoot.bootstrap();

  // The memory scope is a runtime-wide concern: every surface writes through
  // it, so it is wired before any surface is composed.
  configureRuntimeMemoryScope();

  try {
    await ensureProviderPluginsLoaded();
  } catch (error: unknown) {
    logger.warn('[Bootstrap] Provider plugin discovery failed; continuing with built-in providers.', {
      error: error instanceof Error ? error.message : String(error),
    });
  }

  const supervisor = createBootstrapSupervisor();
  const runtimeArtifactMaintenanceService = new RuntimeArtifactMaintenanceService();
  const runtimeLogMaintenanceService = new RuntimeLogMaintenanceService();
  runInitialRuntimeMaintenance(runtimeArtifactMaintenanceService, runtimeLogMaintenanceService);

  const containerFoundation = resolveBootstrapFoundationFromContainer();
  const foundation = containerFoundation
    ?? await initializeBootstrapFoundation(
      runCapabilityPreflight(),
      runtimeArtifactMaintenanceService,
      runtimeLogMaintenanceService,
    );
  registerBootstrapFoundationServices(foundation);
  
  // Initialize plugin-based connector system
  await initializeConnectorRegistry();
  
  // The always-on companion registers its services right after the
  // foundation: vigilance, board, coordinator, brief (all lazy tokens).
  registerCompanionServices();
  // Spark registry for @thea/@spark mentions and spark management
  registerSparkServices();
  // Container Runtime Manager (7 engines: Docker, Podman, Firecracker, LocalJail, Wasm, Desktop, RemoteSSH)
  registerCrmServices();
  // Register container-engine subsystem so meta-tools (system_config, selfmod,
  // knowledge) can read and steer the CRM engine through natural language.
  registerContainerEngineSubsystemInRegistry();

  composeOperatorSurface({
    logRepo: foundation.logRepo,
    taskManager: foundation.taskManager,
    mcpRuntimeService: foundation.mcpRuntime,
    mcpCapabilityControlPlaneService: foundation.mcpCapabilityControlPlaneService,
    unifiedGateway: foundation.unifiedGateway ?? null,
    agentGateway: foundation.agentGateway,
    toolRuntime: foundation.toolRuntime,
    pluginOs: foundation.pluginOs,
  });
  const botGateway = await startZavorthControlSurface(foundation, supervisor);
  const runtimeServices = await startRemoteRuntimeServices(foundation, supervisor);
  const surfaceRuntime = composeSurfaceRuntime(foundation, botGateway);
  await startRuntimeWatchers(foundation, surfaceRuntime);
  // The companion attaches its scheduler cycles (vigilance/brief), its
  // vigilance sources (curated + born-vigilant synthesis) and the ask
  // notifier once the surface runtime exists - never before the bus.
  attachCompanionToScheduler();

  if (supervisor.supervisedIpcEnabled) {
    foundation.logRepo.log(
      'info',
      'Bootstrap',
      'Running under Host Supervisor. Signaling boot_success before channel gateway startup.',
    );
    supervisor.markBootReady();
  }

  registerShutdownHandlers(foundation, runtimeServices, surfaceRuntime, supervisor);
  await startChannelGateways(foundation, surfaceRuntime, supervisor);
}

/**
 * Entry point quando este módulo é executado diretamente (ex: dentro de
 * container Docker via `node src/bootstrap/bootstrapRuntime.js`).
 * Permite que o Zavorth "nasça em Docker" como opção de instalação.
 */
const isMain = process.argv[1]?.includes('bootstrapRuntime') ?? false;

if (isMain && !module.parent) {
  void bootstrapZavorthRuntime().catch((error: unknown) => {
    logger.error('[Bootstrap] Erro fatal na inicialização', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  });
}
