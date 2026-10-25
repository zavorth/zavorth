import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { ZavorthWorkflowBuilderTool } from '../domain/ecosystem/tools/ZavorthWorkflowBuilderTool.js';
import { ZavorthEdgeComputingTool } from '../domain/ecosystem/tools/ZavorthEdgeComputingTool.js';
import { ZavorthBrowserAutomationTool } from '../domain/ecosystem/tools/ZavorthBrowserAutomationTool.js';
import { ZavorthIntegrationsTool } from '../domain/ecosystem/tools/ZavorthIntegrationsTool.js';
import { ZavorthToolAvailabilityTool } from '../domain/ecosystem/tools/ZavorthToolAvailabilityTool.js';
import { ZavorthToolPolicyTool } from '../domain/ecosystem/tools/ZavorthToolPolicyTool.js';
import { ZavorthDataScienceTool } from '../domain/ecosystem/tools/ZavorthDataScienceTool.js';
import { ZavorthMlOpsTool } from '../domain/ecosystem/tools/ZavorthMlOpsTool.js';

export function registerNetworkPlatformTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthWorkflowBuilderTool());
  toolRegistry.register(new ZavorthEdgeComputingTool());
  toolRegistry.register(new ZavorthBrowserAutomationTool());
  toolRegistry.register(new ZavorthIntegrationsTool());
  toolRegistry.register(new ZavorthToolAvailabilityTool());
  toolRegistry.register(new ZavorthToolPolicyTool());
  toolRegistry.register(new ZavorthDataScienceTool());
  toolRegistry.register(new ZavorthMlOpsTool());
}
