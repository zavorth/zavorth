import type { ToolRegistry } from '../tools/ToolRegistry.js';
import type { ToolHookPipelineService } from '../services/ToolHookPipelineService.js';
import { logger } from '../logger.js';
import { AutoSkillCreatorTool } from '../tools/AutoSkillCreatorTool.js';
import { UseLearnedSkillTool } from '../tools/UseLearnedSkillTool.js';
import { SkillFeedbackCollectorTool } from '../tools/SkillFeedbackCollectorTool.js';
import { PluginRecommendTool } from '../tools/PluginRecommendTool.js';
import { PluginSuggestTool } from '../tools/PluginSuggestTool.js';
import { ZavorthPluginSdkTool } from '../tools/ZavorthPluginSdkTool.js';
import { ZavorthSkillMarketplaceTool } from '../tools/ZavorthSkillMarketplaceTool.js';
import { ZavorthAgentGovernanceTool } from '../tools/ZavorthAgentGovernanceTool.js';
import { SkillsListTool, SkillsViewTool, SkillsManageTool } from '../tools/SkillsToolset.js';
import { SecurityGuidanceService } from '../services/plugins/SecurityGuidanceService.js';
import { ProviderNovitaTool } from '../services/plugins/ProviderNovitaTool.js';
import { ProviderReplicateTool } from '../services/plugins/ProviderReplicateTool.js';
import { ProviderHuggingFaceTool } from '../services/plugins/ProviderHuggingFaceTool.js';
import { DynamicModelCatalogService } from '../services/providers/catalog/DynamicModelCatalogService.js';
import { LLMRouterService } from '../services/plugins/LLMRouterService.js';
import { ContextCompressorService } from '../services/plugins/ContextCompressorService.js';
import { ReasoningEffortService } from '../services/plugins/ReasoningEffortService.js';
import { PromptCacheService } from '../services/plugins/PromptCacheService.js';
import { LLMSelfEditContextService } from '../services/plugins/LLMSelfEditContextService.js';
import { LLMModelSwitcherService } from '../services/plugins/LLMModelSwitcherService.js';
import { LLMDriftDetectorService } from '../services/plugins/LLMDriftDetectorService.js';
import { StreamingLLMService } from '../services/plugins/StreamingLLMService.js';
import { AutoSkillGeneratorService } from '../services/plugins/AutoSkillGeneratorService.js';
import { ZavorthVisionService } from '../services/plugins/ZavorthVisionService.js';
import { ZavorthAudioAnalyzerService } from '../services/plugins/ZavorthAudioAnalyzerService.js';
import { ZavorthVideoAnalyzerService } from '../services/plugins/ZavorthVideoAnalyzerService.js';
import { UsageAnalyticsService } from '../services/plugins/UsageAnalyticsService.js';
import { CostAnalyticsService } from '../services/plugins/CostAnalyticsService.js';
import { QualityMetricsService } from '../services/plugins/QualityMetricsService.js';
import { SharedWorkspaceService } from '../services/plugins/SharedWorkspaceService.js';
import { RoleBasedAccessService } from '../services/plugins/RoleBasedAccessService.js';
import { CircuitBreakerService } from '../services/plugins/CircuitBreakerService.js';
import { RetryService } from '../services/plugins/RetryService.js';
import { HealthCheckService } from '../services/plugins/HealthCheckService.js';
import { BackupService } from '../services/plugins/BackupService.js';
import { ZavorthPluginMarketplaceService } from '../services/plugins/ZavorthPluginMarketplaceService.js';
import { DocumentIntelligenceService } from '../services/plugins/DocumentIntelligenceService.js';
import { CodeIntelligenceService } from '../services/plugins/CodeIntelligenceService.js';
import { DataPipelineService } from '../services/plugins/DataPipelineService.js';
import { NotificationCenterService } from '../services/plugins/NotificationCenterService.js';
import { VersionControlService } from '../services/plugins/VersionControlService.js';
import { MemorySupermemoryService } from '../services/plugins/MemorySupermemoryService.js';
import { MemoryByteroverService } from '../services/plugins/MemoryByteroverService.js';
import { MemoryHindsightService } from '../services/plugins/MemoryHindsightService.js';
import { MemoryHolographicService } from '../services/plugins/MemoryHolographicService.js';
import { MemoryRetainDBService } from '../services/plugins/MemoryRetainDBService.js';
import { MemorySemanticCacheService } from '../services/plugins/MemorySemanticCacheService.js';
import { CompanionIOSService } from '../services/plugins/CompanionIOSService.js';
import { CompanionAndroidService } from '../services/plugins/CompanionAndroidService.js';
import { ActiveMemoryService } from '../services/plugins/ActiveMemoryService.js';
import { DiagnosticsPrometheusService } from '../services/plugins/DiagnosticsPrometheusService.js';
import { KanbanSQLiteDispatcherService } from '../services/plugins/KanbanSQLiteDispatcherService.js';
import { MemoryLanceDBService } from '../services/plugins/MemoryLanceDBService.js';
import { MemoryHonchoService } from '../services/plugins/MemoryHonchoService.js';
import { DiagnosticsOtelService } from '../services/plugins/DiagnosticsOtelService.js';
import { AchievementsService } from '../services/plugins/AchievementsService.js';
import { SkinEngineService } from '../services/plugins/SkinEngineService.js';
import { TrajectoryResearchService } from '../services/plugins/TrajectoryResearchService.js';
import { DiskCleanupService } from '../services/plugins/DiskCleanupService.js';
import { CodexSupervisorService } from '../services/plugins/CodexSupervisorService.js';
import { BrowserPlaywrightService } from '../services/plugins/BrowserPlaywrightService.js';
import { SearchExaService } from '../services/plugins/SearchExaService.js';
import { MemoryQdrantService } from '../services/plugins/MemoryQdrantService.js';
import { PluginRuntimeService } from '../services/PluginRuntimeService.js';
import { PluginRegistryService } from '../services/PluginRegistryService.js';
import { PluginStateBridgeService } from '../services/PluginStateBridgeService.js';
import { PluginOsBootstrapCatalogService } from '../services/PluginOsBootstrapCatalogService.js';
import { createPluginOsWireAdapterStores } from '../services/PluginOsWireAdapterStores.js';
import {
  setPluginOsReadyPromise,
  waitForPluginOsReady,
} from '../services/PluginOsAgentReadiness.js';
import { PluginOsObservabilityService } from '../services/PluginOsObservabilityService.js';
import { PluginOsRuntimeWatchService } from '../services/PluginOsRuntimeWatchService.js';
import { PluginOsTelemetryService } from '../services/PluginOsTelemetryService.js';
import * as bridge from '../services/SkillToolRegistryBridge.js';
import { config as runtimeConfig } from '../config/index.js';

