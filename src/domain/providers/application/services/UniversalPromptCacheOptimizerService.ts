import type {
  IPromptCacheStrategy,
  PromptCacheStrategyKind,
  PromptCacheTierPartition,
  OptimizedPromptCacheResult,
  PromptCacheCapabilityReport,
} from '../../domain/ports/IPromptCacheStrategy.js';
import { EphemeralBreakpointStrategy } from '../../infrastructure/adapters/cache/EphemeralBreakpointStrategy.js';
import { FrozenPrefixStrategy } from '../../infrastructure/adapters/cache/FrozenPrefixStrategy.js';
import { PassThroughStrategy } from '../../infrastructure/adapters/cache/PassThroughStrategy.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import { createHash } from 'node:crypto';
import { logger } from '../../../../logger.js';

export interface PromptCacheCostSavings {
  readonly prefixTokens: number;
  readonly dynamicTokens: number;
  readonly estimatedSavingsUsd: number;
  readonly cacheStrategy: string;
}

/**
 * Structured context the optimizer selects a strategy from. `protocol` is the
 * canonical wire protocol reported by the runtime route (shared contract
 * vocabulary, never a vendor name) and `supportsPromptCache` is the route's
 * structured prompt-caching capability.
 */
export interface PromptCacheOptimizeContext {
  readonly provider?: string;
  readonly modelId?: string;
  /** Canonical wire protocol from the resolved route (data-driven registry key). */
  readonly protocol?: string;
  /** Structured prompt-cache capability reported by the provider route. */
  readonly supportsPromptCache?: boolean;
}

/** Data-driven protocol -> strategy registry (the strategy "cacheMap"). */
export type PromptCacheProtocolStrategyRegistry = ReadonlyMap<string, PromptCacheStrategyKind>;

/**
 * Default registry: wire protocols with structured cache-control request APIs
 * map to the ephemeral breakpoint strategy; prefix-stable KV-cache protocols
 * map to the frozen prefix strategy. Protocols absent from the registry (and
 * providers without real cache support) resolve to pass-through. Keys are the
 * canonical `ProviderProtocol` values — no provider names, no vendor tweaks.
 */
export const DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY: PromptCacheProtocolStrategyRegistry = new Map([
  ['anthropic', 'ephemeral-breakpoint'],
  ['anthropic_compatible', 'ephemeral-breakpoint'],
  ['claude_native', 'ephemeral-breakpoint'],
  ['openai_compatible', 'frozen-prefix'],
  ['local_openai_compatible', 'frozen-prefix'],
  ['ollama_native', 'frozen-prefix'],
]);

export interface UniversalPromptCacheOptimizerOptions {
  /** Strategy candidates in priority order (first match wins). */
  readonly strategies?: IPromptCacheStrategy[];
  /** Overrides the data-driven protocol -> strategy registry. */
  readonly protocolStrategyRegistry?: PromptCacheProtocolStrategyRegistry;
}

/**
 * Universal Prompt Cache Optimizer Service.
 * Selects the optimal cache strategy from structured runtime capabilities via
 * a protocol-keyed registry (data-driven, provider-agnostic) and computes
 * financial and token efficiency metrics from catalog cost data. Annotates
 * only when the provider reports real cache support; everything else is a
 * strict pass-through.
 */
export class UniversalPromptCacheOptimizerService {
  private readonly strategies: IPromptCacheStrategy[] = [];
  private readonly protocolStrategyRegistry: PromptCacheProtocolStrategyRegistry;

  constructor(options?: UniversalPromptCacheOptimizerOptions) {
    if (options?.strategies && options.strategies.length > 0) {
      this.strategies.push(...options.strategies);
    } else {
      // Default priority order
      this.strategies.push(
        new EphemeralBreakpointStrategy(),
        new FrozenPrefixStrategy(),
        new PassThroughStrategy(),
      );
    }
    this.protocolStrategyRegistry = options?.protocolStrategyRegistry
      ?? DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY;
  }

  public registerStrategy(strategy: IPromptCacheStrategy): void {
    this.strategies.unshift(strategy);
  }

