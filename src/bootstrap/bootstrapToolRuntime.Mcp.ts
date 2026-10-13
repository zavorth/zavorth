import type { ToolRegistry } from '../tools/ToolRegistry.js';
import type { LogRepository } from '../storage/LogRepository.js';
import { McpRuntimeService } from '../mcp/McpRuntimeService.js';
import { McpCapabilityControlPlaneService } from '../domain/ecosystem/infrastructure/mcp/McpCapabilityControlPlaneService.js';
import { ZavorthMcpDoctorTool } from '../tools/ZavorthMcpDoctorTool.js';
import { ZavorthMcpMarketplaceTool } from '../tools/ZavorthMcpMarketplaceTool.js';
import { setPluginOsMcpRuntime } from "../domain/ecosystem/infrastructure/plugins/PluginOsMcpRuntimeAccess.js";

export function registerMcpTools(toolRegistry: ToolRegistry): void {
  toolRegistry.register(new ZavorthMcpDoctorTool());
  toolRegistry.register(new ZavorthMcpMarketplaceTool());
}

export function initializeMcpRuntime(
  toolRegistry: ToolRegistry,
  logRepo: LogRepository,
): {
  mcpRuntime: McpRuntimeService;
  mcpCapabilityControlPlaneService: McpCapabilityControlPlaneService;
} {
  const mcpRuntime = new McpRuntimeService(toolRegistry, logRepo);
  try {
    setPluginOsMcpRuntime(mcpRuntime);
  } catch {
    /* soft-fail */
  }

  return {
    mcpRuntime,
    mcpCapabilityControlPlaneService: new McpCapabilityControlPlaneService(),
  };
}
