import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { ToolHookPipelineService } from '../domain/workspace/application/ToolHookPipelineService.js';
import { logger } from '../logger.js';
import { PluginRuntimeService } from '../domain/ecosystem/application/PluginRuntimeService.js';
import { PluginRegistryService } from '../domain/ecosystem/application/PluginRegistryService.js';
import { PluginStateBridgeService } from '../domain/ecosystem/application/PluginStateBridgeService.js';
import { PluginOsBootstrapCatalogService } from '../domain/ecosystem/application/PluginOsBootstrapCatalogService.js';
import { createPluginOsWireAdapterStores } from '../domain/ecosystem/application/PluginOsWireAdapterStores.js';
import {
  setPluginOsReadyPromise,
  waitForPluginOsReady,
} from '../domain/execution/application/PluginOsAgentReadiness.js';
import { PluginOsObservabilityService } from '../domain/ecosystem/application/PluginOsObservabilityService.js';
import { PluginOsRuntimeWatchService } from '../domain/ecosystem/application/PluginOsRuntimeWatchService.js';
import { PluginOsTelemetryService } from '../domain/ecosystem/application/PluginOsTelemetryService.js';
import * as bridge from '../domain/ecosystem/application/SkillToolRegistryBridge.js';
import { config as runtimeConfig } from '../shared/config/index.js';
import { KanbanSQLiteDispatcherService } from '../domain/workspace/KanbanSQLiteDispatcherService.js';

export function createKanbanDispatcherService(): KanbanSQLiteDispatcherService {
  return new KanbanSQLiteDispatcherService();
}

