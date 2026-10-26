import { logger } from '../../../logger.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { AutomaticBrowserTool } from './tools/AutomaticBrowserTool.js';
import type { ToolRegistry } from '../domain/ecosystem/tools/ToolRegistry.js';
import { McpToolPolicy } from './McpToolPolicy.js';
import type { ToolExecutor } from '../../../domain/execution/infrastructure/executors/ToolExecutor.js';
import {
  decideSecurityPolicy,
  formatSecurityPolicyReceipt,
} from '../../../domain/security/SecurityPolicyBroker.js';
import { asErrorLike } from '../../../utils/errorLike';

type ZavorthMcpServerOptions = {
  toolPolicy?: McpToolPolicy;
  toolExecutor?: Pick<ToolExecutor, 'executeTool'> | null;
};

export class ZavorthMcpServer {
  private server: Server;
  private browserTool: AutomaticBrowserTool;
  private toolPolicy: McpToolPolicy;
  private toolExecutor: Pick<ToolExecutor, 'executeTool'> | null;

  constructor(private readonly toolRegistry?: ToolRegistry, options: ZavorthMcpServerOptions = {}) {
    this.server = new Server(
      {
        name: 'zavorth-mcp-embedded-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );
    this.browserTool = new AutomaticBrowserTool();
    this.toolPolicy = options.toolPolicy || McpToolPolicy.fromEnv();
    this.toolExecutor = options.toolExecutor || null;
  }

  public async start() {
    this.registerTools();

    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    logger.error('Zavorth MCP Server running on stdio');
  }

  private registerTools() {
    this.server.setRequestHandler(
      ListToolsRequestSchema,
      async () => {
        const browserDef = this.browserTool.getToolDefinitions();
        const registryDefs = (this.toolRegistry?.getToolDefinitions() || []).map(def => ({
          name: def.name,
          description: def.description,
          inputSchema: def.parameters,
        }));

        return {
          tools: this.toolPolicy.filterDefinitions([...browserDef, ...registryDefs]),
        };
      }
    );

    this.server.setRequestHandler(
      CallToolRequestSchema,
      async (request: Record<string, unknown>) => {
        const params = request.params as Record<string, unknown> | undefined;
        const name = params?.name as string | undefined;
        const args = params?.arguments as Record<string, unknown> | undefined;
        if (!name) {
          return {
            content: [{ type: 'text', text: 'Tool name is required.' }],
            isError: true,
          };
        }
        const decision = this.toolPolicy.decide(name);
        if (!decision.allowed) {
          logger.error(`[MCP policy] ${decision.reason}`);
          return {
            content: [
              {
                type: 'text',
                text: decision.reason,
              },
            ],
            isError: true,
          };
        }

        const browserToolNames = this.browserTool.getToolDefinitions().map(def => def.name);
        if (browserToolNames.includes(name)) {
          const brokerDecision = decideSecurityPolicy({
            surface: 'mcp',
            operation: name,
            target: name,
            profile: decision.profile,
            mcpDecision: {
              allowed: decision.allowed,
              profile: decision.profile,
              reason: decision.reason,
            },
            rule: decision.allowed ? 'MCP_BROWSER_TOOL_ALLOWED'
              : 'MCP_BROWSER_TOOL_BLOCKED',
            reasons: [decision.reason],
          });
          if (
            !brokerDecision.allowed
            || brokerDecision.action === 'require_user_confirmation'
            || brokerDecision.action === 'deny'
          ) {
            logger.error(`[MCP browser policy] ${formatSecurityPolicyReceipt(brokerDecision.receipt)}`);
            return {
              content: [
                {
                  type: 'text',
                  text: formatSecurityPolicyReceipt(brokerDecision.receipt),
                },
              ],
              isError: true,
            };
          }
          return this.browserTool.handleToolCall(name, args || {});
        }

        const externalTool = this.toolRegistry?.getTool(name);
        if (externalTool) {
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
            const result = await this.toolExecutor.executeTool(name, args || {});
            return {
              content: [
                {
                  type: 'text',
                  text: result,
                },
              ],
              isError: false,
            };
          } catch (error: unknown) {
            const err = asErrorLike(error);
            return {
              content: [
                {
                  type: 'text',
                  text: err instanceof Error ? err.message : String(err),
                },
              ],
              isError: true,
            };
          }
        }

        return {
          content: [
            {
              type: 'text',
              text: `Tool ${name} not supported by ZavorthMcpServer.`,
            },
          ],
          isError: true,
        };
      }
    );
  }

  public shutdown() {
    this.browserTool.shutdown();
    this.server.close();
  }
}