export function registerPluginTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new AutoSkillCreatorTool());
  toolRegistry.register(new UseLearnedSkillTool());
  toolRegistry.register(new SkillFeedbackCollectorTool());
  toolRegistry.register(
    new PluginRecommendTool({
      projectRoot: runtimeConfig?.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd(),
    }),
  );
  toolRegistry.register(
    new PluginSuggestTool({
      projectRoot: runtimeConfig?.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd(),
    }),
  );
  toolRegistry.register(new ZavorthPluginSdkTool());
  toolRegistry.register(new SecurityGuidanceService());
  toolRegistry.register(new ProviderNovitaTool());
  toolRegistry.register(new ProviderReplicateTool());
  toolRegistry.register(new ProviderHuggingFaceTool());
  toolRegistry.register(new ZavorthSkillMarketplaceTool());
  toolRegistry.register(new ZavorthAgentGovernanceTool());
  toolRegistry.register(new SkillsListTool(), undefined);
  toolRegistry.register(new SkillsViewTool(), undefined);
  toolRegistry.register(new SkillsManageTool(), undefined);
}

export function initializePluginRuntime(
  toolRegistry: ToolRegistry,
  hookPipelineService: ToolHookPipelineService,
) {
  const activeMemory = new ActiveMemoryService();
  const prometheusMetrics = new DiagnosticsPrometheusService();
  const kanbanDispatcher = new KanbanSQLiteDispatcherService();
  const lanceDbMemory = new MemoryLanceDBService();
  const honchoMemory = new MemoryHonchoService();
  const otelDiagnostics = new DiagnosticsOtelService();
  const achievements = new AchievementsService();
  const skinEngine = new SkinEngineService();
  const trajectoryResearch = new TrajectoryResearchService();
  const diskCleanup = new DiskCleanupService();
  const codexSupervisor = new CodexSupervisorService();
  const playwrightBrowser = new BrowserPlaywrightService();
  const exaSearch = new SearchExaService();
  const qdrantMemory = new MemoryQdrantService();
  const llmRouter = new LLMRouterService();
  const importedFromCatalog = llmRouter.importFromDynamicCatalog(
    DynamicModelCatalogService.loadCatalog(),
  );
  if (importedFromCatalog.imported > 0) {
    logger.info(
      `LLMRouter: imported ${importedFromCatalog.imported} model profile(s) from the dynamic catalog ` +
      `(${importedFromCatalog.skipped} already present).`,
    );
  }
  const contextCompressor = new ContextCompressorService();
  const reasoningEffort = new ReasoningEffortService();
  const promptCache = new PromptCacheService();
  const llmSelfEditContext = new LLMSelfEditContextService();
  const llmModelSwitcher = new LLMModelSwitcherService();
  const llmDriftDetector = new LLMDriftDetectorService();
  const streamingLLM = new StreamingLLMService();
  const autoSkillGenerator = new AutoSkillGeneratorService();
  const zavorthVision = new ZavorthVisionService();
  const zavorthAudioAnalyzer = new ZavorthAudioAnalyzerService();
  const zavorthVideoAnalyzer = new ZavorthVideoAnalyzerService();
  const usageAnalytics = new UsageAnalyticsService();
  const costAnalytics = new CostAnalyticsService();
  const qualityMetrics = new QualityMetricsService();
  const sharedWorkspace = new SharedWorkspaceService();
  const roleBasedAccess = new RoleBasedAccessService();
  const circuitBreaker = new CircuitBreakerService();
  const retryService = new RetryService();
  const healthCheck = new HealthCheckService();
  const backupService = new BackupService();
  const pluginMarketplace = new ZavorthPluginMarketplaceService();
  const documentIntelligence = new DocumentIntelligenceService();
  const codeIntelligence = new CodeIntelligenceService();
  const dataPipeline = new DataPipelineService();
  const notificationCenter = new NotificationCenterService();
  const versionControl = new VersionControlService();
  const memorySupermemory = new MemorySupermemoryService();
  const memoryByterover = new MemoryByteroverService();
  const memoryHindsight = new MemoryHindsightService();
  const memoryHolographic = new MemoryHolographicService();
  const memoryRetainDB = new MemoryRetainDBService();
  const memorySemanticCache = new MemorySemanticCacheService();
  const companionIOS = new CompanionIOSService();
  const companionAndroid = new CompanionAndroidService();

  logger.info('[BOOT] plugins-ready (55 services + 10 tools)');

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
        },
      })
      .then((snap: { summary?: { loaded?: number; wired?: number } }) => {
        if (toolRuntimeDisposed) return snap;
        logger.info(`[BOOT] plugin-os-ready (loaded=${snap?.summary?.loaded ?? 0} wired=${snap?.summary?.wired ?? 0})`);
        try {
          const adapterSnap = pluginOsWireAdapters.snapshot();
          if (!toolRuntimeDisposed) {
            logger.info(
              `[BOOT] plugin-os-adapters channels=${adapterSnap.channels.length} memory=${adapterSnap.memoryBackends.length} providers=${adapterSnap.providers.length}`,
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

  return {
    plugins: {
      activeMemory,
      prometheusMetrics,
      kanbanDispatcher,
      lanceDbMemory,
      honchoMemory,
      otelDiagnostics,
      achievements,
      skinEngine,
      trajectoryResearch,
      diskCleanup,
      codexSupervisor,
      playwrightBrowser,
      exaSearch,
      qdrantMemory,
      llmRouter,
      contextCompressor,
      reasoningEffort,
      promptCache,
      llmSelfEditContext,
      llmModelSwitcher,
      llmDriftDetector,
      streamingLLM,
      autoSkillGenerator,
      zavorthVision,
      zavorthAudioAnalyzer,
      zavorthVideoAnalyzer,
      usageAnalytics,
      costAnalytics,
      qualityMetrics,
      sharedWorkspace,
      roleBasedAccess,
      circuitBreaker,
      retryService,
      healthCheck,
      backupService,
      pluginMarketplace,
      documentIntelligence,
      codeIntelligence,
      dataPipeline,
      notificationCenter,
      versionControl,
      memorySupermemory,
      memoryByterover,
      memoryHindsight,
      memoryHolographic,
      memoryRetainDB,
      memorySemanticCache,
      companionIOS,
      companionAndroid,
    },
    pluginOs: {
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
    },
    disposePluginRuntime,
  };
}