export function initializePluginOsRuntime(
  toolRegistry: ToolRegistry,
  hookPipelineService: ToolHookPipelineService,
  kanbanDispatcher: KanbanSQLiteDispatcherService,
) {
  const pluginOsProjectRoot = runtimeConfig?.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd();
  const pluginOsRegistry = new PluginRegistryService();
  const pluginOsBridge = new PluginStateBridgeService({ projectRoot: pluginOsProjectRoot });
  const pluginOsWireAdapters = createPluginOsWireAdapterStores();

  const pluginOsRuntime = new PluginRuntimeService({
    projectRoot: pluginOsProjectRoot,
    pluginRegistry: pluginOsRegistry,
    stateBridge: pluginOsBridge,
    wireTargets: {
      pluginRegistry: pluginOsRegistry,
      toolRegistry,
      hookPipeline: hookPipelineService,
      channelAdapters: pluginOsWireAdapters.channelAdapters,
      memoryBackends: pluginOsWireAdapters.memoryBackends,
      providers: pluginOsWireAdapters.providers,
      meetingAdapters: pluginOsWireAdapters.meetingAdapters,
      browserProviders: pluginOsWireAdapters.browserProviders,
      realtimeProviders: pluginOsWireAdapters.realtimeProviders,
    },
  });

  const pluginOsBootstrapCatalog = new PluginOsBootstrapCatalogService({
    projectRoot: pluginOsProjectRoot,
    stateBridge: pluginOsBridge,
  });
  const pluginOsObservability = new PluginOsObservabilityService({
    projectRoot: pluginOsProjectRoot,
    stateBridge: pluginOsBridge,
  });
  let pluginOsBootstrapCatalogResult = null;
  try {
    pluginOsBootstrapCatalogResult = pluginOsBootstrapCatalog.apply({ root: pluginOsProjectRoot });
    try {
      pluginOsObservability.recordBootstrapResult(pluginOsBootstrapCatalogResult, pluginOsProjectRoot);
    } catch {
      /* soft-fail metrics */
    }
    if (pluginOsBootstrapCatalogResult?.enabled?.length) {
      logger.info(`[BOOT] plugin-os-catalog enabled=${pluginOsBootstrapCatalogResult.enabled.length}`);
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[BOOT] plugin-os catalog apply failed: ${message}`);
  }

  let pluginOsDiscovery = null;
  try {
    pluginOsDiscovery = pluginOsRuntime.discover();
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`[BOOT] plugin-os discovery failed: ${message}`);
  }

  const pluginOsWatch = new PluginOsRuntimeWatchService({
    projectRoot: pluginOsProjectRoot,
    runtime: pluginOsRuntime,
  });

  let toolRuntimeDisposed = false;
  let pluginOsBootstrapPromise: Promise<{ summary?: { loaded?: number; wired?: number; failed?: number } } | null> = Promise.resolve(null);
  if (process.env.ZAVORTH_PLUGIN_OS_RUNTIME !== '0') {
    pluginOsBootstrapPromise = pluginOsRuntime
      .bootstrap({
        targets: {
          pluginRegistry: pluginOsRegistry,
          toolRegistry,
          hookPipeline: hookPipelineService,
          channelAdapters: pluginOsWireAdapters.channelAdapters,
          memoryBackends: pluginOsWireAdapters.memoryBackends,
          providers: pluginOsWireAdapters.providers,
          meetingAdapters: pluginOsWireAdapters.meetingAdapters,
          browserProviders: pluginOsWireAdapters.browserProviders,
          realtimeProviders: pluginOsWireAdapters.realtimeProviders,
        },
      })
      .then((snap: { summary?: { loaded?: number; wired?: number } }) => {
        if (toolRuntimeDisposed) return snap;
        logger.info(`[BOOT] plugin-os-ready (loaded=${snap?.summary?.loaded ?? 0} wired=${snap?.summary?.wired ?? 0})`);
        try {
          const adapterSnap = pluginOsWireAdapters.snapshot();
          if (!toolRuntimeDisposed) {
            logger.info(
              `[BOOT] plugin-os-adapters channels=${adapterSnap.channels.length} memory=${adapterSnap.memoryBackends.length} providers=${adapterSnap.providers.length} meetings=${adapterSnap.meetingAdapters.length} browsers=${adapterSnap.browserProviders.length} realtime=${adapterSnap.realtimeVoiceProviders.length + adapterSnap.transcriptionProviders.length + adapterSnap.ttsProviders.length}`,
            );
          }
        } catch {
          /* soft */
        }
        return snap;
      })
      .catch((error: unknown) => {
        if (toolRuntimeDisposed) return null;
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[BOOT] plugin-os bootstrap failed: ${message}`);
        return null;
      });
  }
  try {
    setPluginOsReadyPromise(pluginOsBootstrapPromise);
  } catch {
    /* soft */
  }

  void pluginOsBootstrapPromise.then(() => {
    if (toolRuntimeDisposed) return;
    try {
      const reconcile = bridge?.reconcileSkillToolsWithRegistry;
      if (typeof reconcile !== 'function') return;
      const result = reconcile(toolRegistry);
      if (!toolRuntimeDisposed && result?.dropped?.length) {
        logger.info(`[BOOT] skill-tool-reconcile dropped=${result.dropped.length} kept=${result.kept?.length ?? 0}`);
      }
    } catch (error: unknown) {
      if (toolRuntimeDisposed) return;
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`[BOOT] skill-tool-reconcile soft-failed: ${message}`);
    }
  });

  void pluginOsBootstrapPromise.then(
    (snap: { summary?: { loaded?: number; wired?: number; failed?: number } } | null) => {
      if (toolRuntimeDisposed) return;
      try {
        const watchResult = pluginOsWatch.start();
        if (watchResult.started) {
          logger.info(`[BOOT] plugin-os-watch started (watching=${watchResult.watching})`);
        }
      } catch (error: unknown) {
        if (toolRuntimeDisposed) return;
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[BOOT] plugin-os-watch failed: ${message}`);
      }
      if (toolRuntimeDisposed) return;
      try {
        const persisted = pluginOsObservability.persistSnapshot(pluginOsProjectRoot);
        if (!toolRuntimeDisposed && persisted.ok) {
          logger.info(
            `[BOOT] plugin-os-metrics health=${persisted.snapshot.health} loaded=${snap?.summary?.loaded ?? 'n/a'} path=${persisted.path}`,
          );
        }
        if (toolRuntimeDisposed) return;
        try {
          const telemetry = new PluginOsTelemetryService({
            projectRoot: pluginOsProjectRoot,
            observability: pluginOsObservability,
          });
          telemetry.recordSample({ root: pluginOsProjectRoot, snapshot: persisted.snapshot });
          telemetry.recordEvent('bootstrap', {
            root: pluginOsProjectRoot,
            health: persisted.snapshot.health,
            counts: {
              loaded: Number(snap?.summary?.loaded || 0),
              wired: Number(snap?.summary?.wired || 0),
              enabled: persisted.snapshot.funnel.enabled,
            },
          });
        } catch {
          /* soft-fail telemetry */
        }
      } catch (error: unknown) {
        if (toolRuntimeDisposed) return;
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[BOOT] plugin-os-metrics failed: ${message}`);
      }
    },
  );

  const disposePluginRuntime = () => {
    toolRuntimeDisposed = true;
    try {
      pluginOsWatch.dispose();
    } catch {
      /* ignore */
    }
    try {
      kanbanDispatcher.close();
    } catch {
      /* ignore */
    }
    try {
      pluginOsRuntime.dispose();
    } catch {
      /* ignore */
    }
  };

  const pluginOs = {
    registry: pluginOsRegistry,
    runtime: pluginOsRuntime,
    discovery: pluginOsDiscovery,
    bridge: pluginOsBridge,
    ready: pluginOsBootstrapPromise,
    waitUntilReady: (timeoutMs?: number) => {
      return waitForPluginOsReady({ timeoutMs });
    },
    wireAdapters: pluginOsWireAdapters,
    watch: pluginOsWatch,
    bootstrapCatalog: pluginOsBootstrapCatalog,
    bootstrapCatalogResult: pluginOsBootstrapCatalogResult,
    observability: pluginOsObservability,
  };

  return {
    pluginOs,
    disposePluginRuntime,
  };
}
