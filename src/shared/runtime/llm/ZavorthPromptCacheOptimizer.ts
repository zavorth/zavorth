import { createHash } from 'node:crypto';
import { getEncoding } from 'js-tiktoken';
import { PROVIDER_IDS } from '../../../domain/providers/catalog/ProviderIdentifiers.js';
import { logger } from '../../../logger.js';

export type LlmProviderType = typeof PROVIDER_IDS.anthropic | typeof PROVIDER_IDS.openai | typeof PROVIDER_IDS.gemini | 'ollama' | 'deepseek';

export interface CacheTierPartition {
  tierA_systemInstruction: string;
  tierB_canonicalTools: Array<Record<string, unknown>>;
  tierC_staticKnowledge: string;
  tierD_conversationHistory: Array<{ role: string; content: string }>;
  tierE_ephemeralTurn: { role: string; content: string };
}

export interface OptimizedPromptPayload {
  provider: LlmProviderType;
  messages: Array<Record<string, unknown>>;
  tools?: Array<Record<string, unknown>>;
  estimatedTokens: number;
  cacheControlPoints: number;
  metadata: {
    cacheKeyCandidate?: string;
    staticPrefixTokens: number;
    dynamicSuffixTokens: number;
  };
}

export interface IPromptCacheOptimizer {
  optimize(partition: CacheTierPartition, provider: LlmProviderType, modelId?: string): OptimizedPromptPayload;
}

let cachedEncoder: { encode: (text: string) => Uint32Array | number[] } | null = null;

function getTiktokenEncoder(): { encode: (text: string) => Uint32Array | number[] } | null {
  if (cachedEncoder) return cachedEncoder;
  try {
    cachedEncoder = getEncoding('cl100k_base');
    return cachedEncoder;
  } catch {
    return null;
  }
}

/**
 * Multi-tier prompt cache boundary partitioner and optimizer for LLM providers.
 * Partitions prompts into deterministic tiers (A through E) and injects provider-specific
 * cache boundaries (Anthropic ephemeral breakpoints, OpenAI prefix stabilization, Gemini formatting).
 */
export class ZavorthPromptCacheOptimizer implements IPromptCacheOptimizer {
  /**
   * Optimizes prompt partition into provider-specific payload with deterministic cache boundaries.
   */
  public optimize(
    partition: CacheTierPartition,
    provider: LlmProviderType,
    _modelId?: string
  ): OptimizedPromptPayload {
    const canonicalTools = ZavorthPromptCacheOptimizer.canonicalizeTools(partition.tierB_canonicalTools);

    // Compute token estimates per tier
    const tokensA = ZavorthPromptCacheOptimizer.estimateTokens(partition.tierA_systemInstruction);
    const tokensB = canonicalTools.reduce(
      (sum, tool) => sum + ZavorthPromptCacheOptimizer.estimateTokens(JSON.stringify(tool)),
      0
    );
    const tokensC = ZavorthPromptCacheOptimizer.estimateTokens(partition.tierC_staticKnowledge);
    const tokensD = partition.tierD_conversationHistory.reduce(
      (sum, msg) => sum + ZavorthPromptCacheOptimizer.estimateTokens(msg.content) + 4,
      0
    );
    const tokensE = ZavorthPromptCacheOptimizer.estimateTokens(partition.tierE_ephemeralTurn.content) + 4;

    const staticPrefixTokens = tokensA + tokensB + tokensC + tokensD;
    const dynamicSuffixTokens = tokensE;
    const estimatedTokens = staticPrefixTokens + dynamicSuffixTokens;

    const cacheKeyCandidate = ZavorthPromptCacheOptimizer.computeCacheKey(partition, canonicalTools);

    switch (provider) {
      case PROVIDER_IDS.anthropic:
        return this.formatAnthropicPayload(
          partition,
          canonicalTools,
          estimatedTokens,
          staticPrefixTokens,
          dynamicSuffixTokens,
          cacheKeyCandidate
        );

      case PROVIDER_IDS.gemini:
        return this.formatGeminiPayload(
          partition,
          canonicalTools,
          estimatedTokens,
          staticPrefixTokens,
          dynamicSuffixTokens,
          cacheKeyCandidate
        );

      case PROVIDER_IDS.openai:
      case 'deepseek':
      case 'ollama':
      default:
        return this.formatOpenAiCompatiblePayload(
          partition,
          canonicalTools,
          provider,
          estimatedTokens,
          staticPrefixTokens,
          dynamicSuffixTokens,
          cacheKeyCandidate
        );
    }
  }

