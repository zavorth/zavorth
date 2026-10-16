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
import { matchSemanticDescriptors, type SemanticEmbedder } from '../../../../../shared/runtime/agent/tools/SemanticIntentMatcher.js';
import { LocalEmbeddingService } from '../../../../../domain/memory/infrastructure/embeddings/LocalEmbeddingService.js';
import {
  NaturalCapabilityDiscoveryService,
  resolveActivateCapabilitiesCall,
} from '../NaturalCapabilityDiscoveryService.js';
import { meetsTrustLevel, type ToolTrustLevel } from '../../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';

export const COMPACT_TOOL_CATALOG_NAME = 'zavorth_tool_catalog';
export const TOOL_PLANNER_NAME = 'zavorth_tool_plan';
export const ACTIVATE_CAPABILITIES_TOOL_NAME = 'activate_capabilities';
export const MAX_CATALOG_MATERIALIZED_TOOLS = 4;

/**
 * Minimum cosine similarity for a semantic catalog match. Mirrors the default
 * threshold of the canonical NaturalCapabilityDiscoveryService matcher so the
 * catalog ranker and the capability discovery share one semantic contract.
 */
const CATALOG_SEMANTIC_THRESHOLD = 0.04;

/** Meta-tools are never materialized as catalog search or activation results. */
function isMetaToolName(toolName: string): boolean {
  return (
    toolName === COMPACT_TOOL_CATALOG_NAME
    || toolName === TOOL_PLANNER_NAME
    || toolName === ACTIVATE_CAPABILITIES_TOOL_NAME
  );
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
  private readonly semanticEmbedder: SemanticEmbedder | null;
  private readonly capabilityDiscovery: NaturalCapabilityDiscoveryService;

  constructor(
    toolCatalogByRun?: Map<string, ToolCatalogState>,
    options?: {
      /**
       * Pluggable text embedder for semantic catalog ranking. Defaults to the
       * canonical offline hashed embedding backend (deterministic, no
       * network) — the same LocalEmbeddingService the capability discovery
       * service uses. Pass null to disable semantic ranking and fall back to
       * the lexical ranker.
       */
      semanticEmbedder?: SemanticEmbedder | null;
      /** Capability discovery service backing activate_capabilities calls. */
      capabilityDiscovery?: NaturalCapabilityDiscoveryService;
    },
  ) {
    this.toolCatalogByRun = toolCatalogByRun || new Map();
    const localEmbeddings = new LocalEmbeddingService();
    this.semanticEmbedder = options?.semanticEmbedder === null
      ? null
      : options?.semanticEmbedder || ((text: string) => localEmbeddings.embedSync(text));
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
            : 'Matching governed tools were already exposed.',
      },
    };
  }

  /**
   * Handles an activate_capabilities meta-tool call inside the native tool
   * loop. Reuses the exact same mid-turn materialization mechanism as the
   * compact catalog: recommended tools are pushed into the run tool list and
   * exposed name set, so they are callable in the next native round.
   */
  public handleActivateCapabilitiesCall(input: {
    run: UniversalAgentRun;
    request?: UniversalAgentRequest;
    toolCall: ToolCall;
    tools: ToolDefinition[];
    knownToolNames: Set<string>;
  }): { output: Record<string, unknown>; materializedTools: number } {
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
    for (const tool of this.rankCatalogTools(state.allTools, resolution.query)) {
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
   * Ranks catalog tools for a query. Semantic cosine similarity (canonical
   * LocalEmbeddingService pipeline shared with NaturalCapabilityDiscoveryService)
   * is the primary ordering; the previous lexical substring score is kept as a
   * deterministic fallback (embeddings unavailable) and tiebreak (equal
   * cosine), so results stay stable and reproducible.
   */
  public rankCatalogTools(tools: ToolDefinition[], query: string): ToolDefinition[] {
    const normalizedQuery = normalizeText(query).toLowerCase();
    const tokens = normalizedQuery.split(/\s+/).filter((entry) => entry.length > 2);
    const semanticScores = this.resolveSemanticCatalogScores(tools, normalizedQuery);
    return [...tools].sort((left, right) => {
      const semanticDelta = (semanticScores.get(right.name) ?? 0) - (semanticScores.get(left.name) ?? 0);
      if (semanticDelta !== 0) return semanticDelta;
      const lexicalDelta = lexicalScore(right) - lexicalScore(left);
      if (lexicalDelta !== 0) return lexicalDelta;
      return left.name.localeCompare(right.name);
    });

    function lexicalScore(tool: ToolDefinition): number {
      const haystack = `${tool.name} ${tool.description || ''} ${tool.category || ''}`.toLowerCase();
      let total = haystack.includes(normalizedQuery) && normalizedQuery ? 30 : 0;
      for (const token of tokens) {
        if (haystack.includes(token)) total += 4;
      }
      if (tool.dangerLevel === 'safe' || tool.requiresPermission === false) total += 2;
      return total;
    }
  }

  /**
   * Semantic relevance per tool via the canonical matcher: hashed offline
   * embeddings + cosine similarity. minSharedTokens is 1 (catalog search
   * needs single-keyword relevance, unlike capability descriptors which guard
   * against stopword collisions with 2). Returns an empty map when embeddings
   * are unavailable — callers then fall back to the lexical ranker.
   */
  private resolveSemanticCatalogScores(tools: ToolDefinition[], query: string): Map<string, number> {
    if (!this.semanticEmbedder || !query) {
      return new Map();
    }
    const descriptors = tools.map((tool) => ({
      id: tool.name,
      label: tool.name,
      description: `${tool.description || ''} ${tool.category || ''}`.trim(),
      toolIds: [tool.name],
    }));
    const matches = matchSemanticDescriptors(query, descriptors, this.semanticEmbedder, {
      threshold: CATALOG_SEMANTIC_THRESHOLD,
      maxMatches: tools.length,
      minSharedTokens: 1,
    });
    return new Map(matches.map((match) => [match.descriptor.id, match.score] as const));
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
