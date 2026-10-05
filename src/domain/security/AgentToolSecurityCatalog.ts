import type { AgentToolSecurityDefinition } from './AgentSecurityPolicyEngine.js';
import { normalizeAgentToolSecurityDefinition } from './AgentSecurityPolicyEngine.js';
import { createFallbackAgentToolSecurityDefinition } from './AgentToolSecurityDefinitionFactories.js';
import { CORE_AGENT_TOOL_SECURITY_DEFINITIONS } from './definitions/AgentToolSecurity.CoreDefinitions.js';
import { CODING_AGENT_TOOL_SECURITY_DEFINITIONS } from './definitions/AgentToolSecurity.CodingDefinitions.js';
import { ECOSYSTEM_AGENT_TOOL_SECURITY_DEFINITIONS } from './definitions/AgentToolSecurity.EcosystemDefinitions.js';
import { SURFACE_AGENT_TOOL_SECURITY_DEFINITIONS } from './definitions/AgentToolSecurity.SurfaceDefinitions.js';
export { createMcpAgentToolSecurityDefinition } from './AgentToolSecurityDefinitionFactories.js';

export const NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS: AgentToolSecurityDefinition[] = [
  ...CORE_AGENT_TOOL_SECURITY_DEFINITIONS,
  ...CODING_AGENT_TOOL_SECURITY_DEFINITIONS,
  ...ECOSYSTEM_AGENT_TOOL_SECURITY_DEFINITIONS,
  ...SURFACE_AGENT_TOOL_SECURITY_DEFINITIONS,
];

export { BOOTSTRAP_NATIVE_TOOL_SECURITY_MANIFEST } from './AgentToolSecurityBootstrapManifest.js';

const NATIVE_DEFINITIONS_BY_NAME = new Map(
  NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS.map((definition) => [
    definition.toolName.toLowerCase(),
    normalizeAgentToolSecurityDefinition({ ...definition, source: 'explicit' }),
  ]),
);

export function listExplicitNativeToolSecurityNames(): string[] {
  return Array.from(NATIVE_DEFINITIONS_BY_NAME.keys()).sort();
}

export function findMissingExplicitNativeToolSecurityDefinitions(toolNames: string[]): string[] {
  return Array.from(
    new Set(
      toolNames
        .map((toolName) =>
          String(toolName || '')
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean)
        .filter((toolName) => !NATIVE_DEFINITIONS_BY_NAME.has(toolName)),
    ),
  ).sort();
}

export function assertExplicitNativeToolSecurityDefinitions(toolNames: string[]): void {
  const missing = findMissingExplicitNativeToolSecurityDefinitions(toolNames);
  if (missing.length > 0) {
    throw new Error(
      `Missing explicit native tool security definition(s): ${missing.join(', ')}. ` +
        'Add them to NATIVE_AGENT_TOOL_SECURITY_DEFINITIONS before exposing the tool.',
    );
  }
}

export { createFallbackAgentToolSecurityDefinition } from './AgentToolSecurityDefinitionFactories.js';

/** First-party Plugin OS command aliases resolved as inferred (not fallback). */
const PLUGIN_OS_SAFE_COMMAND_ALIASES = new Map<
  string,
  {
    capabilities: AgentToolSecurityDefinition['capabilities'];
    description: string;
  }
>([
  [
    'search_query',
    { capabilities: ['network', 'untrusted-input'], description: 'Plugin OS web search query (first-party).' },
  ],
  [
    'search_status',
    { capabilities: ['local-observation'], description: 'Plugin OS search backend status (first-party).' },
  ],
  [
    'doctor_run',
    {
      capabilities: ['local-observation', 'filesystem'],
      description: 'Plugin OS workspace doctor health check (first-party).',
    },
  ],
  ['doctor_env', { capabilities: ['local-observation'], description: 'Plugin OS env profile report (first-party).' }],
  [
    'github_status',
    { capabilities: ['network', 'local-observation'], description: 'Plugin OS GitHub status (first-party).' },
  ],
  [
    'github_pr_list',
    { capabilities: ['network', 'local-observation'], description: 'Plugin OS GitHub PR list (first-party).' },
  ],
  [
    'security_scan',
    { capabilities: ['local-observation'], description: 'Plugin OS security guidance scan (first-party).' },
  ],
  ['secrets_scan', { capabilities: ['local-observation'], description: 'Plugin OS secrets scan (first-party).' }],
  [
    'router_recommend',
    { capabilities: ['local-observation'], description: 'Plugin OS capability router recommend (first-party).' },
  ],
  [
    'cost_summary',
    { capabilities: ['local-observation'], description: 'Plugin OS cost tracker summary (first-party).' },
  ],
  [
    'memory_get',
    {
      capabilities: ['memory', 'filesystem', 'local-observation'],
      description: 'Plugin OS local memory get (first-party).',
    },
  ],
  [
    'memory_search',
    {
      capabilities: ['memory', 'filesystem', 'local-observation'],
      description: 'Plugin OS local memory search (first-party).',
    },
  ],
]);

