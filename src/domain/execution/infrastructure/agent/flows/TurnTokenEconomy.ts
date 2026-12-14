import type { ToolDefinition } from '../../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { resolveToolDeclarativeMetadata } from '../../../../../domain/ecosystem/tools/ToolDeclarativeMetadata.js';

/**
 * Unified per-turn token economy.
 *
 * The three places a turn spends context (assembled system prompt, provider
 * tool schemas, conversation/tool history) used to be governed by separate
 * constants in separate files. This module is the single policy source:
 * one plan per turn, one priority order, one receipt.
 *
 * Priorities are declared, never inferred from tool names:
 *   0 protected (caller-declared: intrinsic meta-tools)
 *   1 intent    (tools this request explicitly asked for)
 *   2 declared workspace_write
 *   3 declared exposure 'always'
 *   4 declared read_only
 *   5 everything else (re-activatable through the catalog meta-tools)
 * Nothing is dropped before it is compacted, and only the unclassified tail
 * (rank beyond `dropOnlyBeyondRank`) is ever dropped: declared governance
 * surfaces, read/write abilities and intent tools are kept and overflow is
 * reported instead of hidden.
 */

export type ModelProfileTier = 'standard' | 'compact_local';

export interface EffectiveModelProfile {
  readonly tier: ModelProfileTier;
  readonly contextWindowTokens: number;
  readonly maxPromptTokens: number;
  readonly maxToolSchemaTokens: number;
  readonly maxTurn1InputTokens: number;
  readonly supportsTools: boolean;
  readonly supportsReasoning: boolean;
  readonly supportsVision: boolean;
}

export function resolveEffectiveModelProfile(input: {
  readonly contextWindowTokens?: number | null;
  readonly supportsTools?: boolean;
  readonly supportsReasoning?: boolean;
  readonly supportsVision?: boolean;
} = {}): EffectiveModelProfile {
  const ctx =
    typeof input.contextWindowTokens === 'number' && Number.isFinite(input.contextWindowTokens) && input.contextWindowTokens > 0
      ? Math.floor(input.contextWindowTokens)
      : 128_000;
  const isCompact = ctx <= 16_384;
  return {
    tier: isCompact ? 'compact_local' : 'standard',
    contextWindowTokens: ctx,
    maxPromptTokens: isCompact ? 900 : 2_500,
    maxToolSchemaTokens: isCompact ? 1_600 : 4_000,
    maxTurn1InputTokens: isCompact ? 2_800 : 7_500,
    supportsTools: input.supportsTools ?? true,
    supportsReasoning: input.supportsReasoning ?? !isCompact,
    supportsVision: input.supportsVision ?? false,
  };
}

export type SystemPromptSectionId =
  | 'untrusted_firewall'
  | 'execution_mode'
  | 'bridge_contract'
  | 'memory_snapshot'
  | 'identity_core'
  | 'prism_grammar'
  | 'plugin_os_verbose'
  | 'soul_examples'
  | 'credential_hints';

export interface SystemPromptSection {
  readonly id: SystemPromptSectionId;
  readonly content: string;
}

const INVIOLABLE_PROMPT_SECTIONS: ReadonlySet<SystemPromptSectionId> = new Set([
  'untrusted_firewall',
  'execution_mode',
  'bridge_contract',
  'memory_snapshot',
  'identity_core',
]);

/**
 * Composes the system prompt within `profile.maxPromptTokens` (~4 chars/token)
 * while guaranteeing that security-critical inviolable sections are NEVER pruned.
 */
