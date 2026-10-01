import type {
  IPromptCacheStrategy,
  PromptCacheCapabilityReport,
  PromptCacheStrategyKind,
  PromptCacheTierPartition,
  OptimizedPromptCacheResult,
} from '../../../domain/ports/IPromptCacheStrategy.js';
import type { ChatMessage } from '../../../domain/ports/ILanguageModelProvider.js';

/**
 * Pass Through Prompt Cache Strategy.
 * Fallback no-op strategy for providers or models without real prompt caching
 * support. Never annotates messages (zero cache control points).
 */
export class PassThroughStrategy implements IPromptCacheStrategy {
  public readonly kind: PromptCacheStrategyKind = 'pass-through';

  public supports(_capabilities?: PromptCacheCapabilityReport): boolean {
    return true; // Catch-all fallback
  }

  public optimize(partition: PromptCacheTierPartition): OptimizedPromptCacheResult {
    const messages: ChatMessage[] = [];

    if (partition.tierA_systemInstruction) {
      let content = partition.tierA_systemInstruction;
      if (partition.tierC_staticKnowledge) {
        content += `\n\n${partition.tierC_staticKnowledge}`;
      }
      messages.push({ role: 'system', content });
    }

    if (partition.tierD_conversationHistory) {
      for (const m of partition.tierD_conversationHistory) {
        messages.push({ ...m });
      }
    }

    if (partition.tierE_ephemeralTurn) {
      messages.push({ ...partition.tierE_ephemeralTurn });
    }

    const totalChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
    const estimatedDynamicTokens = Math.ceil(totalChars / 4);

    return {
      messages,
      tools: partition.tierB_canonicalTools,
      strategyKind: this.kind,
      cacheControlPoints: 0,
      estimatedPrefixTokens: 0,
      estimatedDynamicTokens,
    };
  }
}
