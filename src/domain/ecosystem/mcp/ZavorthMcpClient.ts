import { logger } from '../../../logger.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { EventEmitter } from 'events';
import { buildMcpChildEnv } from './McpClientManager.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { McpTransportFactory, type McpServerSpec } from './McpTransportFactory.js';
import { readNegotiatedSupport, type McpCapabilitySupport, type McpCapabilityMatrix } from './CapabilityNegotiation.js';
import type { SecureStorageService } from '../../../services/SecureStorageService.js';

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

/**
 * Represents a registered external MCP server that the Zavorth can consume.
 * Think: GitHub MCP, SQLite MCP, Google Drive MCP, etc.
 *
 * Transport is agnostic: same registration describe a local stdio child, a
 * remote streamable-http endpoint or a legacy SSE server. Secrets never live
 * in the registration; headerRefs pull from the Secret Storage vault.
 */
export interface McpServerRegistration extends McpServerSpec {
  id: string;
  label: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  allowedEnv?: string[];
  enabled: boolean;
}

export interface McpDiscoveredTool {
  serverId: string;
  serverLabel: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolCallResult {
  serverId: string;
  toolName: string;
  content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>;
  isError: boolean;
}

type ClientEntry = {
  registration: McpServerRegistration;
  client: Client;
  transport: Transport;
  tools: McpDiscoveredTool[];
  connected: boolean;
  capabilitySupport?: McpCapabilitySupport;
  capabilityMatrix?: McpCapabilityMatrix;
};

/**
 * ZavorthMcpClient — The consumer side of Model Context Protocol.
 *
 * This module lets Zavorth agents seamlessly discover and invoke tools
 * exposed by any external MCP server (community or first-party), turning
 * the entire MCP ecosystem into a plug-and-play extension layer.
 *
 * Architecture decisions:
 *  - Each external server runs as a child process via StdioClientTransport.
 *  - Tool discovery is cached per-server and refreshed on reconnect.
 *  - All calls are routed through a unified `callTool()` surface that agents
 *    can invoke without knowing the underlying server topology.
 */
export class ZavorthMcpClient extends EventEmitter {
  private readonly servers = new Map<string, ClientEntry>();
  private readonly transportFactory: McpTransportFactory;

  constructor(
    private readonly registrations: McpServerRegistration[] = [],
    options: { transportFactory?: McpTransportFactory; secureStorage?: Pick<SecureStorageService, 'readSecret' | 'writeSecret'> } = {},
  ) {
    super();
    this.transportFactory = options.transportFactory || new McpTransportFactory({ secureStorage: options.secureStorage });
  }

