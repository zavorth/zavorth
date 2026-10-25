/**
 * Web & ecosystem tool registry - browser, fetch, search, scraping and the
 * plugin/MCP ecosystem surfaces.
 *
 * Category slice of the bootstrapToolRuntime decomposition: web tools
 * (stealth browsing, API clients, firecrawl, SearXNG), platform tools
 * (workflow builder, browser automation, integrations, tool policy),
 * collaboration tools (mesh, kanban, email, calendar) plus the MCP
 * (doctor/marketplace) and plugin (skills/providers/marketplace) ecosystem
 * registrations and runtime initializers.
 */

import type { ToolRegistry } from '../../domain/ecosystem/tools/ToolRegistry.js';
import { registerNetworkWebTools } from '../bootstrapToolRuntime.Network.Web.js';
import { registerNetworkPlatformTools } from '../bootstrapToolRuntime.Network.Platform.js';
import { registerNetworkCollaborationTools } from '../bootstrapToolRuntime.Network.Collaboration.js';
import { registerMcpTools, initializeMcpRuntime } from '../bootstrapToolRuntime.Mcp.js';
import { registerPluginTools, initializePluginRuntime } from '../bootstrapToolRuntime.Plugins.js';

export { initializeMcpRuntime, initializePluginRuntime };

/** Registers web, platform, collaboration, MCP and plugin ecosystem tools. */
export function registerWebEcosystemTools(toolRegistry: ToolRegistry): void {
  registerNetworkCollaborationTools(toolRegistry);
  registerNetworkWebTools(toolRegistry);
  registerNetworkPlatformTools(toolRegistry);
  registerMcpTools(toolRegistry);
  registerPluginTools(toolRegistry);
}
