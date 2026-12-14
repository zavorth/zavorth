/**
 * Bootstrap tool runtime facade.
 *
 * Thin composition entry over the five tool runtime registries:
 *   - `toolRuntime/coreToolRegistry.ts`       - vital system tooling + runtime spine
 *   - `toolRuntime/developerToolRegistry.ts`  - code, terminal, filesystem, git
 *   - `toolRuntime/webEcosystemToolRegistry.ts` - browser, fetch, search, MCP + plugin ecosystem
 *   - `toolRuntime/governanceToolRegistry.ts` - approval-gated adapters, credentials, audit
 *   - `toolRuntime/channelMediaToolRegistry.ts` - audio, image, canvas, media capture
 *
 * The category registries aggregate the granular `bootstrapToolRuntime.*`
 * family slices; this facade only orchestrates registration order, wires the
 * executor/composition spine and owns the unified package tool surface.
 */

import type { LogRepository } from '../shared/infrastructure/storage/LogRepository.js';
import { logger } from '../logger.js';
import { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ToolExecutor } from '../domain/execution/infrastructure/executors/ToolExecutor.js';
import { bindPtcRuntimePorts } from '../domain/execution/infrastructure/ptc/PtcRuntimePorts.js';
import { SemanticClassifierModel } from '../domain/governance/policy/SemanticClassifierModel.js';
import { createLlmSemanticJudgeDelegate } from '../domain/governance/policy/LlmSemanticJudgeDelegate.js';
import { ProviderFactory } from '../domain/providers/infrastructure/adapters/ProviderFactory.js';
import { ToolCatalogService } from '../domain/ecosystem/tools/tools/ToolCatalogService.js';
import { RuntimeCompositionService } from '../domain/infrastructure/application/RuntimeCompositionService.js';
import { ZavorthPackageManagementTool } from '../domain/ecosystem/tools/ZavorthPackageManagementTool.js';
import { ToolManifestCatalog } from '../domain/ecosystem/tools/ToolManifestCatalog.js';
import { createCapabilityBridgeTools } from '../domain/ecosystem/tools/CapabilityBridgeToolset.js';
import { SandboxedExecuteCodeTool } from '../domain/execution/infrastructure/tools/SandboxedExecuteCodeTool.js';
import { runPluginOsHook, setPluginOsHookPipeline } from '../domain/ecosystem/application/PluginOsHookPipelineAccess.js';
import { setPluginOsMcpRuntime as clearMcp } from '../domain/ecosystem/application/PluginOsMcpRuntimeAccess.js';
import {
  registerCoreToolCategory,
  registerCoreCommandTools,
  registerCoreCommandAndCapabilityTools,
  registerCoreBoardTools,
  bindCoreMemoryConsolidator,
  createToolRuntimeSpineServices,
  createUserModelMnemosBridge,
} from './toolRuntime/coreToolRegistry.js';
import { registerDeveloperTools } from './toolRuntime/developerToolRegistry.js';
import {
  registerWebEcosystemTools,
  initializeMcpRuntime,
  initializePluginRuntime,
} from './toolRuntime/webEcosystemToolRegistry.js';
import { registerGovernanceTools } from './toolRuntime/governanceToolRegistry.js';
import { registerChannelMediaTools } from './toolRuntime/channelMediaToolRegistry.js';
import { registerHarnessReflectionTools } from './bootstrapToolRuntime.HarnessReflection.js';
import { registerProviderConnectTools } from './bootstrapToolRuntime.ProviderConnect.js';
import { bootstrapExternalAgentGateway } from './bootstrapExternalAgentGateway.js';
import { registerExternalAgentTools } from './bootstrapToolRuntime.ExternalAgent.js';
import { registerOperationalChatTools } from './operationalToolsWiring.js';

export {
  registerCoreToolCategory,
  registerCoreCommandTools,
  registerCoreCommandAndCapabilityTools,
  registerCoreBoardTools,
  bindCoreMemoryConsolidator,
  createToolRuntimeSpineServices,
  createUserModelMnemosBridge,
  registerDeveloperTools,
  registerWebEcosystemTools,
  registerGovernanceTools,
  registerChannelMediaTools,
};

export interface BootstrapToolRuntimeOptions {
  readonly profile?: string;
  readonly deferNonCoreFamilies?: boolean;
}

