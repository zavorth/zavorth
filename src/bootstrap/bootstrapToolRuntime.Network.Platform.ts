import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { ZavorthWorkflowBuilderTool } from '../tools/ZavorthWorkflowBuilderTool.js';
import { ZavorthEdgeComputingTool } from '../tools/ZavorthEdgeComputingTool.js';
import { ZavorthBrowserAutomationTool } from '../tools/ZavorthBrowserAutomationTool.js';
import { ZavorthIntegrationsTool } from '../tools/ZavorthIntegrationsTool.js';
import { ZavorthToolAvailabilityTool } from '../tools/ZavorthToolAvailabilityTool.js';
import { ZavorthToolPolicyTool } from '../tools/ZavorthToolPolicyTool.js';
import { ZavorthDataScienceTool } from '../tools/ZavorthDataScienceTool.js';
import { ZavorthMlOpsTool } from '../tools/ZavorthMlOpsTool.js';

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
