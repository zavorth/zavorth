import { logger } from '../../../logger.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { createMcpAgentToolSecurityDefinition } from '../../../domain/security/AgentToolSecurityCatalog.js';
import { McpToolWrapper } from '../tools/McpToolWrapper.js';
import { ToolRegistry } from '../tools/ToolRegistry.js';
import type { McpToolArgumentEnricher } from './McpToolArgumentEnricher.js';
import { inferCapabilityRiskClass } from '../../../shared/runtime/capability/McpCapabilityBridge.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from '../tools/ToolDeclarativeMetadata.js';
import {
  isHttpTransport,
  McpTransportFactory,
  type McpReconnectPolicy,
  type McpServerSpec,
  type McpTransportKind,
  withMcpReconnect,
} from './McpTransportFactory.js';

interface McpToolInputSchema {
  type?: string;
  properties?: Record<string, McpToolInputSchemaProperty>;
  required?: string[];
}

interface McpToolInputSchemaProperty {
  type?: string;
  description?: string;
  enum?: string[];
}

/** Server spec consumed by the manager: transport-agnostic by design. */
export type McpManagerSpec = McpServerSpec;

/** Default resilient reconnect policy for remote (HTTP/SSE) transports. */
export const DEFAULT_HTTP_RECONNECT_POLICY: Readonly<McpReconnectPolicy> = Object.freeze({
  enabled: true,
  initialDelayMs: 500,
  maxDelayMs: 30_000,
  maxAttempts: 5,
  jitterRatio: 0.3,
});

export type McpManagerHealth = {
  serverId: string;
  status: 'online' | 'offline';
  latencyMs: number;
  toolCount: number;
  serverVersion: string | null;
  error: string | null;
};

/**
 * McpClientManager - Owns the live connection to one MCP server over any
 * canonical transport (stdio, streamable-http, sse), discovers its tools and
 * registers them in the Zavorth ToolRegistry dynamically. Remote transports
 * reconnect with exponential backoff and jitter on transient failures.
 */
export class McpClientManager {
  public readonly name: string;
  public readonly transportKind: McpTransportKind;

  private readonly spec: McpManagerSpec;
  private readonly transportFactory: Pick<McpTransportFactory, 'create'>;
  private readonly reconnectPolicy: McpReconnectPolicy;
  private readonly argumentEnricher: McpToolArgumentEnricher | undefined;
  private client: Client | null = null;
  private transport: Transport | null = null;

  constructor(
    spec: McpManagerSpec,
    options?: {
      transportFactory?: Pick<McpTransportFactory, 'create'>;
      reconnectPolicy?: McpReconnectPolicy;
      /** Adds the runtime facts a remote tool needs before the call leaves. */
      argumentEnricher?: McpToolArgumentEnricher;
    },
  ) {
    this.name = String(spec.id || '').trim();
    this.transportKind = spec.transport || 'stdio';
    this.spec = spec;
    this.transportFactory = options?.transportFactory ?? new McpTransportFactory();
    this.reconnectPolicy = options?.reconnectPolicy ?? DEFAULT_HTTP_RECONNECT_POLICY;
    this.argumentEnricher = options?.argumentEnricher;
  }