export function createBootstrapToolRuntime(
  logRepo: LogRepository,
  options: BootstrapToolRuntimeOptions = {},
) {
  const bootStartedAt = Date.now();
  const markBootStage = (label: string): void => {
    logger.info(`[BOOT-TIMING] ${label} ${Date.now() - bootStartedAt}ms`);
  };
  const toolRegistry = new ToolRegistry();

  bootstrapExternalAgentGateway();
  markBootStage('external-agent-gateway');

  registerCoreToolCategory(toolRegistry);
  registerCoreBoardTools(toolRegistry);
  markBootStage('core-tools');
  registerDeveloperTools(toolRegistry);
  markBootStage('developer-tools');

  let deferredFamiliesLoaded = false;
  const ensureDeferredToolFamiliesLoaded = (): boolean => {
    if (deferredFamiliesLoaded) {
      return false;
    }
    deferredFamiliesLoaded = true;
    registerChannelMediaTools(toolRegistry);
    markBootStage('channel-media-tools');
    registerWebEcosystemTools(toolRegistry);
    markBootStage('web-ecosystem-tools');
    registerGovernanceTools(toolRegistry);
    registerHarnessReflectionTools(toolRegistry);
    registerProviderConnectTools(toolRegistry);
    registerExternalAgentTools(toolRegistry);
    markBootStage('governance-and-extension-tools');
    return true;
  };

  if (!options.deferNonCoreFamilies) {
    ensureDeferredToolFamiliesLoaded();
  }

  bindCoreMemoryConsolidator();

  // Synchronous on purpose: the runtime is handed to its caller at the end of
  // this function, and a command tool that only appears after the CLI bridge
  // resolves would be invisible to the executor built below.
  const commandToolsRegistered = registerCoreCommandTools(toolRegistry);

  toolRegistry.register(new ZavorthPackageManagementTool(), undefined);
  registerOperationalChatTools(toolRegistry, { logRepo });

  toolRegistry.register(new SandboxedExecuteCodeTool(), {
    toolName: 'execute_code',
    surface: 'service',
    capabilities: ['local-observation'],
    defaultRisk: 'review',
    requiresConfirmation: false,
    description: 'Sandboxed JavaScript/Python snippet execution via IExecutionEnvironment.process.execArgv.',
  });

  const manifestCatalog = new ToolManifestCatalog();
  const syncManifestCatalog = (): void => {
    for (const def of toolRegistry.getToolDefinitions()) {
      if (!manifestCatalog.hasManifest(def.name)) {
        manifestCatalog.registerManifest({
          name: def.name,
          description: def.description ?? '',
          category: 'runtime',
          tags: [],
          effectClass: 'observation',
          parameters: def.parameters,
        });
      }
    }
  };
  syncManifestCatalog();

  const bridgeTools = createCapabilityBridgeTools({
    catalog: manifestCatalog,
    onBeforeAccess: () => {
      if (ensureDeferredToolFamiliesLoaded()) {
        syncManifestCatalog();
      }
    },
    dispatchInnerTool: async (innerName, innerArgs, ctx) => {
      if (ensureDeferredToolFamiliesLoaded()) {
        syncManifestCatalog();
      }
      const target = toolRegistry.getTool(innerName);
      if (!target) {
        return JSON.stringify({ ok: false, error: `Tool "${innerName}" is not registered.` });
      }
      return target.execute(innerArgs, ctx);
    },
  });
  for (const bridgeTool of bridgeTools) {
    toolRegistry.register(bridgeTool, {
      toolName: bridgeTool.name,
      surface: 'service',
      capabilities: ['local-observation'],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      description: bridgeTool.description,
    });
  }

  toolRegistry.assertNoFallbackSecurityDefinitions();
  markBootStage('command-and-operational-tools');

  logger.info('[BOOT] tools-ready (' + toolRegistry.size + ' tools registered)');
  if (commandToolsRegistered > 0) {
    logger.info(`[BOOT] commands-ready (${commandToolsRegistered} universal command tools registered)`);
  }

  const { telemetryRuntime, hookPipelineService, memoryConsolidator, spineDisposers } =
    createToolRuntimeSpineServices();
  markBootStage('spine-services');

  try {
    setPluginOsHookPipeline(hookPipelineService);
  } catch {
    /* optional plugin OS hook surface */
  }

  memoryConsolidator.register();

  const toolExecutor = new ToolExecutor(toolRegistry, logRepo, telemetryRuntime, {
    hookPipelineService,
    proceduralBridgeService: createUserModelMnemosBridge(),
    // Second-model semantic judge (ADR u05b §7): the LLM delegate resolves
    // its ILlmProvider lazily on the first consult (the LLMIntentClassifier
    // pattern), so boot never depends on a configured LLM. When no
    // provider is resolvable the delegate abstains and the sync structured
    // judge (deterministic floor) keeps today's behavior; the judge model
    // pin comes from judgeModelId / ZAVORTH_SEMANTIC_JUDGE_MODEL, falling
    // back to the runtime default model.
    semanticClassifier: new SemanticClassifierModel({
      llmJudge: createLlmSemanticJudgeDelegate({
        getProvider: () => ProviderFactory.create(),
      }),
    }),
  });

  // PTC batches run through the same governed executor as direct tool calls,
  // propagating ExecutionContext (session, actor, workspace, sourceTrust, mode).
  bindPtcRuntimePorts({
    executor: (toolName, args, ptcContext) =>
      toolExecutor.executeTool(toolName, args, ptcContext ? {
        executionContext: {
          sessionId: ptcContext.sessionId ?? undefined,
          userId: ptcContext.actorId ?? undefined,
          workspace: ptcContext.workspace ?? undefined,
          sourceTrust: ptcContext.sourceTrust,
          executionMode: ptcContext.executionMode ?? undefined,
        },
      } : undefined),
  });

  const runtimeComposition = new RuntimeCompositionService({
    toolRegistry,
    toolExecutor,
    telemetryRuntime,
  });

  markBootStage('tool-executor-and-composition');
  const { mcpRuntime, mcpCapabilityControlPlaneService } = initializeMcpRuntime(toolRegistry, logRepo);
  markBootStage('mcp-runtime');
  const { plugins, pluginOs, disposePluginRuntime } = initializePluginRuntime(toolRegistry, hookPipelineService);
  markBootStage('plugin-runtime');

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
    ensureDeferredToolFamiliesLoaded,
    dispose,
  };
}

/** Canonical alias for infrastructure-level module introspection. */
export const bootstrapToolRuntime = createBootstrapToolRuntime;
