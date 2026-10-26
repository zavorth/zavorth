import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { ToolHookPipelineService } from '../domain/workspace/application/ToolHookPipelineService.js';
import { logger } from '../logger.js';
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
    disposePluginRuntime,
  };
}
