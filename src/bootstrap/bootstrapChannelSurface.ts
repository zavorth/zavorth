import { envBoolean } from '@zavorth/config/runtimeEnv';
import { logger } from '../logger.js';
import { loadChannelGatewayModules } from '../domain/channels/infrastructure/gateway/loadChannelGatewayModules.js';
import { getChannelPluginRegistry } from '../domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { readChannelPluginCatalogRaw } from '../domain/channels/infrastructure/gateway/channelPluginCatalogFile.js';
import { parseChannelPluginCatalog } from '../domain/channels/application/plugins/ChannelPluginCatalogContract.js';
import { RuntimeProfileService } from '../domain/execution/infrastructure/scheduler/RuntimeProfileService.js';
import { defaultChannelGatewayRegistry } from '../domain/channels/infrastructure/gateway/ChannelGatewayRegistry.js';
import { attachProactivePushToChannelRegistry } from '../domain/channels/application/ProactivePushChannelBridge.js';
import { registerCoreRuntimeServicesOnKernel } from '../domain/ecosystem/plugins/ZavorthKernelBuiltinBridges.js';
import type { IBotGateway } from '../domain/channels/domain/contracts/IBotGateway.js';
import type {
  BootstrapFoundation,
  BootstrapSupervisor,
} from './bootstrapTypes.js';

/**
 * Compose the primary control-surface gateway (Phase P8/S0 — generic boot).
 *
 * This bootstrap names ZERO channels. The declarative catalog
 * (config/channel-plugin-catalog.json) is the single activation source: it
 * declares which plugins are enabled and which one owns the primary control
 * surface. The unified registry resolves the primary plugin and this file
 * constructs its surface gateway polymorphically — the same path any channel
 * takes, with no privilege for any of them.
 *
 * Fail-closed: a missing/invalid catalog, a catalog drift, or a primary
 * plugin without a surface factory aborts the boot with a precise error
 * instead of guessing.
 */
export async function startZavorthControlSurface(
  foundation: BootstrapFoundation,
  supervisor: BootstrapSupervisor,
): Promise<IBotGateway> {
  const rawCatalog = readChannelPluginCatalogRaw();
  const parsedCatalog = parseChannelPluginCatalog(rawCatalog);
  const activeProfile = new RuntimeProfileService().getProfile();
  const primaryIds = parsedCatalog.plugins
    .filter((entry) => entry.enabled && entry.primary)
    .map((entry) => entry.id);
  const enabledIds = parsedCatalog.plugins
    .filter((entry) => entry.enabled)
    .map((entry) => entry.id);
  const fastBoot = envBoolean('ZAVORTH_FAST_BOOT');

  let loadedOnlyIds: readonly string[] | undefined;
  if ((fastBoot || activeProfile === 'core') && primaryIds.length > 0) {
    loadedOnlyIds = primaryIds;
    await loadChannelGatewayModules({ onlyIds: primaryIds });
    logger.info(`[BOOT] fast channel lazy-load active (${primaryIds.join(', ')}).`);
  } else if (enabledIds.length > 0) {
    loadedOnlyIds = enabledIds;
    await loadChannelGatewayModules({ onlyIds: enabledIds });
  } else {
    await loadChannelGatewayModules();
  }

  const registry = getChannelPluginRegistry();
  const undeclared = registry.listUndeclaredPluginIds();
  if (undeclared.length > 0) {
    logger.warn(
      `[BOOT] channel plugin catalog does not declare: ${undeclared.join(', ')} — these plugins stay disabled until declared.`,
    );
  }
  registry.loadChannelPluginCatalog(rawCatalog, loadedOnlyIds ? { loadedOnlyIds } : undefined);

  const primary = registry.resolvePrimarySurfacePlugin();
  if (!primary) {
    throw new Error(
      'No primary channel plugin resolved: the declarative catalog must enable exactly one plugin with primary: true.',
    );
  }
  if (typeof primary.module.createSurfaceGateway !== 'function') {
    throw new Error(
      `The primary channel plugin "${primary.id}" does not declare a surface gateway factory; the control surface cannot boot.`,
    );
  }
  const botGateway = primary.module.createSurfaceGateway({ foundation, supervisor }) as IBotGateway;

  supervisor.updateProgress('web-surface');
  logger.info(`[BOOT] web-surface (primary channel plugin: ${primary.id})`);
  attachProactivePushToChannelRegistry({ registry: defaultChannelGatewayRegistry });
  registerCoreRuntimeServicesOnKernel(undefined, process.cwd(), {
    llmRuntime: foundation.runtimeComposition.getLlmRuntime(),
    providerRegistry: foundation.runtimeComposition,
    sessionStore: foundation.sessionAnchorService,
    memoryManager: foundation.contextEngine,
    compactionService: foundation.episodicMemoryBridge,
    cronScheduler: foundation.runtimeProfileService,
    autonomyEngine: foundation.agentGateway,
    swarmCoordinator: foundation.taskManager,
    subagentRegistry: foundation.capabilityLifecycleService,
    toolRuntime: foundation.toolRuntime,
    mcpRuntime: foundation.mcpRuntime,
    onDisposeSubsystem: (subsystem) => {
      if (subsystem === 'autonomy') {
        foundation.stopRuntimeMaintenance();
      }
      foundation.logRepo.log(
        'info',
        'ZavorthPluginKernel',
        `Disposed core subsystem plugin: ${subsystem}`,
      );
    },
  });

  setTimeout(() => {
    void foundation.configVersioningService.snapshot('bootstrap').catch((error: unknown) => {
      foundation.logRepo.log('warn', 'ConfigVersioning', `Failed to register bootstrap snapshot: ${describeError(error)}`);
    });
  }, 1_000).unref();

  return botGateway;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
