import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';

/**
 * The declared capabilities of any connected MCP server, composed strictly
 * from whatever the server actually reports at handshake time. No detection by
 * name, no per-vendor branches.
 */
export type McpCapabilitySupport = {
  tools: boolean;
  resources: boolean;
  prompts: boolean;
  sampling: boolean;
  roots: boolean;
  elicitation: boolean;
  logging: boolean;
};

export type McpCapabilityMatrix = {
  supported: string[];
  degraded: string[];
  absent: string[];
};

/** Builds the degradation matrix a server surface can render. */
export function buildCapabilityMatrix(support: McpCapabilitySupport): McpCapabilityMatrix {
  const supported = Object.entries(support)
    .filter(([, value]) => value === true)
    .map(([key]) => key);
  const degraded: string[] = [];
  const absent = Object.entries(support)
    .filter(([, value]) => value !== true)
    .map(([key]) => key);
  return { supported, degraded, absent };
}

/**
 * Reads the support surface directly from the connected client's declared
 * capabilities object (Server intersects with *request params validated).
 */
export function readCapabilitySupport(
  capabilities: { tools?: unknown; resources?: unknown; prompts?: unknown; sampling?: unknown; roots?: unknown; elicitation?: unknown; logging?: unknown } | undefined,
): McpCapabilitySupport {
  const safe = capabilities || {};
  return {
    tools: Boolean(safe.tools),
    resources: Boolean(safe.resources),
    prompts: Boolean(safe.prompts),
    sampling: Boolean(safe.sampling),
    roots: Boolean(safe.roots),
    elicitation: Boolean(safe.elicitation),
    logging: Boolean(safe.logging),
  };
}

/**
 * Reads the server's declared capabilities and returns the support matrix,
 * WITHOUT any additional handshake. Call this once the client has connected.
 */
export function readNegotiatedSupport(
  capabilities: Record<string, unknown> | undefined,
): { support: McpCapabilitySupport; matrix: McpCapabilityMatrix } {
  const support = readCapabilitySupport(capabilities);
  return { support, matrix: buildCapabilityMatrix(support) };
}
