import type { ToolCall, ToolDefinition } from '../../../../../providers/ILlmProvider.js';
import type { UniversalAgentRequest, UniversalAgentRun } from '../../../../../runtime/agent/UniversalAgentRuntimeTypes.js';
import {
  normalizeText,
  normalizeToolArguments,
  normalizeToolKey,
  numberFromUnknown,
  similarityScore,
  summarizeToolDefinition,
} from './AgentRunNativeToolLoopUtils.js';
import { resolveToolAliases } from './AgentRunNativeToolLoopHelpers.js';

export const COMPACT_TOOL_CATALOG_NAME = 'zavorth_tool_catalog';
export const TOOL_PLANNER_NAME = 'zavorth_tool_plan';
export const MAX_CATALOG_MATERIALIZED_TOOLS = 4;

export type ToolCallRepair = {
  toolCall: ToolCall;
  repaired: boolean;
  reason?: string;
};

export type ToolCatalogState = {
  allTools: ToolDefinition[];
  exposedToolNames: Set<string>;
};

export class AgentRunToolCallRepair {
  private readonly toolCatalogByRun: Map<string, ToolCatalogState>;

  constructor(toolCatalogByRun?: Map<string, ToolCatalogState>) {
    this.toolCatalogByRun = toolCatalogByRun || new Map();
  }

  public repairToolCall(toolCall: ToolCall, knownToolNames: Set<string>): ToolCallRepair {
    const args = normalizeToolArguments(toolCall.arguments);
    const argsRepaired = args !== toolCall.arguments;
    if (knownToolNames.has(toolCall.name)) {
      return {
        toolCall: { ...toolCall, arguments: args },
        repaired: argsRepaired,
        reason: argsRepaired ? 'arguments-normalized' : undefined,
      };
    }

    const normalized = normalizeToolKey(toolCall.name);
    const exactByNormalized = [...knownToolNames].find((name) => normalizeToolKey(name) === normalized);
    if (exactByNormalized) {
      return {
        toolCall: { ...toolCall, name: exactByNormalized, arguments: args },
        repaired: true,
        reason: `repaired tool name ${toolCall.name} -> ${exactByNormalized}`,
      };
    }

    const aliasMatch = [...knownToolNames].find((name) =>
      resolveToolAliases(name).some((alias) => normalizeToolKey(alias) === normalized),
    );
    if (aliasMatch) {
      return {
        toolCall: { ...toolCall, name: aliasMatch, arguments: args },
        repaired: true,
        reason: `matched alias ${toolCall.name} -> ${aliasMatch}`,
      };
    }

    const candidates = this.findToolCandidates(toolCall.name, knownToolNames);
    if (candidates.length === 1) {
      return {
        toolCall: { ...toolCall, name: candidates[0]!, arguments: args },
        repaired: true,
        reason: `single fuzzy candidate ${toolCall.name} -> ${candidates[0]}`,
      };
    }

    return {
      toolCall: { ...toolCall, arguments: args },
      repaired: argsRepaired,
      reason: candidates.length > 0 ? `Closest exposed tools: ${candidates.slice(0, 3).join(', ')}.` : undefined,
    };
  }

  public findToolCandidates(toolName: string, knownToolNames: Set<string>): string[] {
    const normalized = normalizeToolKey(toolName);
    return [...knownToolNames]
      .map((candidate) => ({
        candidate,
        score: similarityScore(normalized, normalizeToolKey(candidate)),
      }))
      .filter((entry) => entry.score >= 0.55)
      .sort((left, right) => right.score - left.score)
      .map((entry) => entry.candidate);
  }