const PLUGIN_OS_REVIEW_COMMAND_ALIASES = new Map<
  string,
  {
    capabilities: AgentToolSecurityDefinition['capabilities'];
    description: string;
  }
>([
  [
    'memory_write',
    { capabilities: ['memory', 'filesystem'], description: 'Plugin OS local memory write (first-party).' },
  ],
  [
    'pr_ship_create',
    { capabilities: ['network', 'external-send'], description: 'Plugin OS create/ship pull request (first-party).' },
  ],
  [
    'notify_deliver',
    { capabilities: ['network', 'external-send'], description: 'Plugin OS notify outbox deliver (first-party).' },
  ],
]);

function createInferredPluginOsDynamicToolSecurityDefinition(
  toolName: string,
  _normalized: string,
  description?: string,
): AgentToolSecurityDefinition {
  return normalizeAgentToolSecurityDefinition({
    toolName,
    surface: 'plugin',
    capabilities: ['plugin', 'filesystem', 'network', 'untrusted-input'],
    defaultRisk: 'review',
    requiresConfirmation: true,
    description:
      description || 'Dynamic Plugin OS tool without an explicit security definition (inferred, fail-closed).',
    source: 'inferred',
  });
}

function createInferredPluginOsCommandAliasSecurityDefinition(
  toolName: string,
  normalized: string,
): AgentToolSecurityDefinition | null {
  const safe = PLUGIN_OS_SAFE_COMMAND_ALIASES.get(normalized);
  if (safe) {
    return normalizeAgentToolSecurityDefinition({
      toolName,
      surface: 'plugin',
      capabilities: [...safe.capabilities],
      defaultRisk: 'safe',
      requiresConfirmation: false,
      description: safe.description,
      source: 'inferred',
    });
  }

  const review = PLUGIN_OS_REVIEW_COMMAND_ALIASES.get(normalized);
  if (review) {
    return normalizeAgentToolSecurityDefinition({
      toolName,
      surface: 'plugin',
      capabilities: [...review.capabilities],
      defaultRisk: 'review',
      requiresConfirmation: true,
      description: review.description,
      source: 'inferred',
    });
  }

  return null;
}

export function resolveDefaultAgentToolSecurityDefinition(
  toolName: string,
  description?: string,
): AgentToolSecurityDefinition {
  const normalized = String(toolName || '')
    .trim()
    .toLowerCase();
  const known = NATIVE_DEFINITIONS_BY_NAME.get(normalized);
  if (known) {
    return {
      ...known,
      capabilities: [...known.capabilities],
    };
  }

  // Dynamic Plugin OS tool names (plugin.<id>.<capability> fallbacks).
  if (normalized.startsWith('plugin.')) {
    return createInferredPluginOsDynamicToolSecurityDefinition(toolName, normalized, description);
  }

  // Common first-party Plugin OS command aliases.
  const aliasDefinition = createInferredPluginOsCommandAliasSecurityDefinition(toolName, normalized);
  if (aliasDefinition) {
    return aliasDefinition;
  }

  // Dynamically registered MCP-prefixed tools without an explicit catalog entry.
  if (normalized.startsWith('mcp_')) {
    return normalizeAgentToolSecurityDefinition({
      toolName,
      surface: 'mcp-tool',
      capabilities: ['mcp', 'network', 'untrusted-input'],
      defaultRisk: 'review',
      requiresConfirmation: true,
      description: description || 'MCP-prefixed tool without an explicit security definition (inferred).',
      source: 'inferred',
    });
  }

  return createFallbackAgentToolSecurityDefinition(toolName, description);
}