  /**
   * Alphabetically canonicalizes tool specifications and sorts parameter keys deeply.
   */
  public static canonicalizeTools(tools: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    if (!tools || tools.length === 0) {
      return [];
    }

    const cloned = tools.map((tool) => ZavorthPromptCacheOptimizer.deepSortObject(tool));

    cloned.sort((a, b) => {
      const nameA = ZavorthPromptCacheOptimizer.extractToolName(a);
      const nameB = ZavorthPromptCacheOptimizer.extractToolName(b);
      return nameA.localeCompare(nameB);
    });

    return cloned;
  }

  /**
   * Estimates token count using js-tiktoken cl100k_base with graceful fallback heuristic.
   */
  public static estimateTokens(text: string): number {
    if (!text || text.length === 0) {
      return 0;
    }

    const encoder = getTiktokenEncoder();
    if (encoder) {
      try {
        return encoder.encode(text).length;
      } catch (error) { logger.debug('Fallback below', error); }
    }

    // Heuristic fallback: ~3.8 characters per token plus whitespace accounting
    return Math.ceil(text.length / 3.8);
  }

  /**
   * Computes a deterministic cache fingerprint for static prefix tiers.
   */
  public static computeCacheKey(
    partition: CacheTierPartition,
    canonicalTools?: Array<Record<string, unknown>>
  ): string {
    const tools = canonicalTools ?? ZavorthPromptCacheOptimizer.canonicalizeTools(partition.tierB_canonicalTools);
    const toolsJson = JSON.stringify(tools);
    const historyJson = JSON.stringify(partition.tierD_conversationHistory);

    const prefixRepresentation = [
      partition.tierA_systemInstruction.trim(),
      toolsJson,
      partition.tierC_staticKnowledge.trim(),
      historyJson,
    ].join('\n---ZAVORTH_TIER_BOUNDARY---\n');

    const hash = createHash('sha256').update(prefixRepresentation).digest('hex');
    return `zavorth_cache_${hash.slice(0, 32)}`;
  }

  private formatAnthropicPayload(
    partition: CacheTierPartition,
    canonicalTools: Array<Record<string, unknown>>,
    estimatedTokens: number,
    staticPrefixTokens: number,
    dynamicSuffixTokens: number,
    cacheKeyCandidate: string
  ): OptimizedPromptPayload {
    const messages: Array<Record<string, unknown>> = [];
    let cacheControlPoints = 0;

    // 1. System Prompt & Static Knowledge Content Blocks (Breakpoints 1 & 2)
    const systemBlocks: Array<Record<string, unknown>> = [];
    if (partition.tierA_systemInstruction.trim().length > 0) {
      systemBlocks.push({
        type: 'text',
        text: partition.tierA_systemInstruction.trim(),
        cache_control: { type: 'ephemeral' },
      });
      cacheControlPoints += 1;
    }

    if (partition.tierC_staticKnowledge.trim().length > 0) {
      systemBlocks.push({
        type: 'text',
        text: partition.tierC_staticKnowledge.trim(),
        cache_control: { type: 'ephemeral' },
      });
      cacheControlPoints += 1;
    }

    if (systemBlocks.length > 0) {
      messages.push({
        role: 'system',
        content: systemBlocks,
      });
    }

    // 2. Canonical Tools with Cache Breakpoint on the Last Tool (Breakpoint 3)
    const formattedTools: Array<Record<string, unknown>> = canonicalTools.map((tool, index) => {
      const toolCopy = { ...tool };
      if (index === canonicalTools.length - 1 && cacheControlPoints < 4) {
        toolCopy.cache_control = { type: 'ephemeral' };
        cacheControlPoints += 1;
      }
      return toolCopy;
    });

    // 3. Conversation History with Cache Breakpoint on Last Historical Turn (Breakpoint 4)
    const history = partition.tierD_conversationHistory;
    history.forEach((turn, index) => {
      const isLastTurn = index === history.length - 1;
      if (isLastTurn && cacheControlPoints < 4) {
        messages.push({
          role: turn.role,
          content: [
            {
              type: 'text',
              text: turn.content,
              cache_control: { type: 'ephemeral' },
            },
          ],
        });
        cacheControlPoints += 1;
      } else {
        messages.push({
          role: turn.role,
          content: turn.content,
        });
      }
    });

    // 4. Ephemeral Active Turn (Uncached Tail)
    if (partition.tierE_ephemeralTurn.content.length > 0) {
      messages.push({
        role: partition.tierE_ephemeralTurn.role,
        content: partition.tierE_ephemeralTurn.content,
      });
    }

    return {
      provider: PROVIDER_IDS.anthropic,
      messages,
      tools: formattedTools.length > 0 ? formattedTools : undefined,
      estimatedTokens,
      cacheControlPoints,
      metadata: {
        cacheKeyCandidate,
        staticPrefixTokens,
        dynamicSuffixTokens,
      },
    };
  }

