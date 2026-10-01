import { createHash } from 'node:crypto';
import type {
  IPromptCacheStrategy,
  PromptCacheCapabilityReport,
  PromptCacheStrategyKind,
  PromptCacheTierPartition,
  OptimizedPromptCacheResult,
} from '../../../domain/ports/IPromptCacheStrategy.js';
import type { ChatMessage, ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

/**
 * Ephemeral Breakpoint Prompt Cache Strategy.
 * Injects explicit breakpoint markers at cache-stable boundaries (structured
 * cache-control APIs). Selected purely from structured capability data: the
 * provider must report real cache support AND the protocol registry must map
 * its wire protocol to this strategy kind.
 */
export class EphemeralBreakpointStrategy implements IPromptCacheStrategy {
  public readonly kind: PromptCacheStrategyKind = 'ephemeral-breakpoint';

  public supports(capabilities?: PromptCacheCapabilityReport): boolean {
    return capabilities?.supportsPromptCache === true
      && capabilities?.cacheStrategy === 'ephemeral-breakpoint';
  }

  public optimize(partition: PromptCacheTierPartition): OptimizedPromptCacheResult {
    const messages: ChatMessage[] = [];
    let cacheControlPoints = 0;

    // 1. Tier A: System instruction
    let systemContent = partition.tierA_systemInstruction.trim();
    if (partition.tierC_staticKnowledge?.trim()) {
      systemContent += `\n\n[Static Context]\n${partition.tierC_staticKnowledge.trim()}`;
    }

    if (systemContent.length > 0) {
      messages.push({
        role: 'system',
        content: systemContent,
        cacheBreakpoint: true,
      });
      cacheControlPoints += 1;
    }

    // 2. Tier B: Canonical tools sorted alphabetically
    const tools: ToolDefinition[] | undefined = partition.tierB_canonicalTools
      ? [...partition.tierB_canonicalTools].sort((a, b) => a.name.localeCompare(b.name))
      : undefined;

    // 3. Tier D: Conversation history
    const history = partition.tierD_conversationHistory || [];
    for (let i = 0; i < history.length; i++) {
      const msg = history[i];
      // Mark second-to-last turn in history as an eligible ephemeral checkpoint if long enough
      const isEligibleCheckpoint = i === history.length - 2 && (msg.content?.length || 0) > 400;
      if (isEligibleCheckpoint) {
        messages.push({ ...msg, cacheBreakpoint: true });
        cacheControlPoints += 1;
      } else {
        messages.push({ ...msg });
      }
    }

    // 4. Tier E: Ephemeral turn
    if (partition.tierE_ephemeralTurn) {
      messages.push({ ...partition.tierE_ephemeralTurn });
    }

    const prefixChars = systemContent.length + (tools ? JSON.stringify(tools).length : 0);
    const dynamicChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0) - systemContent.length;

    const estimatedPrefixTokens = Math.ceil(prefixChars / 4);
    const estimatedDynamicTokens = Math.ceil(Math.max(0, dynamicChars) / 4);

    const cacheKeyCandidate = createHash('sha256')
      .update(systemContent + (tools ? JSON.stringify(tools) : ''))
      .digest('hex')
      .slice(0, 16);

    return {
      messages,
      tools,
      strategyKind: this.kind,
      cacheControlPoints,
      estimatedPrefixTokens,
      estimatedDynamicTokens,
      cacheKeyCandidate,
    };
  }
}
