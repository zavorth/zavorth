import type { ToolCall, ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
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
import {
  NaturalCapabilityDiscoveryService,
  resolveActivateCapabilitiesCall,
} from '../NaturalCapabilityDiscoveryService.js';
import {
  meetsTrustLevel,
  type ToolTrustLevel,
} from '../../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import {
  type CapabilitySearchOptions,
  type DeclarativeCapabilityManifest,
  type ICapabilitySearchPort,
} from '../../../../../domain/ecosystem/domain/contracts/ICapabilitySearchPort.js';
import { LocalDeterministicSearchAdapter } from '../../../../../domain/ecosystem/infrastructure/retrieval/LocalDeterministicSearchAdapter.js';

export const COMPACT_TOOL_CATALOG_NAME = 'zavorth_tool_catalog';
export const TOOL_PLANNER_NAME = 'zavorth_tool_plan';
export const ACTIVATE_CAPABILITIES_TOOL_NAME = 'activate_capabilities';
export const MAX_CATALOG_MATERIALIZED_TOOLS = 4;

/** Meta-tools are never materialized as catalog search or activation results. */
function isMetaToolName(toolName: string): boolean {
  return (
    toolName === COMPACT_TOOL_CATALOG_NAME
    || toolName === TOOL_PLANNER_NAME
    || toolName === ACTIVATE_CAPABILITIES_TOOL_NAME
  );
}

/** Builds the declarative retrieval manifest for one catalog tool. */
function toCatalogManifest(tool: ToolDefinition): DeclarativeCapabilityManifest {
  return {
    capabilityId: tool.name,
    name: tool.name,
    description: `${tool.description || ''} ${tool.category || ''}`.trim(),
  };
}

export type ToolCallRepair = {
  toolCall: ToolCall;
  repaired: boolean;
  reason?: string;
};

export type ToolCatalogState = {
  allTools: ToolDefinition[];
  exposedToolNames: Set<string>;
  /**
   * F3 trust gating: minimum `requiredTrustLevel` per catalog-listed tool that
   * was EXCLUDED from exposure because the session trust is below it
   * (fail-closed). The catalog keeps these tools listable with their
   * requirement, but never materializes them into the exposed set.
   */
  trustRequirements?: Record<string, ToolTrustLevel>;
  /** Session trust level the exposure decision was made under. */
  sessionTrustLevel?: ToolTrustLevel;
};

export class AgentRunToolCallRepair {
  private readonly toolCatalogByRun: Map<string, ToolCatalogState>;
  private readonly capabilitySearchPort: ICapabilitySearchPort;
  private readonly capabilitySearchOptions: CapabilitySearchOptions;
  private readonly capabilityDiscovery: NaturalCapabilityDiscoveryService;

