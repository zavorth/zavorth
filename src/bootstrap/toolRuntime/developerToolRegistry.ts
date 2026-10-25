/**
 * Developer tool registry - code, terminal, filesystem and git tooling.
 *
 * Category slice of the bootstrapToolRuntime decomposition: coding
 * intelligence (review, LSP, graph, formatter, worktree, auto-repair),
 * DevOps operations (docker compose, ssh tunnels, watchers, sandboxes) and
 * developer infrastructure (containers, databases, advanced filesystem,
 * network diagnostics, security scanning, terminal backends).
 */

import type { ToolRegistry } from '../../domain/ecosystem/tools/ToolRegistry.js';
import { registerCodingTools } from '../bootstrapToolRuntime.Coding.js';
import { registerNetworkDevOpsTools } from '../bootstrapToolRuntime.Network.DevOps.js';
import { registerNetworkInfrastructureTools } from '../bootstrapToolRuntime.Network.Infrastructure.js';

/** Registers coding, DevOps and developer-infrastructure tools. */
export function registerDeveloperTools(toolRegistry: ToolRegistry): void {
  registerCodingTools(toolRegistry);
  registerNetworkDevOpsTools(toolRegistry);
  registerNetworkInfrastructureTools(toolRegistry);
}