  /**
   * Boot all enabled MCP servers, discover their tools, and cache the catalog.
   */
  public async connectAll(): Promise<void> {
    const enabled = this.registrations.filter((r) => r.enabled);
    const results = await Promise.allSettled(enabled.map((r) => this.connectServer(r)));

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === 'rejected') {
        logger.error(
          `[ZavorthMcpClient] Failed to connect to MCP server "${enabled[i].label}": ${result.reason}`,
        );
      }
    }
  }

  /**
   * Connect to a single external MCP server, discover tools, and store them.
   */
  public async connectServer(registration: McpServerRegistration): Promise<McpDiscoveredTool[]> {
    if (this.servers.has(registration.id)) {
      await this.disconnectServer(registration.id);
    }

    const transport = await this.transportFactory.create(registration);

    const client = new Client(
      { name: `zavorth-mcp-consumer/${registration.id}`, version: '1.0.0' },
      { capabilities: {} },
    );

    await client.connect(transport);

    // F26.1: negotiate supported capabilities so surfaces stay declaration-driven.
    let capabilitySupport: McpCapabilitySupport | undefined;
    let capabilityMatrix: McpCapabilityMatrix | undefined;
    try {
      const negotiated = readNegotiatedSupport(
        (client as unknown as { getServerCapabilities?: () => Record<string, unknown> }).getServerCapabilities?.(),
      );
      capabilitySupport = negotiated.support;
      capabilityMatrix = negotiated.matrix;
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn(`[MCP] capability negotiation failed for ${registration.id}: ${err.message}`);
    }

    const toolsResponse = await client.listTools();
    const tools: McpDiscoveredTool[] = (toolsResponse.tools || []).map((tool: McpTool) => ({
      serverId: registration.id,
      serverLabel: registration.label,
      name: tool.name,
      description: tool.description || '',
      inputSchema: tool.inputSchema || {},
    }));

    const entry: ClientEntry = {
      registration,
      client,
      transport,
      tools,
      connected: true,
      capabilitySupport,
      capabilityMatrix,
    };
    this.servers.set(registration.id, entry);

    // Negotiate capabilities with the server (F26.1) — no per-vendor branches,
    // strictly declarative read of what the server offers.
    try {
      const negotiation = readNegotiatedSupport(client.getServerCapabilities() as Record<string, unknown> | undefined);
      entry.capabilitySupport = negotiation.support;
      entry.capabilityMatrix = negotiation.matrix;
    } catch (error: unknown) {
      logger.warn(`[ZavorthMcpClient] capability negotiation failed for ${registration.id}: ${asErrorLike(error).message}`);
    }

    this.emit('server:connected', {
      serverId: registration.id,
      label: registration.label,
      toolCount: tools.length,
    });

    return tools;
  }

  /**
   * Disconnect and clean up a specific MCP server.
   */
  public async disconnectServer(serverId: string): Promise<void> {
    const entry = this.servers.get(serverId);
    if (!entry) return;

    try {
      await entry.client.close();
    } catch {
      // Server may already be dead
    }

    // Close transport to release file descriptors (stdio pipes)
    try {
      if (entry.transport && typeof entry.transport.close === 'function') {
        await entry.transport.close();
      }
    } catch {
      // Transport may already be closed
    }

    entry.connected = false;
    this.servers.delete(serverId);
    this.emit('server:disconnected', { serverId });
  }

  /**
   * Returns the full catalog of tools discovered across all connected servers.
   * Agents use this to decide which tool to invoke.
   */
  public listAllTools(): McpDiscoveredTool[] {
    const all: McpDiscoveredTool[] = [];
    for (const entry of this.servers.values()) {
      if (entry.connected) {
        all.push(...entry.tools);
      }
    }
    return all;
  }

  /**
   * Reads the negotiated support matrix for a connected server (F26.1).
   * Surfaces drive their UX strictly off these flags, never heuristics.
   */
  public getServerCapabilityMatrix(serverId: string): McpCapabilityMatrix | null {
    return this.servers.get(serverId)?.capabilityMatrix || null;
  }

  /**
   *  Graom taxonomy-free: this entry associates a server id with the declared
   *  MCP capability support read at handshake time.
   */
  public getServerCapabilitySupport(serverId: string): McpCapabilitySupport | null {
    return this.servers.get(serverId)?.capabilitySupport || null;
  }

  /**
   * Invoke a tool on its owning MCP server by name.
   * The router resolves which server owns the tool automatically.
   */
  public async callTool(toolName: string, args: Record<string, unknown>): Promise<McpToolCallResult> {
    const entry = this.findServerForTool(toolName);
    if (!entry) {
      return {
        serverId: 'unknown',
        toolName,
        content: [{ type: 'text', text: `MCP tool "${toolName}" not found on any connected server.` }],
        isError: true,
      };
    }

    try {
      const result = await entry.client.callTool({ name: toolName, arguments: args });
      return {
        serverId: entry.registration.id,
        toolName,
        content: (result.content || []) as McpToolCallResult['content'],
        isError: result.isError === true,
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      return {
        serverId: entry.registration.id,
        toolName,
        content: [{ type: 'text', text: `error invoking "${toolName}": ${error instanceof Error ? err.message : String(error)}` }],
        isError: true,
      };
    }
  }

  /**
   * Get a summary snapshot for the zavorthControl / observability layer.
   */
  public getSnapshot(): {
    connectedServers: number;
    totalTools: number;
    servers: Array<{ id: string; label: string; connected: boolean; toolCount: number }>;
  } {
    const servers = Array.from(this.servers.values()).map((entry) => ({
      id: entry.registration.id,
      label: entry.registration.label,
      connected: entry.connected,
      toolCount: entry.tools.length,
    }));

    return {
      connectedServers: servers.filter((s) => s.connected).length,
      totalTools: this.listAllTools().length,
      servers,
    };
  }

  /**
   * Graceful shutdown of all connected servers.
   */
  public async disconnectAll(): Promise<void> {
    const ids = Array.from(this.servers.keys());
    await Promise.allSettled(ids.map((id) => this.disconnectServer(id)));
  }

  private findServerForTool(toolName: string): ClientEntry | null {
    for (const entry of this.servers.values()) {
      if (entry.connected && entry.tools.some((t) => t.name === toolName)) {
        return entry;
      }
    }
    return null;
  }
}
