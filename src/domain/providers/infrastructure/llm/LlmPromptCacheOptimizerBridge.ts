import type { ChatMessage, ToolDefinition } from '../../domain/ports/ILanguageModelProvider.js';
import type {
  OptimizedPromptCacheResult,
  PromptCacheTierPartition,
} from '../../../../domain/providers/domain/ports/IPromptCacheStrategy.js';
import type { UniversalPromptCacheOptimizerService } from '../../../../domain/providers/application/services/UniversalPromptCacheOptimizerService.js';
import type { RuntimeRouteResolver } from './RuntimeRouteResolver.js';
import { logger } from '../../../../logger.js';

export interface PromptCacheOptimizationResult {
  messages: ChatMessage[];
  tools: ToolDefinition[] | undefined;
  metadata?: Record<string, unknown>;
}

export function buildPromptCacheTierPartition(
  messages: ChatMessage[],
  tools: ToolDefinition[] | undefined,
): PromptCacheTierPartition {
  const leadingSystemContents: string[] = [];
  let cursor = 0;
  while (cursor < messages.length && messages[cursor].role === 'system') {
    leadingSystemContents.push(String(messages[cursor].content || ''));
    cursor += 1;
  }
  const conversation = messages.slice(cursor);
  const ephemeralTurn = conversation.length > 0 ? conversation[conversation.length - 1] : undefined;
  const conversationHistory = conversation.length > 1 ? conversation.slice(0, -1) : [];
  return {
    tierA_systemInstruction: leadingSystemContents.join('\n\n'),
    ...(tools ? { tierB_canonicalTools: tools } : {}),
    ...(conversationHistory.length > 0 ? { tierD_conversationHistory: conversationHistory } : {}),
    ...(ephemeralTurn ? { tierE_ephemeralTurn: ephemeralTurn } : {}),
  };
}

export function resolvePromptCacheContext(
  routeResolver: RuntimeRouteResolver,
  providerName: string,
  modelName: string | null,
  errorMessage: (error: unknown) => string,
): {
  provider: string;
  modelId?: string;
  protocol?: string;
  supportsPromptCache?: boolean;
} {
  try {
    const route = routeResolver.resolve({
      ...(providerName ? { providerName } : {}),
      ...(modelName ? { modelName } : {}),
    });
    return {
      provider: providerName,
      ...(modelName ? { modelId: modelName } : {}),
      protocol: route.protocol,
      supportsPromptCache: route.capabilities.promptCaching === true,
    };
  } catch (error: unknown) {
    logger.warn('[Llm Runtime] Prompt cache route resolution failed; pass-through selected', {
      providerName,
      modelName,
      error: errorMessage(error),
    });
    return {
      provider: providerName,
      ...(modelName ? { modelId: modelName } : {}),
      supportsPromptCache: false,
    };
  }
}

export function optimizePromptCacheForProvider(
  promptCacheOptimizer: UniversalPromptCacheOptimizerService,
  routeResolver: RuntimeRouteResolver,
  messages: ChatMessage[],
  tools: ToolDefinition[] | undefined,
  providerName: string,
  modelName: string | null,
  errorMessage: (error: unknown) => string,
): PromptCacheOptimizationResult {
  const partition = buildPromptCacheTierPartition(messages, tools);
  const context = resolvePromptCacheContext(routeResolver, providerName, modelName, errorMessage);
  let optimized: OptimizedPromptCacheResult;
  try {
    optimized = promptCacheOptimizer.optimize(partition, context);
  } catch (error: unknown) {
    logger.warn('[Llm Runtime] Prompt cache optimization failed; sending unoptimized prompt', {
      providerName,
      modelName,
      error: errorMessage(error),
    });
    return { messages, tools };
  }
  if (optimized.strategyKind === 'pass-through') {
    return { messages, tools };
  }
  const savings = promptCacheOptimizer.calculateSavings(optimized, {
    provider: providerName,
    ...(modelName ? { modelId: modelName } : {}),
  });
  logger.info('[Llm Runtime] Prompt cache strategy applied', {
    providerName,
    modelName,
    strategy: optimized.strategyKind,
    cacheControlPoints: optimized.cacheControlPoints,
    estimatedSavingsUsd: savings.estimatedSavingsUsd,
  });
  return {
    messages: optimized.messages,
    tools: optimized.tools,
    metadata: {
      promptCache: {
        strategy: optimized.strategyKind,
        cacheControlPoints: optimized.cacheControlPoints,
        prefixTokens: optimized.estimatedPrefixTokens,
        dynamicTokens: optimized.estimatedDynamicTokens,
        estimatedSavingsUsd: savings.estimatedSavingsUsd,
        ...(optimized.cacheKeyCandidate ? { cacheKeyCandidate: optimized.cacheKeyCandidate } : {}),
      },
    },
  };
}