  private formatOpenAiCompatiblePayload(
    partition: CacheTierPartition,
    canonicalTools: Array<Record<string, unknown>>,
    provider: LlmProviderType,
    estimatedTokens: number,
    staticPrefixTokens: number,
    dynamicSuffixTokens: number,
    cacheKeyCandidate: string
  ): OptimizedPromptPayload {
    const messages: Array<Record<string, unknown>> = [];

    // Combine System Instruction (Tier A) and Static Knowledge (Tier C) into invariant prefix
    const systemParts: string[] = [];
    if (partition.tierA_systemInstruction.trim().length > 0) {
      systemParts.push(partition.tierA_systemInstruction.trim());
    }
    if (partition.tierC_staticKnowledge.trim().length > 0) {
      systemParts.push(`## Static Knowledge & Context\n${partition.tierC_staticKnowledge.trim()}`);
    }

    if (systemParts.length > 0) {
      messages.push({
        role: 'system',
        content: systemParts.join('\n\n'),
      });
    }

    // Append Conversation History (Tier D)
    for (const turn of partition.tierD_conversationHistory) {
      messages.push({
        role: turn.role,
        content: turn.content,
      });
    }

    // Append Ephemeral Turn (Tier E)
    if (partition.tierE_ephemeralTurn.content.length > 0) {
      messages.push({
        role: partition.tierE_ephemeralTurn.role,
        content: partition.tierE_ephemeralTurn.content,
      });
    }

    return {
      provider,
      messages,
      tools: canonicalTools.length > 0 ? canonicalTools : undefined,
      estimatedTokens,
      cacheControlPoints: 1, // Represents 1 stabilized prefix boundary
      metadata: {
        cacheKeyCandidate,
        staticPrefixTokens,
        dynamicSuffixTokens,
      },
    };
  }

  private formatGeminiPayload(
    partition: CacheTierPartition,
    canonicalTools: Array<Record<string, unknown>>,
    estimatedTokens: number,
    staticPrefixTokens: number,
    dynamicSuffixTokens: number,
    cacheKeyCandidate: string
  ): OptimizedPromptPayload {
    const messages: Array<Record<string, unknown>> = [];

    // System instruction
    const systemParts: string[] = [];
    if (partition.tierA_systemInstruction.trim().length > 0) {
      systemParts.push(partition.tierA_systemInstruction.trim());
    }
    if (partition.tierC_staticKnowledge.trim().length > 0) {
      systemParts.push(partition.tierC_staticKnowledge.trim());
    }

    if (systemParts.length > 0) {
      messages.push({
        role: 'system',
        parts: [{ text: systemParts.join('\n\n') }],
      });
    }

    // History turns
    for (const turn of partition.tierD_conversationHistory) {
      const geminiRole = turn.role === 'assistant' ? 'model' : 'user';
      messages.push({
        role: geminiRole,
        parts: [{ text: turn.content }],
      });
    }

    // Ephemeral turn
    if (partition.tierE_ephemeralTurn.content.length > 0) {
      const turnRole = partition.tierE_ephemeralTurn.role === 'assistant' ? 'model' : 'user';
      messages.push({
        role: turnRole,
        parts: [{ text: partition.tierE_ephemeralTurn.content }],
      });
    }

    // Gemini function declarations
    const geminiTools = canonicalTools.map((tool) => ({
      functionDeclarations: [tool],
    }));

    return {
      provider: PROVIDER_IDS.gemini,
      messages,
      tools: geminiTools.length > 0 ? (geminiTools as Array<Record<string, unknown>>) : undefined,
      estimatedTokens,
      cacheControlPoints: 1,
      metadata: {
        cacheKeyCandidate,
        staticPrefixTokens,
        dynamicSuffixTokens,
      },
    };
  }

  private static extractToolName(tool: Record<string, unknown>): string {
    if (typeof tool.name === 'string') {
      return tool.name;
    }
    const func = tool.function as Record<string, unknown> | undefined;
    if (func && typeof func.name === 'string') {
      return func.name;
    }
    return '';
  }

  private static deepSortObject(value: unknown): Record<string, unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return value as Record<string, unknown>;
    }

    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj).sort();
    const result: Record<string, unknown> = {};

    for (const key of sortedKeys) {
      const val = obj[key];
      if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
        result[key] = ZavorthPromptCacheOptimizer.deepSortObject(val);
      } else if (Array.isArray(val)) {
        result[key] = val.map((item) =>
          item !== null && typeof item === 'object' && !Array.isArray(item)
            ? ZavorthPromptCacheOptimizer.deepSortObject(item)
            : item
        );
      } else {
        result[key] = val;
      }
    }

    return result;
  }
}
