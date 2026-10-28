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
import { composeSurfaceRuntime, registerShutdownHandlers, startChannelGateways, startZavorthControlSurface, startRuntimeWatchers } from './bootstrapSurface.js';
import { createBootstrapSupervisor, printBootstrapBanner, runInitialRuntimeMaintenance } from './bootstrapSupervisor.js';

export async function bootstrapZavorthRuntime(): Promise<void> {
  printBootstrapBanner();

  // Composition root first: environment-derived defaults and disposable
  // core-service registrations precede anything that could read them.
  ServiceCompositionRoot.bootstrap();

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
  // The always-on companion registers its services right after the
  // foundation: vigilance, board, coordinator, brief (all lazy tokens).
  registerCompanionServices();

  composeOperatorSurface({
    logRepo: foundation.logRepo,
    taskManager: foundation.taskManager,
    mcpRuntimeService: foundation.mcpRuntime,
    mcpCapabilityControlPlaneService: foundation.mcpCapabilityControlPlaneService,
    legacyUnifiedGateway: foundation.legacyUnifiedGateway ?? null,
    agentGateway: foundation.agentGateway,
    toolRuntime: foundation.toolRuntime,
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
