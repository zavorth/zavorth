
/**
 * McpPluginToolsServer — MCP server that exposes Zavorth tools
 * to compatible MCP clients (Claude Code, Cursor, etc.).
 *
 * Creates an MCP server via stdio that routes tool calls
 * to Zavorth's internal ToolRegistry.
 *
 * Usage:
 *   const server = new McpPluginToolsServer(toolRegistry);
 *   await server.start(); // listens on stdin/stdout
 */

import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import type { ToolExecutor } from '../../../domain/execution/infrastructure/executors/ToolExecutor.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { MCP_PROMPT_TEMPLATES, findMcpPrompt } from './prompts.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpToolCallResult {
  content: Array<{ type: string; text: string }>;
  isError?: boolean;
}

export interface McpResource {
  uri: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface McpResourceContent {
  uri: string;
  mimeType?: string;
  text: string;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments?: Array<{ name: string; description: string; required?: boolean }>;
}

export interface McpRequest {
  jsonrpc: '2.0';
  id?: string | number;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpResponse {
  jsonrpc: '2.0';
  id?: string | number;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

type McpPluginToolsServerOptions = {
  toolExecutor?: Pick<ToolExecutor, 'executeTool'> | null;
};

export class McpPluginToolsServer {
  private readonly registry: ToolRegistry;
  private readonly toolExecutor: Pick<ToolExecutor, 'executeTool'> | null;
  private running = false;

  constructor(registry: ToolRegistry, options: McpPluginToolsServerOptions = {}) {
    this.registry = registry;
    this.toolExecutor = options.toolExecutor ?? null;
  }

  /**
   * Converts a registry tool to the MCP format.
   */
  private toolToMcp(toolName: string): McpToolDefinition | null {
    const tool = this.registry.getTool(toolName);
    if (!tool) return null;

    return {
      name: tool.name,
      description: tool.description,
      inputSchema: {
        type: 'object',
        ...(tool.parameters as Record<string, unknown>),
      },
    };
  }

  /**
   * Lists all available tools in MCP format.
   */
  listTools(): McpToolDefinition[] {
    return this.registry
      .getAllTools()
      .map((t) => this.toolToMcp(t.name))
      .filter((t): t is McpToolDefinition => t !== null);
  }

  /**
   * Executes a tool via the central ToolExecutor.
   */
  async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<McpToolCallResult> {
    const tool = this.registry.getTool(name);
    if (!tool) {
      return {
        content: [{ type: 'text', text: `Tool "${name}" not found` }],
        isError: true,
      };
    }

    if (!this.toolExecutor) {
      return {
        content: [
          {
            type: 'text',
            text: `Tool ${name} requires the central ToolExecutor, but no executor is configured for this MCP server.`,
          },
        ],
        isError: true,
      };
    }

    try {
      const result = await this.toolExecutor.executeTool(name, args);
      return {
        content: [{ type: 'text', text: String(result) }],
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      const message = error instanceof Error ? err.message : String(error);
      return {
        content: [{ type: 'text', text: `Error executing ${name}: ${message}` }],
        isError: true,
      };
    }
  }

  /**
   * Processes an MCP request.
   */
  async handleRequest(request: McpRequest): Promise<McpResponse> {
    const { id, method, params } = request;

    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: {
              tools: {},
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: {
              name: 'zavorth-tools',
              version: '2.0.0',
            },
          },
        };

      case 'notifications/initialized':
        return { jsonrpc: '2.0' };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: { tools: this.listTools() },
        };

      case 'tools/call': {
        const { name, arguments: args } = (params ?? {}) as {
          name: string;
          arguments?: Record<string, unknown>;
        };
        const result = await this.callTool(name, args ?? {});
        return { jsonrpc: '2.0', id, result };
      }

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'resources/list':
        return {
          jsonrpc: '2.0',
          id,
          result: { resources: this.listResources() },
        };

      case 'resources/read': {
        const { uri } = (params ?? {}) as { uri?: string };
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [this.readResource(uri || '')] },
        };
      }

      case 'prompts/list':
        return {
          jsonrpc: '2.0',
          id,
          result: { prompts: this.listPrompts() },
        };

      case 'prompts/get': {
        const { name, arguments: promptArgs } = (params ?? {}) as {
          name?: string;
          arguments?: Record<string, string>;
        };
        const result = this.getPrompt(name || '', promptArgs || {});
        return { jsonrpc: '2.0', id, result };
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unsupported method: ${method}` },
        };
    }
  }

  /**
   * Lists read-only resources exposed by Zavorth via MCP.
   * Only probes include governed runtime artifacts (capability catalog + receipt buffer).
   */
  listResources(): McpResource[] {
    return [
      {
        uri: 'zavorth://capabilities/catalog',
        name: 'Capability catalog',
        description: 'Current governed capability catalog exposed by the unified Capability Runtime.',
        mimeType: 'application/json',
      },
      {
        uri: 'zavorth://tools/definitions',
        name: 'Tool definitions',
        description: 'Registry hub with full tool definitions and security metadata.',
        mimeType: 'application/json',
      },
    ];
  }

  /**
   * Reads the redacted content of a single resource URI.
   */
  readResource(uri: string): McpResourceContent {
    if (uri === 'zavorth://capabilities/catalog') {
      const tools = this.listTools().map((tool) => ({
        name: tool.name,
        description: tool.description,
      }));
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({ generatedAt: new Date().toISOString(), tools }, null, 2),
      };
    }

    if (uri === 'zavorth://tools/definitions') {
      return {
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({ generatedAt: new Date().toISOString(), tools: this.listTools() }, null, 2),
      };
    }

    return {
      uri,
      mimeType: 'text/plain',
      text: `Unknown resource uri: ${uri}`,
    };
  }

  /**
   * Lists declarative prompt templates available over MCP.
   */
  listPrompts(): McpPromptDefinition[] {
    return MCP_PROMPT_TEMPLATES.map((template) => ({
      name: template.name,
      description: template.description,
      arguments: template.arguments,
    }));
  }

  /**
   * Renders the prompt template by name with the provided arguments.
   */
  getPrompt(name: string, args: Record<string, string>) {
    const template = findMcpPrompt(name);
    if (!template) {
      throw new Error(`Unknown prompt template: ${name}`);
    }
    return {
      description: template.description,
      messages: template.render(args),
    };
  }

  /**
   * starts o server MCP via stdin/stdout.
   */
  async start(): Promise<void> {
    this.running = true;

    process.stdin.setEncoding('utf-8');
    let buffer = '';

    process.stdin.on('data', async (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;

        try {
          const request = JSON.parse(trimmed) as McpRequest;
          const response = await this.handleRequest(request);
          if (response.id !== undefined) {
            process.stdout.write(JSON.stringify(response) + '\n');
          }
        } catch (error: unknown) {process.stdout.write(
            JSON.stringify({
              jsonrpc: '2.0',
              error: { code: -32700, message: 'Parse error' },
            }) + '\n',
          );
        }
      }
    });

    process.stdin.on('end', () => {
      this.running = false;
    });
  }

  get isRunning(): boolean {
    return this.running;
  }
}
