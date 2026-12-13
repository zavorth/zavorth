import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { ToolHookPipelineService } from '../domain/workspace/application/ToolHookPipelineService.js';
import { logger } from '../logger.js';
import { CodexFacade } from '../domain/memory/codex/CodexFacade.js';
import { registerCodexTools } from '../domain/memory/codex/tools/index.js';
import {
  registerPluginSkillTools,
  registerPluginMarketplaceTools,
  createAutoSkillGeneratorService,
} from './bootstrapToolRuntime.Plugins.Tools.js';
import { registerPluginProviderTools } from './bootstrapToolRuntime.Plugins.Providers.js';
import {
  createLLMRouterService,
  createContextCompressorService,
  createReasoningEffortService,
  createPromptCacheService,
  createLLMSelfEditContextService,
  createLLMModelSwitcherService,
  createLLMDriftDetectorService,
  createStreamingLLMService,
} from './bootstrapToolRuntime.Plugins.Llm.js';
import {
  createZavorthVisionService,
  createZavorthAudioAnalyzerService,
  createZavorthVideoAnalyzerService,
} from './bootstrapToolRuntime.Plugins.Media.js';
import {
  createUsageAnalyticsService,
  createCostAnalyticsService,
  createQualityMetricsService,
} from './bootstrapToolRuntime.Plugins.Analytics.js';
import {
  createSharedWorkspaceService,
  createRoleBasedAccessService,
  createCircuitBreakerService,
  createRetryService,
  createHealthCheckService,
  createBackupService,
} from './bootstrapToolRuntime.Plugins.Infrastructure.js';
import {
  createZavorthPluginMarketplaceService,
  createDocumentIntelligenceService,
  createCodeIntelligenceService,
  createDataPipelineService,
  createNotificationCenterService,
  createVersionControlService,
} from './bootstrapToolRuntime.Plugins.Knowledge.js';
import {
  createActiveMemoryService,
  createMemoryLanceDBService,
  createMemoryHonchoService,
  createMemoryQdrantService,
  createMemorySupermemoryService,
  createMemoryByteroverService,
  createMemoryHindsightService,
  createMemoryHolographicService,
  createMemoryRetainDBService,
  createMemorySemanticCacheService,
} from './bootstrapToolRuntime.Plugins.Memory.js';
import {
  createCompanionIOSService,
  createCompanionAndroidService,
} from './bootstrapToolRuntime.Plugins.Companion.js';
import {
  createDiagnosticsPrometheusService,
  createDiagnosticsOtelService,
} from './bootstrapToolRuntime.Plugins.Diagnostics.js';
import {
  createAchievementsService,
  createSkinEngineService,
  createTrajectoryResearchService,
  createDiskCleanupService,
  createCodexSupervisorService,
  createBrowserPlaywrightService,
  createSearchExaService,
} from './bootstrapToolRuntime.Plugins.Workspace.js';
import {
  createKanbanDispatcherService,
  initializePluginOsRuntime,
} from './bootstrapToolRuntime.Plugins.Os.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { registerDynamicToken } from './ServiceTokens.js';
import type { SwarmScalePlaneService } from '../domain/execution/infrastructure/SwarmScalePlaneService.js';
import { SwarmBoardProjector } from '../domain/workspace/kanban/SwarmBoardProjector.js';
import type { KanbanSQLiteDispatcherService } from '../domain/workspace/KanbanSQLiteDispatcherService.js';

/**
 * The companion composition root registers the Swarm Scale Plane under this
 * dynamic token name; registerDynamicToken is idempotent per name, so this
 * resolves to the exact token object the companion uses.
 */
const SwarmScalePlaneToken = registerDynamicToken<SwarmScalePlaneService>('companion.SwarmScalePlane');
/** Read-model projector token; the companion composition fans plane lifecycle events into its intake, and zavorth_delegate re-arms it (a no-op shim) after launching missions. */
const SwarmBoardProjectorToken = registerDynamicToken<SwarmBoardProjector>('workspace.SwarmBoardProjector');

/**
 * Wires the swarm board read projector next to the dispatcher this
 * composition root owns. The plane is resolved LAZILY per refresh from the
 * ServiceRegistry: the companion composition registers the plane after the
 * foundation, so an eager resolution here would race the boot order. The
 * projector is EVENT-DRIVEN: the companion composition (where the plane is
 * constructed) fans every typed plane lifecycle event into the projector's
 * onPlaneEvent() intake — there is no polling loop to arm here. dispose()
 * detaches it at shutdown.
 */
