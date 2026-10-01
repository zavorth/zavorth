import type {
  IPromptCacheStrategy,
  PromptCacheTierPartition,
  OptimizedPromptCacheResult,
} from '../../domain/ports/IPromptCacheStrategy.js';
import { EphemeralBreakpointStrategy } from '../../infrastructure/adapters/cache/EphemeralBreakpointStrategy.js';
import { FrozenPrefixStrategy } from '../../infrastructure/adapters/cache/FrozenPrefixStrategy.js';
import { PassThroughStrategy } from '../../infrastructure/adapters/cache/PassThroughStrategy.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';

export interface PromptCacheCostSavings {
  readonly prefixTokens: number;
  readonly dynamicTokens: number;
  readonly estimatedSavingsUsd: number;
  readonly cacheStrategy: string;
}

/**
 * Universal Prompt Cache Optimizer Service.
 * Selects the optimal cache strategy based on runtime model capabilities and
 * computes financial and token efficiency metrics dynamically.
 */
export class UniversalPromptCacheOptimizerService {
  private readonly strategies: IPromptCacheStrategy[] = [];

  constructor(customStrategies?: IPromptCacheStrategy[]) {
    if (customStrategies && customStrategies.length > 0) {
      this.strategies.push(...customStrategies);
    } else {
      // Default priority order
      this.strategies.push(
        new EphemeralBreakpointStrategy(),
        new FrozenPrefixStrategy(),
        new PassThroughStrategy(),
      );
    }
  }

  public registerStrategy(strategy: IPromptCacheStrategy): void {
    this.strategies.unshift(strategy);
  }

  public optimize(
    partition: PromptCacheTierPartition,
    context?: { provider?: string; modelId?: string },
  ): OptimizedPromptCacheResult {
    const provider = context?.provider || 'unknown';
    const modelId = context?.modelId;

    let supportsPromptCache = false;
    let cacheStrategy: string | undefined;

    if (modelId) {
      const modelMeta = DynamicModelCatalogService.getModel(modelId, provider);
      if (modelMeta) {
        supportsPromptCache = Boolean(
          modelMeta.cost?.cache_read !== undefined ||
            (modelMeta.limit?.context && modelMeta.limit.context >= 32000),
        );
        if (modelMeta.cost?.cache_read !== undefined) {
          cacheStrategy = provider.toLowerCase() === 'anthropic' ? 'ephemeral-breakpoint' : 'frozen-prefix';
        }
      }
    }

    const matchedStrategy = this.strategies.find((strat) =>
      strat.supports({
        provider,
        supportsPromptCache,
        cacheStrategy,
      }),
    ) || new PassThroughStrategy();

    return matchedStrategy.optimize(partition);
  }

  public calculateSavings(
    result: OptimizedPromptCacheResult,
    context?: { provider?: string; modelId?: string },
  ): PromptCacheCostSavings {
    const provider = context?.provider || 'unknown';
    const modelId = context?.modelId;

    let promptTokenCostPerMillion = 3.0; // Default $3 / 1M tokens
    let cacheDiscountFactor = 0.5; // Default 50% discount on cache hits

    if (modelId) {
      const modelMeta = DynamicModelCatalogService.getModel(modelId, provider);
      if (modelMeta?.cost?.input) {
        promptTokenCostPerMillion = modelMeta.cost.input;
        if (modelMeta.cost.cache_read !== undefined && modelMeta.cost.input > 0) {
          cacheDiscountFactor = (modelMeta.cost.input - modelMeta.cost.cache_read) / modelMeta.cost.input;
        }
      }
    } else if (provider.toLowerCase() === 'anthropic') {
      cacheDiscountFactor = 0.9; // Anthropic standard ~90% cache read discount
    }

    const savedPerToken = (promptTokenCostPerMillion * cacheDiscountFactor) / 1_000_000;
    const estimatedSavingsUsd = Number((result.estimatedPrefixTokens * savedPerToken).toFixed(6));

    return {
      prefixTokens: result.estimatedPrefixTokens,
      dynamicTokens: result.estimatedDynamicTokens,
      estimatedSavingsUsd,
      cacheStrategy: result.strategyKind,
    };
  }
}
