import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { registerNetworkCollaborationTools } from './bootstrapToolRuntime.Network.Collaboration.js';
import { registerNetworkWebTools } from './bootstrapToolRuntime.Network.Web.js';
import { registerNetworkDevOpsTools } from './bootstrapToolRuntime.Network.DevOps.js';
import { registerNetworkPlatformTools } from './bootstrapToolRuntime.Network.Platform.js';
import { registerNetworkInfrastructureTools } from './bootstrapToolRuntime.Network.Infrastructure.js';
import { registerNetworkGovernedAdapterTools } from './bootstrapToolRuntime.Network.GovernedAdapters.js';

export function registerNetworkTools(toolRegistry: ToolRegistry): void {
  registerNetworkCollaborationTools(toolRegistry);
  registerNetworkWebTools(toolRegistry);
  registerNetworkDevOpsTools(toolRegistry);
  registerNetworkPlatformTools(toolRegistry);
  registerNetworkInfrastructureTools(toolRegistry);
  registerNetworkGovernedAdapterTools(toolRegistry);
}
