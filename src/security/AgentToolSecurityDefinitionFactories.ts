import type { AgentToolSecurityDefinition } from './AgentSecurityPolicyEngine.js';
import { normalizeAgentToolSecurityDefinition } from './AgentSecurityPolicyEngine.js';

export function createMcpAgentToolSecurityDefinition(
  toolName: string,
  description = 'External MCP tool exposed to the local agent runtime.',
  riskClass?: 'read' | 'write' | 'send',
): AgentToolSecurityDefinition {
  const inferred = riskClass === 'send'
    ? { defaultRisk: 'dangerous' as const, requiresConfirmation: true, canExfiltrateData: true }
    : riskClass === 'write'
      ? { defaultRisk: 'review' as const, requiresConfirmation: true, canExfiltrateData: false }
      : riskClass === 'read'
        ? { defaultRisk: 'review' as const, requiresConfirmation: false, canExfiltrateData: false }
        : { defaultRisk: 'review' as const, requiresConfirmation: true, canExfiltrateData: false };
  return normalizeAgentToolSecurityDefinition({
    toolName,
    surface: 'mcp-tool',
    capabilities: ['mcp', 'network', 'external-send', 'untrusted-input'],
    ...inferred,
    description,
    source: 'inferred',
  });
}

export function createFallbackAgentToolSecurityDefinition(
  toolName: string,
  description = 'Registered tool without an explicit security definition.',
): AgentToolSecurityDefinition {
  return normalizeAgentToolSecurityDefinition({
    toolName,
    surface: 'unknown',
    capabilities: ['unknown'],
    defaultRisk: 'forbidden',
    requiresConfirmation: false,
    description,
    source: 'fallback',
  });
}