export function composeBudgetedSystemPrompt(
  sections: readonly SystemPromptSection[],
  profile: EffectiveModelProfile,
): {
  readonly prompt: string;
  readonly estimatedTokens: number;
  readonly includedIds: readonly SystemPromptSectionId[];
  readonly droppedIds: readonly SystemPromptSectionId[];
} {
  const maxChars = profile.maxPromptTokens * 4;
  const inviolable = sections.filter((s) => INVIOLABLE_PROMPT_SECTIONS.has(s.id) && s.content.trim().length > 0);
  const optional = sections.filter((s) => !INVIOLABLE_PROMPT_SECTIONS.has(s.id) && s.content.trim().length > 0);

  const included: SystemPromptSection[] = [...inviolable];
  const droppedIds: SystemPromptSectionId[] = [];
  let usedChars = included.reduce((sum, s) => sum + s.content.length + 2, 0);

  for (const section of optional) {
    if (profile.tier === 'compact_local' && (section.id === 'prism_grammar' || section.id === 'plugin_os_verbose')) {
      droppedIds.push(section.id);
      continue;
    }
    const nextChars = usedChars + section.content.length + 2;
    if (nextChars <= maxChars) {
      included.push(section);
      usedChars = nextChars;
    } else {
      droppedIds.push(section.id);
    }
  }

  const prompt = included.map((s) => s.content.trim()).join('\n\n');
  return {
    prompt,
    estimatedTokens: Math.ceil(prompt.length / 4),
    includedIds: included.map((s) => s.id),
    droppedIds,
  };
}

export type TokenEconomyArea = 'prompt' | 'tools' | 'history' | 'intraTurn';

export type TokenEconomySource = 'default' | 'env' | 'run' | 'request';

export type TurnTokenEconomyPlan = {
  readonly version: 'turn-token-economy/v1';
  readonly promptContextChars: number;
  readonly toolSchemaChars: number;
  readonly historyChars: number;
  readonly intraTurnCompactionTokens: number;
  readonly sources: Readonly<Record<'prompt' | 'toolSchema' | 'history' | 'intraTurn', TokenEconomySource>>;
};

export const DEFAULT_TOKEN_ECONOMY = {
  promptContextChars: 9_000,
  /** Floor: enough for persona + safety framing even under an absurd override. */
  promptContextFloorChars: 3_000,
  toolSchemaChars: 24_000,
  historyChars: 60_000,
  /** Floor kept from the pre-economy loop: below this, tool observations lose meaning. */
  historyFloorChars: 12_000,
  intraTurnCompactionTokens: 64_000,
} as const;

function readNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function resolveArea(input: {
  requestMetadata?: Record<string, unknown> | null;
  runMetadata?: Record<string, unknown> | null;
  env?: Record<string, string | undefined>;
  metadataKey: string;
  envKey: string;
  fallback: number;
  floor?: number;
}): { value: number; source: TokenEconomySource } {
  const candidates: Array<[unknown, TokenEconomySource]> = [
    [input.requestMetadata?.[input.metadataKey], 'request'],
    [input.runMetadata?.[input.metadataKey], 'run'],
    [input.env?.[input.envKey], 'env'],
  ];
  for (const [raw, source] of candidates) {
    const parsed = readNumber(raw);
    if (parsed !== null && parsed > 0) {
      return { value: Math.max(input.floor ?? 1, Math.round(parsed)), source };
    }
  }
  return { value: input.fallback, source: 'default' };
}

