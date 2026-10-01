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

export interface IPromptCacheStrategy {
  readonly kind: PromptCacheStrategyKind;
  supports(capabilities?: {
    supportsPromptCache?: boolean;
    cacheStrategy?: string;
    provider?: string;
  }): boolean;
  optimize(partition: PromptCacheTierPartition): OptimizedPromptCacheResult;
}