  constructor(
    toolCatalogByRun?: Map<string, ToolCatalogState>,
    options?: {
      /**
       * Hexagonal retrieval port (Frente de Modernização do Retrieval).
       * Defaults to the deterministic offline adapter: a pure TEXT/TOKEN
       * lexical index over tool name/description with a relative statistical
       * keep-ratio — zero network, zero dense vectors, zero arbitrary
       * similarity thresholds.
       */
      capabilitySearchPort?: ICapabilitySearchPort;
      /** Search options passthrough for catalog/planner queries. */
      capabilitySearchOptions?: CapabilitySearchOptions;
      /** Capability discovery service backing activate_capabilities calls. */
      capabilityDiscovery?: NaturalCapabilityDiscoveryService;
    },
  ) {
    this.toolCatalogByRun = toolCatalogByRun || new Map();
    this.capabilitySearchPort = options?.capabilitySearchPort || new LocalDeterministicSearchAdapter();
    this.capabilitySearchOptions = options?.capabilitySearchOptions ?? {};
    this.capabilityDiscovery = options?.capabilityDiscovery || new NaturalCapabilityDiscoveryService();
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

  public async handleToolCatalogCall(input: {
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    toolCall: ToolCall;
    tools: ToolDefinition[];
    knownToolNames: Set<string>;
  }): Promise<{ output: Record<string, unknown>; materializedTools: number }> {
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
    const ranked = (await this.rankCatalogTools(state.allTools, query)).filter(
      (tool) => !isMetaToolName(tool.name),
    );

    if (operation === 'describe') {
      const toolName = normalizeText(args.toolName || query);
      const tool = ranked.find(
        (entry) => entry.name === toolName || normalizeToolKey(entry.name) === normalizeToolKey(toolName),
      );
      const trustNote = tool ? this.trustRequirementNote(tool.name, state) : null;
      return {
        materializedTools: 0,
        output: {
          status: tool ? 'found' : 'not_found',
          tool: tool ? summarizeToolDefinition(tool) : null,
          // F3: trust-blocked tools stay LISTABLE with their requirement.
          requiredTrustLevel: tool ? (state.trustRequirements?.[tool.name] ?? null) : null,
          trustRequirementNote: trustNote,
          query: toolName,
        },
      };
    }

    const matches = ranked.slice(0, limit);
    const materializedTools = this.materializeCatalogTools({
      tools: input.tools,
      knownToolNames: input.knownToolNames,
      state,
      matches,
    });
    this.toolCatalogByRun.set(input.run.id, state);
    return {
      materializedTools,
      output: {
        status: 'ok',
        query,
        materializedTools: matches.map((tool) => ({
          ...summarizeToolDefinition(tool),
          ...(state.trustRequirements?.[tool.name]
            ? {
              requiredTrustLevel: state.trustRequirements[tool.name],
              trustRequirementNote: this.trustRequirementNote(tool.name, state),
            }
            : {}),
        })),
        note:
          materializedTools > 0
            ? 'Matching governed tools were materialized for the next native tool round.'
            : ranked.length > 0
              ? 'Matching governed tools were already exposed.'
              : 'No governed tool matched this search with enough signal — refine the query intent and search again.',
      },
    };
  }

  /**
   * Handles an activate_capabilities meta-tool call inside the native tool
   * loop. Reuses the exact same mid-turn materialization mechanism as the
   * compact catalog: recommended tools are pushed into the run tool list and
   * exposed name set, so they are callable in the next native round.
   */
  public async handleActivateCapabilitiesCall(input: {
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    toolCall: ToolCall;
    tools: ToolDefinition[];
    knownToolNames: Set<string>;
  }): Promise<{ output: Record<string, unknown>; materializedTools: number }> {
    const args = normalizeToolArguments(input.toolCall.arguments);
    // Explicit activation directives win: when the caller passes a family or
    // an explicit tools list, the ambient request/run text must not hijack
    // the query slot (otherwise `family` would be dead in real runs where
    // run.input is never empty). The ambient text only fills the query when
    // the call provides nothing explicit at all.
    const explicitQuery = normalizeText(args.query) || normalizeText(args.intent);
    const explicitFamily = normalizeText(args.family);
    const hasExplicitTools = Array.isArray(args.tools) && args.tools.length > 0;
    const ambientQuery = !explicitQuery && !explicitFamily && !hasExplicitTools
      ? normalizeText(input.request?.text || input.run.input)
      : '';
    const resolution = resolveActivateCapabilitiesCall(this.capabilityDiscovery, {
      query: explicitQuery || ambientQuery,
      family: explicitFamily,
      tools: args.tools,
    });
    if (resolution.status === 'failed') {
      return {
        materializedTools: 0,
        output: { ...resolution.failure },
      };
    }
    const limit = Math.min(
      MAX_CATALOG_MATERIALIZED_TOOLS,
      Math.max(1, numberFromUnknown(args.limit) || MAX_CATALOG_MATERIALIZED_TOOLS),
    );
    const state = this.toolCatalogByRun.get(input.run.id) || {
      allTools: input.tools,
      exposedToolNames: input.knownToolNames,
    };
    const byName = new Map(state.allTools.map((tool) => [tool.name, tool] as const));
    const byNormalizedKey = new Map(state.allTools.map((tool) => [normalizeToolKey(tool.name), tool] as const));
    const selected: ToolDefinition[] = [];
    const seen = new Set<string>();
    // Already-exposed tools (Tier-0 intrinsic meta-tools and anything else the
    // run already serves) stay callable without consuming a materialization
    // slot, so governed recommendations cannot be starved by always-on tools.
    const isAlreadyExposed = (candidate: ToolDefinition): boolean =>
      input.knownToolNames.has(candidate.name) || state.exposedToolNames.has(candidate.name);
    const selectIfNew = (tool: ToolDefinition | undefined): void => {
      if (!tool || seen.has(tool.name) || isMetaToolName(tool.name)) {
        return;
      }
      seen.add(tool.name);
      if (!isAlreadyExposed(tool)) {
        selected.push(tool);
      }
    };

    // Discovery-recommended tools come first, in discovery order; the remainder
    // is filled from the semantically ranked catalog (same ranker as search).
    for (const name of resolution.activatedTools) {
      selectIfNew(byName.get(name) || byNormalizedKey.get(normalizeToolKey(name)));
    }
    for (const tool of await this.rankCatalogTools(state.allTools, resolution.query)) {
      if (selected.length >= limit) break;
      selectIfNew(tool);
    }
    const matches = selected.slice(0, limit);
    const materializedTools = this.materializeCatalogTools({
      tools: input.tools,
      knownToolNames: input.knownToolNames,
      state,
      matches,
    });
    this.toolCatalogByRun.set(input.run.id, state);
    return {
      materializedTools,
      output: {
        status: 'ok',
        query: resolution.query,
        activatedTools: resolution.activatedTools,
        materializedTools: matches.map(summarizeToolDefinition),
        recommendations: resolution.recommendations,
        intentCategory: resolution.intentCategory,
        summary: resolution.summary,
        note:
          materializedTools > 0
            ? 'Activated governed tools were materialized for the next native tool round.'
            : 'Activated governed tools were already exposed.',
      },
    };
  }

  /**
   * True when the tool is trust-blocked for this session (fail-closed): the
   * catalog may LIST it with its requirement but must never materialize it
   * into the exposed set.
   */
  private isTrustBlocked(toolName: string, state: ToolCatalogState): boolean {
    const required = state.trustRequirements?.[toolName];
    if (!required || !state.sessionTrustLevel) return false;
    return !meetsTrustLevel(state.sessionTrustLevel, required);
  }

  /** Human-readable trust requirement note for catalog listings. */
  private trustRequirementNote(toolName: string, state: ToolCatalogState): string | null {
    const required = state.trustRequirements?.[toolName];
    if (!required) return null;
    if (state.sessionTrustLevel && !meetsTrustLevel(state.sessionTrustLevel, required)) {
      return `Requires session trust level "${required}" (current: "${state.sessionTrustLevel}"); raise the run posture to expose it.`;
    }
    return `Requires session trust level "${required}".`;
  }

  /**
   * Pushes the matched tool definitions into the live run tool list and the
   * exposed-name sets so the next native tool round can call them. Shared by
   * the compact catalog search and activate_capabilities — one materialization
   * mechanism, no parallel path. Trust-blocked tools (F3 fail-closed gating)
   * are never materialized.
   */
  private materializeCatalogTools(input: {
    tools: ToolDefinition[];
    knownToolNames: Set<string>;
    state: ToolCatalogState;
    matches: ToolDefinition[];
  }): number {
    let materializedTools = 0;
    for (const tool of input.matches) {
      if (this.isTrustBlocked(tool.name, input.state)) {
        continue;
      }
      if (!input.knownToolNames.has(tool.name)) {
        input.tools.push(tool);
        input.knownToolNames.add(tool.name);
        input.state.exposedToolNames.add(tool.name);
        materializedTools += 1;
      }
    }
    return materializedTools;
  }

  /**
   * Ranks catalog tools for a query EXCLUSIVELY through the
   * ICapabilitySearchPort: a textual lexical index (name/description/tags)
   * with a relative statistical keep-ratio. The ranking is RECALL SUPPORT —
   * the model inspects the returned list and decides what to call; it never
   * hides exposure by itself. An empty port ranking (no textual signal at
   * all) means NO candidates — callers fail-closed instead of injecting an
   * arbitrary tool.
   */
  public async rankCatalogTools(tools: ToolDefinition[], query: string): Promise<ToolDefinition[]> {
    const manifests = tools.map(toCatalogManifest);
    await this.capabilitySearchPort.indexCapabilities(manifests);
    const matches = await this.capabilitySearchPort.search(query, {
      limit: Math.max(1, tools.length),
      ...this.capabilitySearchOptions,
    });
    const byName = new Map(tools.map((tool) => [tool.name, tool] as const));
    return matches
      .map((match) => byName.get(match.capabilityId))
      .filter((tool): tool is ToolDefinition => tool !== undefined);
  }

  public async handleToolPlanningCall(input: {
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    toolCall: ToolCall;
    knownToolNames: Set<string>;
  }): Promise<Record<string, unknown>> {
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
    const ranked = (await this.rankCatalogTools(allTools, objective))
      .filter((tool) => !isMetaToolName(tool.name))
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
