import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import type { UnifiedToolSearchEngine } from '../../../../../runtime/agent/tools/UnifiedToolSearchEngine.js';

export interface ToolDescribeCommandArgs {
  readonly toolName?: string;
  readonly toolNames?: readonly string[];
  readonly [key: string]: unknown;
}

export interface ToolDescribeEntry {
  readonly toolId: string;
  readonly name: string;
  readonly description: string;
  readonly group: string;
  readonly risk: string;
  readonly requiresApproval: boolean;
  readonly parameters?: Record<string, unknown>;
}

export interface ToolDescribeCommandResultData {
  readonly found: readonly ToolDescribeEntry[];
  readonly missing: readonly string[];
}

/**
 * Progressive Tool Disclosure descriptor (`tool_describe`).
 * Lazily fetches full JSON parameter schemas only for the specific on-demand tools requested.
 */
export function createToolDescribeCommandDescriptor(
  providedEngine: UnifiedToolSearchEngine,
): UniversalCommandDescriptor<ToolDescribeCommandArgs, ToolDescribeCommandResultData> {
  return {
    id: 'tool.describe',
    name: 'Tool Schema Inspector',
    description:
      'Returns the full parameter JSON schema and metadata for one or more discovered on-demand tools.',
    toolName: 'tool_describe',
    slashAliases: ['/tool_describe', 'tool_describe'],
    group: 'general',
    riskLevel: 'read_only',
    requiresApproval: false,
    policyTags: ['discovery', 'meta-tool', 'read-only', 'progressive-disclosure'],
    parameters: {
      type: 'object',
      properties: {
        toolName: {
          type: 'string',
          description: 'Single tool name or ID to inspect.',
        },
        toolNames: {
          type: 'array',
          description: 'Multiple tool names or IDs to inspect in one call (max 10).',
        },
      },
    },
    execute: async (
      args: ToolDescribeCommandArgs,
      _context: CommandExecutionContext,
    ): Promise<CommandExecutionResult<ToolDescribeCommandResultData>> => {
      const requested = new Set<string>();
      if (typeof args.toolName === 'string' && args.toolName.trim()) {
        requested.add(args.toolName.trim());
      }
      if (Array.isArray(args.toolNames)) {
        for (const name of args.toolNames.slice(0, 10)) {
          if (typeof name === 'string' && name.trim()) {
            requested.add(name.trim());
          }
        }
      }

      if (requested.size === 0) {
        const msg = 'Provide at least one toolName or toolNames entry to describe.';
        return { success: false, message: msg, error: msg };
      }

      const found: ToolDescribeEntry[] = [];
      const missing: string[] = [];

      for (const name of requested) {
        const hits = providedEngine.search(name, { limit: 5, includeParameters: true });
        const exact = hits.find(
          (h) =>
            h.name.toLowerCase() === name.toLowerCase() ||
            h.id.toLowerCase() === name.toLowerCase(),
        );
        if (!exact) {
          missing.push(name);
          continue;
        }
        found.push({
          toolId: exact.id,
          name: exact.name,
          description: exact.description,
          group: exact.group,
          risk: exact.risk,
          requiresApproval: exact.requiresApproval,
          parameters: exact.parameters as unknown as Record<string, unknown> | undefined,
        });
      }

      return {
        success: true,
        data: { found, missing },
        message: `Described ${found.length} tool(s)${missing.length ? `, missing ${missing.length}` : ''}.`,
      };
    },
  };
}
