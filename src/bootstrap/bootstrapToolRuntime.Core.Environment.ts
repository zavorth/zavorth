import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { DateTimeTool } from '../domain/ecosystem/tools/DateTimeTool.js';
import { RemoteShellTool } from '../domain/ecosystem/tools/RemoteShellTool.js';
import { QueryExternalAiTool } from '../domain/ecosystem/tools/QueryExternalAiTool.js';
import { SandboxExecutionTool } from '../domain/ecosystem/tools/SandboxExecutionTool.js';
import { AgentCodeModeTool } from '../domain/ecosystem/tools/AgentCodeModeTool.js';
import { Mem0Tool } from '../domain/ecosystem/tools/Mem0Tool.js';
import { DesktopAutomationTool } from '../domain/ecosystem/tools/DesktopAutomationTool.js';
import { PlanMnemosScopeTool } from '../domain/ecosystem/tools/PlanMnemosScopeTool.js';
import { EnableMnemosTool } from '../domain/ecosystem/tools/EnableMnemosTool.js';
import { ToolRuntimeHandsTool as EchoHandsTool } from '../domain/ecosystem/tools/ToolRuntimeHandsTool.js';
import { ConfigureLlmProfileTool } from '../domain/ecosystem/tools/ConfigureLlmProfileTool.js';
import { ZavorthActionTool } from '../domain/ecosystem/tools/ZavorthActionTool.js';
import { ShowWidgetTool } from '../domain/ecosystem/tools/ShowWidgetTool.js';
import { ChatWidgetStreamingService } from '../domain/surface/application/services/ChatWidgetStreamingService.js';
import type { AgentRunRuntimeEventBus } from '../domain/execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { ServiceTokens } from './ServiceTokens.js';
import { wireSelfConfigToolRuntime } from './selfConfigWiring.js';
import { getSubsystemRegistry } from './sparkComposition.js';
import { config as runtimeConfig } from '../shared/config/index.js';

export interface CoreEnvironmentToolsOptions {
  streamingService?: ChatWidgetStreamingService;
  eventBus?: AgentRunRuntimeEventBus | null;
}

/**
 * Host environment and execution-surface tools: time, remote shells, external
 * AI queries, sandboxed execution, desktop automation and the mnemos tooling.
 */
export function registerCoreEnvironmentTools(
  toolRegistry: ToolRegistry,
  options?: CoreEnvironmentToolsOptions,
): void {
  toolRegistry.register(new DateTimeTool());
  toolRegistry.register(new RemoteShellTool());
  toolRegistry.register(new QueryExternalAiTool());
  toolRegistry.register(new SandboxExecutionTool());
  toolRegistry.register(new AgentCodeModeTool());
  toolRegistry.register(new Mem0Tool());
  toolRegistry.register(new DesktopAutomationTool());
  toolRegistry.register(new PlanMnemosScopeTool());
  toolRegistry.register(new EnableMnemosTool());
  toolRegistry.register(new EchoHandsTool());
  toolRegistry.register(new ConfigureLlmProfileTool());
  toolRegistry.register(new ZavorthActionTool());

  const streamingService =
    options?.streamingService ??
    (ServiceRegistry.has(ServiceTokens.ChatWidgetStreamingService)
      ? ServiceRegistry.get(ServiceTokens.ChatWidgetStreamingService)
      : new ChatWidgetStreamingService());
  const eventBus =
    options?.eventBus ??
    (ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)
      ? ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus)
      : null);
  toolRegistry.register(new ShowWidgetTool(streamingService, eventBus));

  wireSelfConfigToolRuntime(toolRegistry, {
    projectRoot: runtimeConfig.projectRoot || process.cwd(),
    subsystemRegistry: getSubsystemRegistry(),
  });
}