/** Resolves the single budget plan for one turn (request > run > env > modelProfile > default). */
export function planTurnTokenEconomy(input: {
  runMetadata?: Record<string, unknown> | null;
  requestMetadata?: Record<string, unknown> | null;
  env?: Record<string, string | undefined>;
  modelProfile?: EffectiveModelProfile;
} = {}): TurnTokenEconomyPlan {
  const profilePromptFallback = input.modelProfile
    ? input.modelProfile.maxPromptTokens * 4
    : DEFAULT_TOKEN_ECONOMY.promptContextChars;
  const profileToolFallback = input.modelProfile
    ? input.modelProfile.maxToolSchemaTokens * 4
    : DEFAULT_TOKEN_ECONOMY.toolSchemaChars;
  const prompt = resolveArea({
    ...input,
    metadataKey: 'contextPromptBudgetChars',
    envKey: 'ZAVORTH_PROMPT_CONTEXT_BUDGET_CHARS',
    fallback: profilePromptFallback,
    floor: DEFAULT_TOKEN_ECONOMY.promptContextFloorChars,
  });
  const tools = resolveArea({
    ...input,
    metadataKey: 'toolSchemaBudgetChars',
    envKey: 'ZAVORTH_TOOL_SCHEMA_BUDGET_CHARS',
    fallback: profileToolFallback,
  });
  const history = resolveArea({
    ...input,
    metadataKey: 'nativeToolContextChars',
    envKey: 'ZAVORTH_NATIVE_TOOL_CONTEXT_CHARS',
    fallback: DEFAULT_TOKEN_ECONOMY.historyChars,
    floor: DEFAULT_TOKEN_ECONOMY.historyFloorChars,
  });
  const intraTurn = resolveArea({
    ...input,
    metadataKey: 'intraTurnCompactionTokens',
    envKey: 'ZAVORTH_INTRA_TURN_COMPACTION_TOKENS',
    fallback: DEFAULT_TOKEN_ECONOMY.intraTurnCompactionTokens,
  });
  return {
    version: 'turn-token-economy/v1',
    promptContextChars: prompt.value,
    toolSchemaChars: tools.value,
    historyChars: history.value,
    intraTurnCompactionTokens: intraTurn.value,
    sources: {
      prompt: prompt.source,
      toolSchema: tools.source,
      history: history.source,
      intraTurn: intraTurn.source,
    },
  };
}

function clampText(value: unknown, maxChars: number): string {
  const text = String(value ?? '');
  if (maxChars <= 0 || text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}

/**
 * Shrinks a tool definition's prose (tool and property descriptions) while
 * keeping the callable structure intact: name, types, required, enums and
 * nested schemas are never altered.
 */
export function compactToolDefinition(
  tool: ToolDefinition,
  options: { descriptionChars?: number; propertyDescriptionChars?: number } = {},
): ToolDefinition {
  const descriptionChars = options.descriptionChars ?? 200;
  const propertyDescriptionChars = options.propertyDescriptionChars ?? 80;
  const compactParameters = (schema: unknown): unknown => {
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema;
    const record = schema as Record<string, unknown>;
    const next: Record<string, unknown> = { ...record };
    if (typeof record.description === 'string') {
      next.description = clampText(record.description, propertyDescriptionChars);
    }
    if (record.properties && typeof record.properties === 'object' && !Array.isArray(record.properties)) {
      const properties: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(record.properties as Record<string, unknown>)) {
        properties[key] = compactParameters(value);
      }
      next.properties = properties;
    }
    if (record.items) {
      next.items = compactParameters(record.items);
    }
    for (const combinator of ['anyOf', 'oneOf', 'allOf'] as const) {
      const entries = record[combinator];
      if (Array.isArray(entries)) {
        next[combinator] = entries.map((entry) => compactParameters(entry));
      }
    }
    return next;
  };
  return {
    ...tool,
    description: clampText(tool.description, descriptionChars),
    parameters: compactParameters(tool.parameters) as ToolDefinition['parameters'],
  };
}

export type ToolSchemaBudgetOptions = {
  readonly budgetChars?: number;
  /** Never dropped; compacted first. */
  readonly protectedNames?: ReadonlySet<string>;
  /** Requested by this turn; never dropped. */
  readonly intentNames?: ReadonlySet<string>;
  readonly descriptionChars?: number;
  readonly propertyDescriptionChars?: number;
  /** Explicit priority (lower wins). Defaults to the declared-metadata order. */
  readonly rankOf?: (tool: ToolDefinition) => number;
  /**
   * Only tools ranked beyond this are ever dropped (default 4 = the
   * unclassified tail). Declared governance surfaces, read/write abilities and
   * intent tools are compacted instead: the budget must never remove a
   * feature the prompt still advertises.
   */
  readonly dropOnlyBeyondRank?: number;
};

export type ToolSchemaBudgetReceipt = {
  readonly version: 'tool-schema-budget/v1';
  readonly budgetChars: number;
  readonly inputChars: number;
  readonly outputChars: number;
  readonly kept: number;
  readonly compacted: number;
  readonly dropped: number;
  readonly droppedNames: readonly string[];
  readonly compactedNames: readonly string[];
  /** True when protected/intent tools alone exceed the budget (never hidden). */
  readonly overflow: boolean;
};