  /**
   * Connects to the server over its declared transport, discovers tools and
   * registers them in the registry. Remote transports retry transient
   * failures with backoff + jitter so a flaky endpoint does not require a
   * Zavorth restart.
   */
  public async connect(registry: ToolRegistry): Promise<void> {
    logger.info(`[MCP] Connecting to server ${this.name} over ${this.transportKind}...`);
    // A failed connect attempt poisons both the SDK Protocol instance and the
    // transport, so every attempt (initial or retry) builds a fresh pair and
    // the failed pair is destroyed best-effort (zero socket/listener leaks).
    const doConnect = async (): Promise<void> => {
      const transport = await this.transportFactory.create(this.spec);
      const client = new Client({ name: 'zavorth-host', version: '1.0.0' }, { capabilities: {} });
      try {
        await client.connect(transport);
      } catch (error: unknown) {
        this.client = null;
        this.transport = null;
        try {
          await transport.close();
        } catch (error) { logger.debug('Best-effort teardown: the failed transport may already be dead.', error); }
        throw error;
      }
      this.client = client;
      this.transport = transport;
    };
    if (isHttpTransport(this.transportKind) && this.reconnectPolicy.enabled) {
      await withMcpReconnect(
        this.reconnectPolicy,
        doConnect,
        (attempt, error) => {
          logger.warn(
            `[MCP] Connect attempt ${attempt + 1} failed for ${this.name}: ${asErrorLike(error).message}`,
          );
        },
      );
    } else {
      await doConnect();
    }

    logger.info(`[MCP] Server [${this.name}] connected successfully!`);
    await this.discoverAndRegisterTools(registry);
  }

  /**
   * Live handshake health probe: a real listTools round-trip on the connected
   * client, measuring latency and tool count. Never spawns test processes.
   */
  public async healthCheck(): Promise<McpManagerHealth> {
    const startedAt = Date.now();
    if (!this.transport || !this.client) {
      return {
        serverId: this.name,
        status: 'offline',
        latencyMs: 0,
        toolCount: 0,
        serverVersion: null,
        error: 'never connected',
      };
    }
    try {
      const response = await this.client.listTools();
      return {
        serverId: this.name,
        status: 'online',
        latencyMs: Date.now() - startedAt,
        toolCount: response?.tools?.length ?? 0,
        serverVersion: this.readServerVersion(),
        error: null,
      };
    } catch (error: unknown) {
      return {
        serverId: this.name,
        status: 'offline',
        latencyMs: Date.now() - startedAt,
        toolCount: 0,
        serverVersion: null,
        error: asErrorLike(error).message,
      };
    }
  }

