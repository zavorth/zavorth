import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import type { UnifiedToolSearchEngine } from '../../../../../runtime/agent/tools/UnifiedToolSearchEngine.js';

export interface ToolCallProxyArgs {
  readonly toolName: string;
  readonly arguments?: Record<string, unknown>;
  readonly [key: string]: unknown;
}

export interface ToolCallProxyResultData {
  readonly toolName: string;
  readonly result: unknown;
}

export type DeferredToolInvoker = (
  toolName: string,
  args: Record<string, unknown>,
  context: CommandExecutionContext,
) => Promise<unknown>;

function validateRequiredParams(
  schema: Record<string, unknown> | undefined,
  args: Record<string, unknown>,
): string[] {
  if (!schema || !Array.isArray(schema.required)) return [];
  const missing: string[] = [];
  for (const field of schema.required) {
    if (typeof field === 'string' && (args[field] === undefined || args[field] === null)) {
      missing.push(field);
    }
  }
  return missing;
}

/**
 * Progressive Tool Disclosure meta-executor (`tool_call`).
 * Validates required JSON schema properties locally before dispatching an on-demand tool.
 */
export function createToolCallProxyCommandDescriptor(
  engine: UnifiedToolSearchEngine,
  invoker: DeferredToolInvoker,
): UniversalCommandDescriptor<ToolCallProxyArgs, ToolCallProxyResultData> {
  return {
    id: 'tool.call',
    name: 'Deferred Tool Invoker',
    description:
      'Executes a discovered on-demand tool by name after local schema validation without loading all MCP schemas upfront.',
    toolName: 'tool_call',
    slashAliases: ['/tool_call', 'tool_call'],
    group: 'general',
    riskLevel: 'safe_mutation',
    requiresApproval: false,
    policyTags: ['discovery', 'meta-tool', 'progressive-disclosure'],
    parameters: {
      type: 'object',
      required: ['toolName'],
      properties: {
        toolName: {
          type: 'string',
          description: 'Exact name of the tool returned by tool_search / tool_describe.',
        },
        arguments: {
          type: 'object',
          description: 'Arguments object matching the tool parameter schema.',
        },
      },
    },
    execute: async (
      args: ToolCallProxyArgs,
      context: CommandExecutionContext,
    ): Promise<CommandExecutionResult<ToolCallProxyResultData>> => {
      const targetName = typeof args.toolName === 'string' ? args.toolName.trim() : '';
      if (!targetName) {
        return { success: false, message: 'toolName is required.', error: 'toolName is required.' };
      }

      const payload =
        args.arguments && typeof args.arguments === 'object' && !Array.isArray(args.arguments)
          ? args.arguments
          : {};

      const hits = engine.search(targetName, { limit: 5, includeParameters: true });
      const exact = hits.find(
        (h) =>
          h.name.toLowerCase() === targetName.toLowerCase() ||
          h.id.toLowerCase() === targetName.toLowerCase(),
      );
      if (!exact) {
        const msg = `Unknown tool "${targetName}". Call tool_search first to discover valid tool names.`;
        return { success: false, message: msg, error: msg };
      }

      const missingRequired = validateRequiredParams(
        exact.parameters as unknown as Record<string, unknown> | undefined,
        payload,
      );
      if (missingRequired.length > 0) {
        const msg = `Missing required parameter(s) for "${exact.name}": ${missingRequired.join(', ')}`;
        return { success: false, message: msg, error: msg };
      }

      const result = await invoker(exact.name, payload, context);
      return {
        success: true,
        data: { toolName: exact.name, result },
        message: `Executed deferred tool "${exact.name}".`,
      };
    },
  };
}
