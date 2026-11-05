/**
 * Shared handle so first-party MCP bridge plugins can soft-invoke tools
 * against the live McpRuntimeService without constructing a second instance.
 */

export type PluginOsMcpInvokeInput = {
  serverId: string;
  tool?: string | null;
  name?: string | null;
  args?: Record<string, unknown>;
  arguments?: Record<string, unknown>;
  params?: Record<string, unknown>;
};

export type PluginOsMcpInvokeResult = {
  ok: boolean;
  serverId?: string;
  tool?: string | null;
  result?: unknown;
  reason?: string;
  message?: string;
  tools?: string[];
  status?: string | null;
  setup?: string[];
};

export type PluginOsMcpHealthResult = {
  serverId: string;
  status: 'online' | 'offline';
  latencyMs: number;
  toolCount: number;
  serverVersion: string | null;
  error: string | null;
};

export type PluginOsMcpRuntimeHandle = {
  invoke?(input: PluginOsMcpInvokeInput): Promise<PluginOsMcpInvokeResult | unknown>;
  callTool?(
    serverId: string,
    tool: string,
    args?: Record<string, unknown>,
  ): Promise<PluginOsMcpInvokeResult | unknown>;
  /**
   * Calls a remote tool without the runtime enrichment, so the caller asks
   * the server the question it means instead of the question of the current
   * session.
   */
  invokeTrusted?(input: {
    serverId: string;
    tool: string;
    args?: Record<string, unknown>;
  }): Promise<{
    ok: boolean;
    serverId: string;
    tool: string;
    result?: string;
    reason?: string;
    message?: string;
  }>;
  healthProbe?(serverId: string): Promise<PluginOsMcpHealthResult | null>;
  readSnapshot?(): {
    generatedAt?: string;
    entries?: Array<{
      id: string;
      status?: string;
      enabled?: boolean;
      transport?: 'stdio' | 'streamable-http' | 'sse';
      endpoint?: string | null;
      command?: string | null;
      toolCount?: number;
      toolNames?: string[];
      capability?: string | null;
      lastError?: string | null;
      lastConnectedAt?: string | null;
    }>;
    summary?: Record<string, unknown>;
  };
};

let sharedMcpRuntime: PluginOsMcpRuntimeHandle | null = null;

export function setPluginOsMcpRuntime(runtime: PluginOsMcpRuntimeHandle | null): void {
  sharedMcpRuntime = runtime;
}

export function getPluginOsMcpRuntime(): PluginOsMcpRuntimeHandle | null {
  return sharedMcpRuntime;
}

export async function invokePluginOsMcp(
  input: PluginOsMcpInvokeInput,
): Promise<PluginOsMcpInvokeResult> {
  const runtime = sharedMcpRuntime;
  if (!runtime) {
    return {
      ok: false,
      reason: 'mcp_runtime_unavailable',
      serverId: String(input.serverId || ''),
      message: 'McpRuntime is not wired into Plugin OS yet. Start the gateway/runtime first.',
      setup: [
        'Ensure the Zavorth runtime bootstrap completed',
        'Enable the MCP server in config/mcp-servers.json',
        'CLI: zavorth plugins mcp list',
      ],
    };
  }

  try {
    if (typeof runtime.invoke === 'function') {
      const result = await runtime.invoke(input);
      if (result && typeof result === 'object' && 'ok' in (result as object)) {
        return result as PluginOsMcpInvokeResult;
      }
      return {
        ok: true,
        serverId: input.serverId,
        tool: input.tool || input.name || null,
        result,
      };
    }

    const tool = String(input.tool || input.name || '').trim();
    if (typeof runtime.callTool === 'function' && tool) {
      const args = (input.args || input.arguments || input.params || {}) as Record<string, unknown>;
      const result = await runtime.callTool(input.serverId, tool, args);
      if (result && typeof result === 'object' && 'ok' in (result as object)) {
        return result as PluginOsMcpInvokeResult;
      }
      return {
        ok: true,
        serverId: input.serverId,
        tool,
        result,
      };
    }

    if (typeof runtime.readSnapshot === 'function' && !tool) {
      const snapshot = runtime.readSnapshot();
      const entry = (snapshot.entries || []).find((item) => item.id === input.serverId);
      return {
        ok: true,
        serverId: input.serverId,
        tools: entry?.toolNames || [],
        status: entry?.status || null,
        message: entry ? `MCP server ${input.serverId} status=${entry.status || 'unknown'}`
          : `MCP server ${input.serverId} not present in runtime snapshot`,
      };
    }

    return {
      ok: false,
      reason: 'mcp_runtime_no_invoke',
      serverId: input.serverId,
      setup: [
        'McpRuntime is present but does not expose invoke/callTool',
        'Upgrade runtime or enable the target MCP server',
      ],
    };
  } catch (error: unknown) {
    return {
      ok: false,
      serverId: input.serverId,
      reason: 'mcp_invoke_error',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