function createSwarmBoardProjector(kanbanDispatcher: KanbanSQLiteDispatcherService): SwarmBoardProjector | null {
  try {
    const projector = new SwarmBoardProjector({
      dispatcher: kanbanDispatcher,
      planeReader: () => (ServiceRegistry.has(SwarmScalePlaneToken)
        ? ServiceRegistry.get(SwarmScalePlaneToken)
        : null),
    });
    ServiceRegistry.registerOnce(SwarmBoardProjectorToken, projector);
    logger.info('[BOOT] swarm-board-projector ready (event-driven: plane lifecycle events refresh the board).');
    return projector;
  } catch (error: unknown) {
    logger.warn('[BOOT] swarm-board-projector wiring failed; board projection disabled for this runtime.', error);
    return null;
  }
}

export function registerPluginTools(toolRegistry: ToolRegistry): void {
  registerPluginSkillTools(toolRegistry);
  registerPluginProviderTools(toolRegistry);
  registerPluginMarketplaceTools(toolRegistry);
}

export function initializePluginRuntime(
  toolRegistry: ToolRegistry,
  hookPipelineService: ToolHookPipelineService,
) {
  const activeMemory = createActiveMemoryService();
  const prometheusMetrics = createDiagnosticsPrometheusService();
  const kanbanDispatcher = createKanbanDispatcherService();
  const lanceDbMemory = createMemoryLanceDBService();
  const honchoMemory = createMemoryHonchoService();
  const otelDiagnostics = createDiagnosticsOtelService();
  const achievements = createAchievementsService();
  const skinEngine = createSkinEngineService();
  const trajectoryResearch = createTrajectoryResearchService();
  const diskCleanup = createDiskCleanupService();
  const codexSupervisor = createCodexSupervisorService();
  const playwrightBrowser = createBrowserPlaywrightService();
  const exaSearch = createSearchExaService();
  const qdrantMemory = createMemoryQdrantService();
  const llmRouter = createLLMRouterService();
  const contextCompressor = createContextCompressorService();
  const reasoningEffort = createReasoningEffortService();
  const promptCache = createPromptCacheService();
  const llmSelfEditContext = createLLMSelfEditContextService();
  const llmModelSwitcher = createLLMModelSwitcherService();
  const llmDriftDetector = createLLMDriftDetectorService();
  const streamingLLM = createStreamingLLMService();
  const autoSkillGenerator = createAutoSkillGeneratorService();
  const zavorthVision = createZavorthVisionService();
  const zavorthAudioAnalyzer = createZavorthAudioAnalyzerService();
  const zavorthVideoAnalyzer = createZavorthVideoAnalyzerService();
  if (!toolRegistry.getTool(zavorthVision.name)) {
    toolRegistry.register(zavorthVision);
  }
  if (!toolRegistry.getTool(zavorthAudioAnalyzer.name)) {
    toolRegistry.register(zavorthAudioAnalyzer);
  }
  if (!toolRegistry.getTool(zavorthVideoAnalyzer.name)) {
    toolRegistry.register(zavorthVideoAnalyzer);
  }
  try {
    const codexFacade = new CodexFacade();
    registerCodexTools(toolRegistry, codexFacade);
  } catch (error: unknown) {
    logger.warn('[BOOT] Codex tools registration skipped:', error);
  }
  const usageAnalytics = createUsageAnalyticsService();
  const costAnalytics = createCostAnalyticsService();
  const qualityMetrics = createQualityMetricsService();
  const sharedWorkspace = createSharedWorkspaceService();
  const roleBasedAccess = createRoleBasedAccessService();
  const circuitBreaker = createCircuitBreakerService();
  const retryService = createRetryService();
  const healthCheck = createHealthCheckService();
  const backupService = createBackupService();
  const pluginMarketplace = createZavorthPluginMarketplaceService();
  const documentIntelligence = createDocumentIntelligenceService();
  const codeIntelligence = createCodeIntelligenceService();
  const dataPipeline = createDataPipelineService();
  const notificationCenter = createNotificationCenterService();
  const versionControl = createVersionControlService();
  const memorySupermemory = createMemorySupermemoryService();
  const memoryByterover = createMemoryByteroverService();
  const memoryHindsight = createMemoryHindsightService();
  const memoryHolographic = createMemoryHolographicService();
  const memoryRetainDB = createMemoryRetainDBService();
  const memorySemanticCache = createMemorySemanticCacheService();
  const companionIOS = createCompanionIOSService();
  const companionAndroid = createCompanionAndroidService();

  logger.info('[BOOT] plugins-ready (55 services + 10 tools)');

  const { pluginOs, disposePluginRuntime } = initializePluginOsRuntime(
    toolRegistry,
    hookPipelineService,
    kanbanDispatcher,
  );

  const swarmBoardProjector = createSwarmBoardProjector(kanbanDispatcher);
  const disposePluginRuntimeWithProjector = () => {
    swarmBoardProjector?.dispose();
    disposePluginRuntime();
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
    pluginOs,
    disposePluginRuntime: disposePluginRuntimeWithProjector,
  };
}
