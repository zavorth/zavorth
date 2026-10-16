import { logger } from '../../../logger.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ToolDefinition } from '../../../providers/ILlmProvider.js';
import { buildChildProcessEnv } from '../../../security/ChildProcessEnv.js';
import { createMcpAgentToolSecurityDefinition } from '../../../security/AgentToolSecurityCatalog.js';
import { McpToolWrapper } from '../tools/McpToolWrapper.js';
import { ToolRegistry } from '../tools/ToolRegistry.js';
import { inferCapabilityRiskClass } from '../../../runtime/capability/McpCapabilityBridge.js';
import { asErrorLike } from '../../../utils/errorLike';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from '../tools/ToolDeclarativeMetadata.js';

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

export function buildMcpChildEnv(
  explicitEnv: Record<string, string> = {},
  allowedEnv: string[] = [],
  hostEnv: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  return buildChildProcessEnv({ explicitEnv, allowedEnv, hostEnv });
}

/**
 * McpClientManager - Responsible for managing child processes (local MCP servers),
 * invoking their tools and registering them in the Zavorth ToolRegistry dynamically.
 */
export class McpClientManager {
  private client: Client;
  private transport: StdioClientTransport;

  constructor(
    public readonly name: string,
    command: string,
    args: string[],
    env?: Record<string, string>,
    allowedEnv: string[] = [],
  ) {
    const childEnv = buildMcpChildEnv(env || {}, allowedEnv);

    this.transport = new StdioClientTransport({
      command,
      args,
      env: childEnv,
    });

    this.client = new Client({ name: 'zavorth-host', version: '1.0.0' }, { capabilities: {} });
  }

  /**
   * Connects to the STDIO server, discovers tools and registers them in the registry.
   */
  public async connect(registry: ToolRegistry): Promise<void> {
    logger.info(`[MCP] Attempting STDIO connection to server: ${this.name}...`);
    await this.client.connect(this.transport);
    logger.info(`[MCP] Server [${this.name}] connected successfully!`);

    await this.discoverAndRegisterTools(registry);
  }

  /**
   * Requests the list of tools this server has and converts them to LLM JSON Schema.
   */
  private async discoverAndRegisterTools(registry: ToolRegistry): Promise<void> {
    const response = await this.client.listTools();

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
        this.client,
        safeName,
        tool.name,
        tool.description || `External MCP tool: ${tool.name}`,
        parameters,
        {
          pluginId: `mcp:${this.name}`,
          source: 'mcp',
          [TOOL_DECLARATIVE_METADATA_KEY]: buildMcpToolDeclarativeMetadata(this.name, tool.name),
        },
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
   * Gracefully disconnects the process and stdio stream.
   */
  public async disconnect(): Promise<void> {
    logger.info(`[MCP] Disconnecting server ${this.name}...`);
    try {
      await this.transport.close();
    } catch (error: unknown) { const err = asErrorLike(error); logger.error(`[MCP] Error disconnecting transport: ${err.message}`);
    }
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
