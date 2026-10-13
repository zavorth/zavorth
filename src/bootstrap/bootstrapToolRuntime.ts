import type { LogRepository } from '../storage/LogRepository.js';
import { logger } from '../logger.js';
import { ToolRegistry } from '../tools/ToolRegistry.js';
import { ToolExecutor } from '../execution/ToolExecutor.js';
import { ToolCatalogService } from '../services/tools/ToolCatalogService.js';
import { RuntimeCompositionService } from '../services/RuntimeCompositionService.js';
import { TelemetryRuntimeService } from '../observability/telemetry/TelemetryRuntimeService.js';
import { ToolHookPipelineService } from '../domain/ecosystem/infrastructure/tools/ToolHookPipelineService.js';
import { ZavorthMemoryConsolidator } from '../services/ZavorthMemoryConsolidator.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { initializeBuiltinCommands, bindWaveCommandMemoryConsolidator, globalCommandRegistry } from '../domain/commands/index.js';
import { AutonomousMemoryConsolidationService } from '../domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { getSharedKnowledgeGraphStore } from '../domain/memory/infrastructure/graph/SharedKnowledgeGraphStore.js';
import path from 'node:path';
import { CommandBackedTool, buildCommandSecurityDefinition } from '../domain/commands/CommandBackedTool.js';
import { capabilityRuntimeRegistry } from '../runtime/capability/ZavorthCapabilityRuntimeRegistry.js';
import { registerCapabilityTools } from '../tools/CapabilityToolFactory.js';
import { ZavorthPackageManagementTool } from '../tools/ZavorthPackageManagementTool.js';
import { runPluginOsHook, setPluginOsHookPipeline } from "../domain/ecosystem/infrastructure/plugins/PluginOsHookPipelineAccess.js";
import { setPluginOsMcpRuntime as clearMcp } from "../domain/ecosystem/infrastructure/plugins/PluginOsMcpRuntimeAccess.js";
import { registerCoreTools, createUserModelMnemosBridge } from './bootstrapToolRuntime.Core.js';
import { registerCodingTools } from './bootstrapToolRuntime.Coding.js';
import { registerMediaTools } from './bootstrapToolRuntime.Media.js';
import { registerNetworkTools } from './bootstrapToolRuntime.Network.js';
import { registerMcpTools, initializeMcpRuntime } from './bootstrapToolRuntime.Mcp.js';
import { registerPluginTools, initializePluginRuntime } from './bootstrapToolRuntime.Plugins.js';

export function createBootstrapToolRuntime(logRepo: LogRepository) {
  const toolRegistry = new ToolRegistry();

  registerCoreTools(toolRegistry);
  registerCodingTools(toolRegistry);
  registerMediaTools(toolRegistry);
  registerNetworkTools(toolRegistry);
  registerMcpTools(toolRegistry);
  registerPluginTools(toolRegistry);

  // Mirrors the consolidator's default projectRoot resolution (`process.cwd()`).
  // Shared per-directory instance: KnowledgeGraphStore dumps the whole graph on
  // every save, so all in-process writers must share one instance.
  const memoryProjectRoot = process.cwd();
  bindWaveCommandMemoryConsolidator(new AutonomousMemoryConsolidationService({
    projectRoot: memoryProjectRoot,
    graphStore: getSharedKnowledgeGraphStore(path.join(memoryProjectRoot, '.zavorth', 'memory')),
  }));

  initializeBuiltinCommands();
  let commandToolsRegistered = 0;
  for (const descriptor of globalCommandRegistry.listAll()) {
    if (toolRegistry.getTool(descriptor.toolName)) {
      logger.warn(`[BOOT] command tool name collision, skipping: ${descriptor.toolName}`);
      continue;
    }
    toolRegistry.register(
      new CommandBackedTool(descriptor),
      buildCommandSecurityDefinition(descriptor),
    );
    commandToolsRegistered += 1;
  }

  {
    const capabilityRuntime = capabilityRuntimeRegistry.get();
    registerCapabilityTools(toolRegistry, capabilityRuntime, capabilityRuntime.listCapabilities());
  }

  toolRegistry.register(new ZavorthPackageManagementTool(), undefined);
  toolRegistry.assertNoFallbackSecurityDefinitions();

  logger.info('[BOOT] tools-ready (' + toolRegistry.size + ' tools registered)');
  if (commandToolsRegistered > 0) {
    logger.info(`[BOOT] commands-ready (${commandToolsRegistered} universal command tools registered)`);
  }

  const telemetryRuntime = new TelemetryRuntimeService();
  const hookPipelineService = new ToolHookPipelineService();
  const spineDisposers: Array<() => void> = [];

  if (!ServiceRegistry.has(ServiceTokens.TelemetryRuntimeService)) {
    spineDisposers.push(
      ServiceRegistry.registerDisposable(ServiceTokens.TelemetryRuntimeService, telemetryRuntime),
    );
  }
  if (!ServiceRegistry.has(ServiceTokens.ToolHookPipelineService)) {
    spineDisposers.push(
      ServiceRegistry.registerDisposable(ServiceTokens.ToolHookPipelineService, hookPipelineService),
    );
  }

  try {
    setPluginOsHookPipeline(hookPipelineService);
  } catch {
    /* optional plugin OS hook surface */
  }

  const memoryConsolidator = new ZavorthMemoryConsolidator(hookPipelineService);
  memoryConsolidator.register();

  const toolExecutor = new ToolExecutor(toolRegistry, logRepo, telemetryRuntime, {
    hookPipelineService,
    proceduralBridgeService: createUserModelMnemosBridge(),
  });

  const runtimeComposition = new RuntimeCompositionService({
    toolRegistry,
    toolExecutor,
    telemetryRuntime,
  });

  const { mcpRuntime, mcpCapabilityControlPlaneService } = initializeMcpRuntime(toolRegistry, logRepo);
  const { plugins, pluginOs, disposePluginRuntime } = initializePluginRuntime(toolRegistry, hookPipelineService);

  const dispose = () => {
    for (const spineDisposer of spineDisposers.reverse()) {
      try {
        spineDisposer();
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logger.warn(`[BOOT] spine service disposer failed: ${message}`);
      }
    }
    try {
      void runPluginOsHook({ event: 'shutdown.before', context: { source: 'bootstrapToolRuntime.dispose' } });
      setPluginOsHookPipeline(null);
    } catch {
      /* ignore */
    }
    try {
      clearMcp(null);
    } catch {
      /* ignore */
    }
    disposePluginRuntime();
  };

  return {
    runtimeComposition,
    toolRegistry,
    toolRuntime: runtimeComposition.getToolRuntime(),
    runtimeToolCatalogService: new ToolCatalogService(toolRegistry),
    mcpRuntime,
    mcpCapabilityControlPlaneService,
    plugins,
    pluginOs,
    dispose,
  };
}
