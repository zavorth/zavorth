import type { ZavorthCapabilityDescriptor } from './ZavorthCapabilityContract.js';

/**
 * Agnostic heuristic: infers risk class from tool metadata (name/description)
 * without hardcoding any vendor or domain.
 */
export function inferCapabilityRiskClass(name: string, description: string): 'read' | 'write' | 'send' {
  const haystack = `${name} ${description}`.toLowerCase();
  if (/\b(send|delete|remove|write|create|deploy|destroy|execute|purchase|pay|payment|charge|transfer|grant|upload)\b/.test(haystack)) {
    return 'send';
  }
  if (/\b(read|list|get|search|query|fetch|check|lookup|inspect|describe|watch)\b/.test(haystack)) {
    return 'read';
  }
  return 'write';
}

export function mcpServerToCapabilityNamespace(serverId: string): string {
  return `mcp-${serverId.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
}

export type McpToolLike = {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
};

/**
 * Bridges an arbitrary MCP server tool into a Zavorth capability descriptor.
 * Overrides via `x-zavorth-risk` on the tool annotation are honored first.
 */
export function mcpToolToCapabilityDescriptor(
  serverId: string,
  tool: McpToolLike,
): ZavorthCapabilityDescriptor {
  const namespace = mcpServerToCapabilityNamespace(serverId);
  const name = normalizeMcpToolIdentifier(tool.name);

  const annotations = (tool.inputSchema?._meta as Record<string, unknown> | undefined) || {};
  const declaredRisk = annotations['x-zavorth-risk'];
  const riskOverride = declaredRisk === 'read' || declaredRisk === 'write' || declaredRisk === 'send'
    ? declaredRisk
    : null;
  const riskClass = riskOverride || inferCapabilityRiskClass(tool.name, tool.description || '');

  return {
    id: `${namespace}.${name}`,
    provider: namespace,
    label: `${serverId}: ${tool.description || tool.name}`,
    adapterMethod: name,
    riskClass,
    previewPolicy: 'redacted-summary',
    parameters: [],
  };
}

export function normalizeMcpToolIdentifier(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}
