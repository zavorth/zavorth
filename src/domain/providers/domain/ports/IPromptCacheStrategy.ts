import type { ChatMessage, ToolDefinition } from './ILanguageModelProvider.js';

export type PromptCacheStrategyKind = 'ephemeral-breakpoint' | 'frozen-prefix' | 'pass-through';

export interface PromptCacheTierPartition {
  readonly tierA_systemInstruction: string;
  readonly tierB_canonicalTools?: ToolDefinition[];
  readonly tierC_staticKnowledge?: string;
  readonly tierD_conversationHistory?: ChatMessage[];
  readonly tierE_ephemeralTurn?: ChatMessage;
}

export interface OptimizedPromptCacheResult {
  readonly messages: ChatMessage[];
  readonly tools?: ToolDefinition[];
  readonly strategyKind: PromptCacheStrategyKind;
  readonly cacheControlPoints: number;
  readonly estimatedPrefixTokens: number;
  readonly estimatedDynamicTokens: number;
  readonly cacheKeyCandidate?: string;
}

/**
 * Structured capability report used to select a cache strategy. Selection is
 * data-driven: `supportsPromptCache` comes from the runtime route capability
 * (or catalog cache pricing) and `cacheStrategy` is resolved from a
 * protocol-keyed registry — never from provider-name string matching.
 */
export interface PromptCacheCapabilityReport {
  /** Real, structured prompt-cache support reported by the provider/model. */
  supportsPromptCache?: boolean;
  /** Strategy kind resolved from the data-driven protocol registry. */
  cacheStrategy?: string;
  /** Provider id (informational only; never used for strategy matching). */
  provider?: string;
}

export interface IPromptCacheStrategy {
  readonly kind: PromptCacheStrategyKind;
  supports(capabilities?: PromptCacheCapabilityReport): boolean;
  optimize(partition: PromptCacheTierPartition): OptimizedPromptCacheResult;
}
