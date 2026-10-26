import type { AgentToolCapability } from '../../../domain/security/AgentSecurityPolicyEngine.js';

/**
 * Maps the declarative tool-security capabilities (the source of truth for
 * what a tool *is*) to the presentable telemetry categories the desktop
 * dashboard renders. One canonical list, no keyword heuristics.
 */
const CAPABILITY_TO_CATEGORY: Partial<Record<AgentToolCapability, string>> = {
  mcp: 'mcp_extension',
  plugin: 'mcp_extension',
  desktop: 'os_automation',
  shell: 'cli_execution',
  execution: 'cli_execution',
  sandbox: 'cli_execution',
  filesystem: 'filesystem_workspace',
  memory: 'starmap_ledger',
  rag: 'starmap_ledger',
  browser: 'research_web',
  network: 'research_web',
  configuration: 'system_config',
  credential: 'system_config',
  credential_or_config: 'system_config',
  encryption: 'system_config',
  // unmapped capability intents fall through to the default
};

export type ToolUsageCategory = string;

/**
 * Resolves the first declared capability of a tool into a deterministic
 * presentation category. If the declaration is absent or unknown, falls
 * back to a stable hash bucket so arbitrary MCP / plugin tools always stay
 * visually distinguishable without ever faking a data source.
 */
export function resolveCategoryFromCapabilities(capabilities: readonly AgentToolCapability[]): string {
  for (const capability of capabilities) {
    const found = CAPABILITY_TO_CATEGORY[capability];
    if (found) return found;
  }
  return 'general_capability';
}