  public optimize(
    partition: PromptCacheTierPartition,
    context?: PromptCacheOptimizeContext,
  ): OptimizedPromptCacheResult {
    const provider = context?.provider || 'unknown';
    const modelId = context?.modelId;

    // Real cache support only: either the runtime route reports the
    // structured promptCaching capability, or the catalog prices cache reads
    // for this model. No provider-name guessing, no heuristics.
    let supportsPromptCache = context?.supportsPromptCache === true;
    if (!supportsPromptCache && modelId) {
      supportsPromptCache = this.catalogReportsCacheSupport(modelId, provider);
    }

    // Data-driven strategy resolution: registry lookup on the structured
    // protocol key, only when real cache support was reported.
    const cacheStrategy = supportsPromptCache
      ? this.protocolStrategyRegistry.get(String(context?.protocol || '').trim().toLowerCase())
      : undefined;

    const capabilityReport: PromptCacheCapabilityReport = {
      supportsPromptCache,
      ...(cacheStrategy ? { cacheStrategy } : {}),
      provider,
    };

    const matchedStrategy = this.strategies.find((strat) =>
      strat.supports(capabilityReport),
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
      const modelMeta = this.lookupModelMeta(modelId, provider);
      if (modelMeta?.cost?.input) {
        promptTokenCostPerMillion = modelMeta.cost.input;
        if (modelMeta.cost.cache_read !== undefined && modelMeta.cost.input > 0) {
          cacheDiscountFactor = (modelMeta.cost.input - modelMeta.cost.cache_read) / modelMeta.cost.input;
        }
      }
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

  private catalogReportsCacheSupport(modelId: string, provider: string): boolean {
    const modelMeta = this.lookupModelMeta(modelId, provider);
    return modelMeta?.cost?.cache_read !== undefined;
  }

  private lookupModelMeta(
    modelId: string,
    provider: string,
  ): { cost?: { input?: number; cache_read?: number } } | null {
    try {
      return DynamicModelCatalogService.getModel(modelId, provider);
    } catch (error: unknown) {
      // The catalog is an optimization input, never a hard dependency: a
      // missing/failed catalog degrades to pass-through, loudly.
      logger.warn('[UniversalPromptCacheOptimizer] Model catalog lookup failed; assuming no cache support', {
        modelId,
        provider,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }
}

export type PromptCacheSourceKind =
  | 'chat'
  | 'desktop'
  | 'cli'
  | 'messaging'
  | 'subagent'
  | 'cron'
  | 'webhook'
  | 'batch'
  | 'oneshot';

export type PromptCacheTtlWindow = '5m' | '1h';

const MACHINE_PACED_SOURCES: ReadonlySet<PromptCacheSourceKind> = new Set([
  'subagent',
  'cron',
  'webhook',
  'batch',
  'oneshot',
]);

/**
 * Resolves automatic prompt-cache TTL by execution cadence:
 * 5m for automated/machine-paced runs (avoiding write-cost waste),
 * 1h for interactive human-paced conversations.
 */
export function resolveAutoPromptCacheTtl(source: PromptCacheSourceKind): PromptCacheTtlWindow {
  return MACHINE_PACED_SOURCES.has(source) ? '5m' : '1h';
}

/**
 * Skips prompt-cache write markers on single-turn tool-less requests (titles,
 * summaries) that have zero chance of a subsequent cache readback.
 */
export function isOneShotPromptRequest(input: {
  readonly messageCount: number;
  readonly hasTools: boolean;
}): boolean {
  return input.messageCount <= 1 && !input.hasTools;
}

export interface PromptPrefixSegments {
  readonly model: string;
  readonly tools: string;
  readonly system: string;
  readonly messages: readonly string[];
}

export interface PromptPrefixDivergenceResult {
  readonly diverged: boolean;
  readonly divergedAt: 'model' | 'tools' | 'system' | `message:${number}` | null;
  readonly matchedMessageCount: number;
}

function digestSegment(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

/**
 * Compares logical prompt-prefix blocks between consecutive requests to pinpoint
 * the exact boundary where a cold cache read diverged.
 */
export function detectPromptPrefixDivergence(
  previous: PromptPrefixSegments,
  next: PromptPrefixSegments,
): PromptPrefixDivergenceResult {
  if (digestSegment(previous.model) !== digestSegment(next.model)) {
    return { diverged: true, divergedAt: 'model', matchedMessageCount: 0 };
  }
  if (digestSegment(previous.tools) !== digestSegment(next.tools)) {
    return { diverged: true, divergedAt: 'tools', matchedMessageCount: 0 };
  }
  if (digestSegment(previous.system) !== digestSegment(next.system)) {
    return { diverged: true, divergedAt: 'system', matchedMessageCount: 0 };
  }

  const sharedLength = Math.min(previous.messages.length, next.messages.length);
  for (let i = 0; i < sharedLength; i += 1) {
    if (digestSegment(previous.messages[i] ?? '') !== digestSegment(next.messages[i] ?? '')) {
      return { diverged: true, divergedAt: `message:${i}`, matchedMessageCount: i };
    }
  }

  return { diverged: false, divergedAt: null, matchedMessageCount: sharedLength };
}