  private readServerVersion(): string | null {
    try {
      const version = (this.client as { getServerVersion?: () => unknown } | null)?.getServerVersion?.();
      if (typeof version === 'string') return version;
      if (version && typeof version === 'object' && 'version' in version) {
        const raw = (version as { version?: unknown }).version;
        if (typeof raw === 'string' && raw.length > 0) return raw;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Requests the list of tools this server has and converts them to LLM JSON Schema.
   */
  private async discoverAndRegisterTools(registry: ToolRegistry): Promise<void> {
    const client = this.client;
    if (!client) {
      logger.warn(`[MCP] Server ${this.name} has no live client; skipping tool discovery.`);
      return;
    }
    const response = await client.listTools();

    if (!response || !response.tools) {
      logger.warn(`[MCP] No tools exposed by server ${this.name}.`);
      return;
    }

    logger.info(`[MCP] ${response.tools.length} modules/tools found on server ${this.name}`);

    for (const tool of response.tools) {
      const inputSchema = tool.inputSchema as McpToolInputSchema;

      const parameters: ToolDefinition['parameters'] = {
        type: 'object',
        properties: {},
        required: inputSchema.required || [],
      };

      if (inputSchema.properties) {
        for (const [key, prop] of Object.entries(inputSchema.properties)) {
          parameters.properties[key] = {
            type: prop.type || 'string',
            description: prop.description || '',
          };
          if (prop.enum) {
            parameters.properties[key].enum = prop.enum;
          }
        }
      }

      const baseToolName = normalizeMcpToolName(tool.name);
      if (!baseToolName) {
        logger.warn(`[MCP] Tool with invalid name ignored on server ${this.name}: ${tool.name}`);
        continue;
      }

      const safeName = this.resolveNonCollidingToolName(registry, baseToolName);
      const mcpTool = new McpToolWrapper(
        client,
        safeName,
        tool.name,
        tool.description || `External MCP tool: ${tool.name}`,
        parameters,
        {
          pluginId: `mcp:${this.name}`,
          source: 'mcp',
          [TOOL_DECLARATIVE_METADATA_KEY]: buildMcpToolDeclarativeMetadata(this.name, tool.name),
        },
        this.argumentEnricher,
        this.name,
      );

      registry.register(
        mcpTool,
        createMcpAgentToolSecurityDefinition(
          safeName,
          tool.description || `External MCP tool: ${tool.name}`,
          inferCapabilityRiskClass(tool.name, tool.description || ''),
        ),
      );
    }
  }

  private resolveNonCollidingToolName(registry: ToolRegistry, baseToolName: string): string {
    if (!registry.getTool(baseToolName)) {
      return baseToolName;
    }

    const serverPrefix = normalizeMcpToolName(this.name) || 'mcp';
    let candidate = `${serverPrefix}_${baseToolName}`;
    let suffix = 2;
    while (registry.getTool(candidate)) {
      candidate = `${serverPrefix}_${baseToolName}_${suffix}`;
      suffix += 1;
    }
    logger.warn(`[MCP] Tool "${baseToolName}" already existed; registering as "${candidate}".`);
    return candidate;
  }

  /**
   * Calls a remote tool without the runtime enrichment.
   *
   * The enrichment is what a model call needs: the scope the runtime
   * resolved for it. The doctor is not a model call — it asks about the whole
   * plane, and the enrichment would narrow the question to the scope of the
   * current session. The trusted path answers the question as asked.
   */
  public async callTool(
    remoteName: string,
    args: Record<string, unknown> = {},
  ): Promise<string> {
    const client = this.client;
    if (!client) {
      throw new Error(`MCP server ${this.name} is not connected`);
    }

    const response = await client.callTool({ name: remoteName, arguments: args });
    const text = extractTextBlocks(response.content)
      .map((block) => block.text)
      .join('\n');
    if (response.isError) {
      throw new Error(`[MCP Tool Error] ${text}`);
    }
    return text;
  }

  /**
   * Gracefully disconnects the transport (closes the stdio child or the
   * remote connection).
   */
  public async disconnect(): Promise<void> {
    logger.info(`[MCP] Disconnecting server ${this.name}...`);
    try {
      await this.transport?.close();
    } catch (error: unknown) {
      logger.error(`[MCP] Error disconnecting transport: ${asErrorLike(error).message}`);
    }
    this.transport = null;
  }
}

export function normalizeMcpToolName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
}

/** The text blocks of an MCP answer, in the order the server sent them. */
function extractTextBlocks(content: unknown): { text: string }[] {
  if (!Array.isArray(content)) {
    return [];
  }
  return content.filter((entry): entry is { text: string } => {
    if (!entry || typeof entry !== 'object') {
      return false;
    }
    const candidate = entry as { type?: unknown; text?: unknown };
    return candidate.type === 'text' && typeof candidate.text === 'string';
  });
}

/** Slug suitable for declarative categories/tags (lowercase alnum + hyphens). */
function toDeclarativeSlug(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

/** Semantic lowercase tokens of a remote tool name, deduped and capped. */
function toDeclarativeToolNameTags(toolName: string): string[] {
  const tokens = String(toolName || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 0)
    .map((token) => token.slice(0, 32));
  return Array.from(new Set(tokens)).slice(0, 4);
}

/**
 * Declarative metadata (F3) for a remote MCP tool registered under a
 * namespaced server id: the capability is external (workspace-write floor),
 * never always-exposed, and tagged with the server plus tool-name tokens.
 */
export function buildMcpToolDeclarativeMetadata(
  serverId: string,
  toolName: string,
): ToolDeclarativeMetadata {
  const serverTag = toDeclarativeSlug(serverId) || 'server';
  const toolTags = toDeclarativeToolNameTags(toolName);
  return {
    category: `mcp-${serverTag}`,
    requiredTrustLevel: 'workspace_write',
    tags: Array.from(new Set(['mcp', serverTag, ...toolTags])),
    exposure: 'on-demand',
  };
}
