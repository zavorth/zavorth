import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { DateTimeTool } from '../tools/DateTimeTool.js';
import { RemoteShellTool } from '../tools/RemoteShellTool.js';
import { QueryExternalAiTool } from '../tools/QueryExternalAiTool.js';
import { SandboxExecutionTool } from '../tools/SandboxExecutionTool.js';
import { AgentCodeModeTool } from '../tools/AgentCodeModeTool.js';
import { Mem0Tool } from '../tools/Mem0Tool.js';
import { DesktopAutomationTool } from '../tools/DesktopAutomationTool.js';
import { PlanMnemosScopeTool } from '../tools/PlanMnemosScopeTool.js';
import { EnableMnemosTool } from '../tools/EnableMnemosTool.js';
import { ToolRuntimeHandsTool as EchoHandsTool } from '../tools/ToolRuntimeHandsTool.js';
import { ConfigureLlmProfileTool } from '../tools/ConfigureLlmProfileTool.js';
import { ZavorthActionTool } from '../tools/ZavorthActionTool.js';
import { ShowWidgetTool } from '../tools/ShowWidgetTool.js';
import { wireSelfConfigToolRuntime } from './selfConfigWiring.js';
import { config as runtimeConfig } from '../config/index.js';

/**
 * Host environment and execution-surface tools: time, remote shells, external
 * AI queries, sandboxed execution, desktop automation and the mnemos tooling.
 */
export function registerCoreEnvironmentTools(toolRegistry: ToolRegistry): void {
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
  toolRegistry.register(new ShowWidgetTool());

  wireSelfConfigToolRuntime(toolRegistry, {
    projectRoot: runtimeConfig.projectRoot || process.cwd(),
  });
}