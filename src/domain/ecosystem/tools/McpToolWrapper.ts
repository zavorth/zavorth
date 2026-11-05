import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { BaseTool } from './BaseTool.js';
import { WorkspaceWriteApprovalPayloadCache } from '../../security/application/WorkspaceWriteApprovalPayloadCache.js';
import {
  decideSecurityPolicy,
  formatSecurityPolicyReceipt,
} from '../../../domain/security/SecurityPolicyBroker.js';
import type { McpToolArgumentEnricher } from '../mcp/McpToolArgumentEnricher.js';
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
    /**
     * Adds the facts the remote tool needs but the caller cannot know, such as
     * the scope a vault call may touch. The runtime decides them.
     */
    private readonly argumentEnricher?: McpToolArgumentEnricher,
    /** The MCP server the tool belongs to, used by the enrichment. */
    private readonly serverId: string = '',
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

      const enrichedArgs = await this.enrichArguments(args);

      const response = await this.mcpClient.callTool({
        name: this.remoteName,
        arguments: enrichedArgs,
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

  /**
   * The arguments the remote tool receives. The enrichment is a system fact
   * (a scope, an actor), so a failure must not silently drop it: when the
   * runtime cannot resolve it, the call goes without it and the remote tool
   * refuses the unscoped request.
   */
  private async enrichArguments(args: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.argumentEnricher) {
      return args;
    }
    try {
      return await this.argumentEnricher({
        serverId: this.serverId,
        toolName: this.remoteName,
        args,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[MCP] Tool argument enrichment failed; the call proceeds without it', {
        toolName: this.name,
        error: err.message,
      });
      return args;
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