function defaultRank(
  tool: ToolDefinition,
  protectedNames: ReadonlySet<string>,
  intentNames: ReadonlySet<string>,
): number {
  if (protectedNames.has(tool.name)) return 0;
  if (intentNames.has(tool.name)) return 1;
  const declared = resolveToolDeclarativeMetadata(tool.metadata);
  if (declared?.requiredTrustLevel === 'workspace_write') return 2;
  if (declared?.exposure === 'always') return 3;
  if (declared?.requiredTrustLevel === 'read_only') return 4;
  return 5;
}

function cost(tool: ToolDefinition): number {
  return JSON.stringify(tool).length;
}

/**
 * Fits the provider-facing tool payload into the turn's schema budget.
 * Priority order decides who gets space; compaction happens before any drop,
 * and protected/intent tools are never dropped (overflow is reported).
 * Returns the input array itself when nothing had to change.
 */
export function applyToolSchemaBudget(
  tools: readonly ToolDefinition[],
  options: ToolSchemaBudgetOptions = {},
): { tools: ToolDefinition[]; receipt: ToolSchemaBudgetReceipt } {
  const budgetChars = options.budgetChars ?? DEFAULT_TOKEN_ECONOMY.toolSchemaChars;
  const protectedNames = options.protectedNames ?? new Set<string>();
  const intentNames = options.intentNames ?? new Set<string>();
  const rankOf = options.rankOf ?? ((tool: ToolDefinition) => defaultRank(tool, protectedNames, intentNames));
  const inputChars = tools.reduce((sum, tool) => sum + cost(tool), 0);

  const ordered = tools
    .map((tool, index) => ({ tool, index, rank: rankOf(tool) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index);

  const dropOnlyBeyondRank = options.dropOnlyBeyondRank ?? 4;
  const decisions = new Map<number, { keep: 'full' | 'compacted' | 'dropped'; compacted?: ToolDefinition; cost: number }>();
  let used = 0;
  for (const entry of ordered) {
    const fullCost = cost(entry.tool);
    if (used + fullCost <= budgetChars) {
      decisions.set(entry.index, { keep: 'full', cost: fullCost });
      used += fullCost;
      continue;
    }
    const compacted = compactToolDefinition(entry.tool, {
      descriptionChars: options.descriptionChars,
      propertyDescriptionChars: options.propertyDescriptionChars,
    });
    const compactedCost = cost(compacted);
    // A tool may only be dropped when it is both unclassified and not named
    // by this turn; everything else is kept (compacted) and overflow is
    // reported honestly.
    const droppable =
      entry.rank > dropOnlyBeyondRank
      && !protectedNames.has(entry.tool.name)
      && !intentNames.has(entry.tool.name);
    if (used + compactedCost <= budgetChars || !droppable) {
      decisions.set(entry.index, { keep: 'compacted', compacted, cost: compactedCost });
      used += compactedCost;
      continue;
    }
    decisions.set(entry.index, { keep: 'dropped', cost: 0 });
  }

  const keptTools: ToolDefinition[] = [];
  const droppedNames: string[] = [];
  const compactedNames: string[] = [];
  tools.forEach((tool, index) => {
    const decision = decisions.get(index);
    if (!decision || decision.keep === 'dropped') {
      droppedNames.push(tool.name);
    } else if (decision.keep === 'compacted') {
      keptTools.push(decision.compacted ?? tool);
      compactedNames.push(tool.name);
    } else {
      keptTools.push(tool);
    }
  });

  const receipt: ToolSchemaBudgetReceipt = {
    version: 'tool-schema-budget/v1',
    budgetChars,
    inputChars,
    outputChars: used,
    kept: keptTools.length,
    compacted: compactedNames.length,
    dropped: droppedNames.length,
    droppedNames,
    compactedNames,
    overflow: used > budgetChars,
  };
  const unchanged = droppedNames.length === 0 && compactedNames.length === 0;
  return { tools: unchanged ? (tools as ToolDefinition[]) : keptTools, receipt };
}
