import type {
  UniversalCommandDescriptor,
  CommandExecutionResult,
  CommandExecutionContext,
} from '../../../../../contracts/commands/UniversalCommandContract.js';
import type { RuntimeAgentToolGroup } from '../../../../../shared/runtime/agent/tools/ToolGroupCatalog.js';
import type {
  UnifiedToolSearchEngine,
  UnifiedToolSearchResult,
} from '../../../../../runtime/agent/tools/UnifiedToolSearchEngine.js';

export interface ToolSearchCommandArgs {
  readonly query?: string;
  readonly limit?: number;
  readonly group?: RuntimeAgentToolGroup;
  readonly [key: string]: unknown;
}

export interface ToolSearchCommandResultData {
  readonly query: string;
  readonly count: number;
  readonly tools: readonly {
    readonly toolId: string;
    readonly name: string;
    readonly description: string;
    readonly group: string;
    readonly risk: string;
    readonly requiresApproval: boolean;
    readonly score: number;
    readonly reason: string;
    readonly parameters?: Record<string, unknown>;
  }[];
}

export function createToolSearchCommandDescriptor(
  providedEngine?: UnifiedToolSearchEngine,
): UniversalCommandDescriptor<ToolSearchCommandArgs, ToolSearchCommandResultData> {
  let lazyEngine: UnifiedToolSearchEngine | null = providedEngine || null;

  const resolveEngine = (): UnifiedToolSearchEngine => {
    if (!lazyEngine) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require('../../../../../runtime/agent/tools/UnifiedToolSearchEngine.js') as {
        UnifiedToolSearchEngine: new () => UnifiedToolSearchEngine;
      };
      lazyEngine = new mod.UnifiedToolSearchEngine();
    }
    return lazyEngine;
  };

  return {
    id: 'tool.search',
    name: 'Tool Search & Capability Discovery',
    description:
      'Dynamically discovers tools, studio capabilities, and integrations using natural language search queries in English, Portuguese, or any language.',
    toolName: 'tool_search',
    slashAliases: ['/tool_search', '/search_tools', 'tool_search', 'search_tools'],
    group: 'general',
    riskLevel: 'read_only',
    requiresApproval: false,
    policyTags: ['discovery', 'meta-tool', 'read-only', 'ring-zero'],
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Natural language query describing the desired task, capability, or tool (e.g. "crie uma landing page", "analise o container", "read workspace file").',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of tools to return (default: 5, max: 15).',
        },
        group: {
          type: 'string',
          description: 'Optional group to restrict search: workspace, memory, network, local_control, selfmod, general.',
          enum: ['workspace', 'memory', 'network', 'local_control', 'selfmod', 'general'],
        },
      },
      required: ['query'],
    },
    async execute(
      args: ToolSearchCommandArgs,
      _context?: CommandExecutionContext,
    ): Promise<CommandExecutionResult<ToolSearchCommandResultData>> {
      const query = String(args.query || '').trim();
      if (!query) {
        return {
          success: false,
          message: 'Missing search query. Please provide a query describing the tool or capability needed.',
          error: 'MISSING_QUERY',
          formattedOutput: 'Error: Tool search requires a non-empty `query` parameter.',
        };
      }

      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(15, args.limit)) : 5;
      const group = args.group;

      const engine = resolveEngine();
      const results = engine.search(query, {
        limit,
        group,
        minScore: 10,
        includeParameters: true,
      });

      if (results.length === 0) {
        return {
          success: true,
          message: `No matching tools found for "${query}".`,
          data: {
            query,
            count: 0,
            tools: [],
          },
          formattedOutput: `No tools matched query: "${query}". Try alternative phrasing or broader terms.`,
        };
      }

      const formattedTools = results.map((res: UnifiedToolSearchResult) => ({
        toolId: res.id,
        name: res.name,
        description: res.description,
        group: res.group,
        risk: res.risk,
        requiresApproval: res.requiresApproval,
        score: res.score,
        reason: res.reason,
        parameters: res.parameters as unknown as Record<string, unknown> | undefined,
      }));

      const summaryLines = [
        `Found ${results.length} tool(s) matching "${query}":`,
        '',
        ...results.map((res, index) => {
          const reqStr = res.requiresApproval ? ' [Approval Required]' : '';
          const paramStr = res.parameters?.properties
            ? `\n   Parameters: ${Object.keys(res.parameters.properties).join(', ')}`
            : '';
          return `${index + 1}. **${res.id}** (${res.name}) ÔÇö Score: ${res.score}% | Risk: ${res.risk}${reqStr}\n   ${res.description}${paramStr}`;
        }),
      ];

      return {
        success: true,
        message: `Discovered ${results.length} tool(s) for query "${query}".`,
        data: {
          query,
          count: results.length,
          tools: formattedTools,
        },
        formattedOutput: summaryLines.join('\n'),
      };
    },
  };
}

export const defaultToolSearchCommandDescriptor = createToolSearchCommandDescriptor();
