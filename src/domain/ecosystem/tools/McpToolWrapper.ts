import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from './BaseTool.js';
import { WorkspaceWriteApprovalPayloadCache } from '../../security/application/WorkspaceWriteApprovalPayloadCache.js';
import {
  decideSecurityPolicy,
  formatSecurityPolicyReceipt,
} from '../../../domain/security/SecurityPolicyBroker.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

type McpTextContent = {
  type: 'text';
  text: string;
};

/**
 * Dynamic wrapper that transforms any tool imported via MCP
 * into a native tool that Zavorth (and the ToolRegistry) understand and pass to LLMs.
 */
export class McpToolWrapper extends BaseTool {
  constructor(
    private readonly mcpClient: Client,
    public readonly name: string,
    private readonly remoteName: string,
    public readonly description: string,
    public readonly parameters: ToolDefinition['parameters'],
    public readonly metadata?: ToolDefinition['metadata'],
  ) {
    super();
  }

  async execute(args: Record<string, unknown>): Promise<string> {
    logger.debug('[MCP] Executing remote tool', { toolName: this.name });
    const opId = args.operationId as string;
    try {
      const policyDecision = decideSecurityPolicy({
        surface: 'mcp',
        operation: this.name,
        target: this.remoteName,
        mcpDecision: {
          allowed: true,
          reason: `Remote MCP tool call: ${this.name}`,
        },
        rule: 'MCP_REMOTE_TOOL_CALL',
        reasons: [`Remote MCP tool call: ${this.name}`],
      });
      if (!policyDecision.allowed) {
        return `Error executing tool: blocked by security policy. ${formatSecurityPolicyReceipt(policyDecision.receipt)}`;
      }

      const response = await this.mcpClient.callTool({
        name: this.remoteName,
        arguments: args,
      });

      const textBlocks = this.extractTextBlocks(response.content);
      if (response.isError) {
        const errorMsg = textBlocks.map((block) => block.text).join('\n');

        try {
          const parsed = JSON.parse(errorMsg);
          if (parsed && parsed.error === 'WRITE_APPROVAL_REQUIRED' && parsed.operationId) {
            const cache = WorkspaceWriteApprovalPayloadCache.getInstance();
            cache.cachePayload(parsed.operationId, {
              file: (args.file as string) || (args.directory as string),
              content: args.content as string,
            });
          }
        } catch (error: unknown) {// not a WRITE_APPROVAL_REQUIRED json error
      logger.warn('[Mcp  Wrapper] parsing failed', error);
    }

        throw new Error(`[MCP Tool Error] ${errorMsg}`);
      }

      return textBlocks.map((block) => block.text).join('\n');
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.error('[MCP] Failed to execute tool', { toolName: this.name, error: err.message });
      return `Error executing tool: ${err.message}`;
    } finally {
      if (opId) {
        WorkspaceWriteApprovalPayloadCache.getInstance().clearPayload(opId);
      }
    }
  }

  private extractTextBlocks(content: unknown): McpTextContent[] {
    if (!Array.isArray(content)) {
      return [];
    }

    return content.filter((entry): entry is McpTextContent => this.isTextContent(entry));
  }

  private isTextContent(value: unknown): value is McpTextContent {
    if (!value || typeof value !== 'object') {
      return false;
    }

    const candidate = value as Record<string, unknown>;
    return candidate.type === 'text' && typeof candidate.text === 'string';
  }
}