  public handleToolCatalogCall(input: {
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    toolCall: ToolCall;
    tools: ToolDefinition[];
    knownToolNames: Set<string>;
  }): { output: Record<string, unknown>; materializedTools: number } {
    const args = normalizeToolArguments(input.toolCall.arguments);
    const operation = normalizeText(args.operation || 'search').toLowerCase();
    const query = normalizeText(args.query || args.domain || input.request?.text || input.run.input);
    const limit = Math.min(
      MAX_CATALOG_MATERIALIZED_TOOLS,
      Math.max(1, numberFromUnknown(args.limit) || MAX_CATALOG_MATERIALIZED_TOOLS),
    );
    const state = this.toolCatalogByRun.get(input.run.id) || {
      allTools: input.tools,
      exposedToolNames: input.knownToolNames,
    };
    const ranked = this.rankCatalogTools(state.allTools, query).filter(
      (tool) => ![COMPACT_TOOL_CATALOG_NAME, TOOL_PLANNER_NAME].includes(tool.name),
    );

    if (operation === 'describe') {
      const toolName = normalizeText(args.toolName || query);
      const tool = ranked.find(
        (entry) => entry.name === toolName || normalizeToolKey(entry.name) === normalizeToolKey(toolName),
      );
      return {
        materializedTools: 0,
        output: {
          status: tool ? 'found' : 'not_found',
          tool: tool ? summarizeToolDefinition(tool) : null,
          query: toolName,
        },
      };
    }

    const matches = ranked.slice(0, limit);
    let materializedTools = 0;
    for (const tool of matches) {
      if (!input.knownToolNames.has(tool.name)) {
        input.tools.push(tool);
        input.knownToolNames.add(tool.name);
        state.exposedToolNames.add(tool.name);
        materializedTools += 1;
      }
    }
    this.toolCatalogByRun.set(input.run.id, state);
    return {
      materializedTools,
      output: {
        status: 'ok',
        query,
        materializedTools: matches.map(summarizeToolDefinition),
        note:
          materializedTools > 0
            ? 'Matching governed tools were materialized for the next native tool round.'
            : 'Matching governed tools were already exposed.',
      },
    };
  }

  public rankCatalogTools(tools: ToolDefinition[], query: string): ToolDefinition[] {
    const normalizedQuery = normalizeText(query).toLowerCase();
    const tokens = normalizedQuery.split(/\s+/).filter((entry) => entry.length > 2);
    return [...tools].sort((left, right) => score(right) - score(left));

    function score(tool: ToolDefinition): number {
      const haystack = `${tool.name} ${tool.description || ''} ${tool.category || ''}`.toLowerCase();
      let total = haystack.includes(normalizedQuery) && normalizedQuery ? 30 : 0;
      for (const token of tokens) {
        if (haystack.includes(token)) total += 4;
      }
      if (tool.dangerLevel === 'safe' || tool.requiresPermission === false) total += 2;
      return total;
    }
  }

  public handleToolPlanningCall(input: {
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    toolCall: ToolCall;
    knownToolNames: Set<string>;
  }): Record<string, unknown> {
    const args = normalizeToolArguments(input.toolCall.arguments);
    const objective = normalizeText(args.objective || input.request?.text || input.run.input || input.run.title);
    const mode = normalizeText(args.mode || 'mixed').toLowerCase();
    const state = this.toolCatalogByRun.get(input.run.id);
    const allTools =
      state?.allTools ||
      [...input.knownToolNames].map((name) => ({
        name,
        description: name,
        parameters: { type: 'object' as const, properties: {} },
      }));
    const ranked = this.rankCatalogTools(allTools, objective)
      .filter((tool) => ![COMPACT_TOOL_CATALOG_NAME, TOOL_PLANNER_NAME].includes(tool.name))
      .slice(0, 6)
      .map(summarizeToolDefinition);
    const requestedSubagents = numberFromUnknown(args.subagentCount || args.subagents);
    const subagentRecommended = requestedSubagents > 0 || mode === 'parallel';
    return {
      status: 'planned',
      objective,
      mode,
      recommendedTools: ranked,
      subagents: {
        recommended: subagentRecommended,
        reason: subagentRecommended
          ? 'The objective is broad enough to benefit from governed read-only subagent lanes before mutation.'
          : 'Single-run tool use should be enough unless the model uncovers a broader branch.',
        suggestedRoles: subagentRecommended ? ['planner', 'auditor', 'qa'] : [],
      },
      executionRules: [
        'Use safe observation tools directly when exposed.',
        'Use zavorth_action for Zavorth configuration or runtime mutations.',
        'Defer real side effects to the mutation plane when the effect boundary requires approval.',
      ],
    };
  }
}
