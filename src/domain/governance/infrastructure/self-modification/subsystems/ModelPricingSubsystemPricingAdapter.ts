/**
 * Token pricing over the pricing subsystem.
 *
 * `ModelPricingSubsystem` is the repository's governed price source: it
 * holds the operator's overrides (persisted as JSON, editable by the agent
 * through the self-configuration tooling) and falls back to the model
 * catalog. This adapter turns it into the domain's pricing port, so every
 * consumer — the cost estimator and the session engine — asks the same
 * subsystem instead of keeping a second price table.
 */

import type {
  TokenPriceFreshness,
  TokenPriceQuote,
  TokenPricingDiagnostics,
  TokenPricingPort,
} from '../../../../governance/pricing/TokenPricingPort.js';
import { ModelCatalogPricingAdapter } from '../../../../governance/pricing/ModelCatalogPricingAdapter.js';
import type { ModelPricingSubsystem } from './ModelPricingSubsystem.js';

export class ModelPricingSubsystemPricingAdapter implements TokenPricingPort {
  constructor(
    private readonly subsystem: ModelPricingSubsystem,
    private readonly fallback: TokenPricingPort = new ModelCatalogPricingAdapter(),
  ) {}

  public quote(modelId: string, providerId?: string | null): TokenPriceQuote {
    const cleanModelId = modelId.trim();
    if (!cleanModelId) {
      return {
        status: 'unpriced',
        modelId: '',
        providerId: providerId ?? null,
        source: 'pricing-subsystem',
        rates: null,
        updatedAt: null,
        free: false,
        freshness: 'unknown',
        detail: 'The model id is empty.',
      };
    }

    const record = this.subsystem.getOverride(providerId ?? '', cleanModelId);
    if (!record) {
      const fallbackQuote = this.fallback.quote(cleanModelId, providerId);
      return {
        ...fallbackQuote,
        freshness: this.combinedFreshness(fallbackQuote.freshness),
      };
    }

    const fallbackQuote = this.fallback.quote(cleanModelId, record.providerId);
    return {
      status: 'priced',
      modelId: record.modelId,
      providerId: record.providerId,
      source: record.source,
      rates: {
        inputUsdPerMillion: record.rates.inputPerMillionUsd,
        outputUsdPerMillion: record.rates.outputPerMillionUsd,
        cacheReadUsdPerMillion: record.rates.cacheReadPerMillionUsd ?? null,
        cacheWriteUsdPerMillion: record.rates.cacheWritePerMillionUsd ?? null,
        reasoningUsdPerMillion: null,
      },
      updatedAt: record.updatedAt,
      free: fallbackQuote.free,
      freshness: this.combinedFreshness('fresh'),
    };
  }

  public describe(): TokenPricingDiagnostics {
    const persistence = this.subsystem.getPersistenceState();
    const fallback = this.fallback.describe?.();
    if (persistence.status === 'stale') {
      return {
        status: 'degraded',
        source: 'pricing-subsystem',
        freshness: 'stale',
        updatedAt: persistence.lastValidAt,
        detail: persistence.error ?? 'The persisted pricing overrides are stale.',
      };
    }
    if (!fallback) {
      return {
        status: 'ready',
        source: 'pricing-subsystem',
        freshness: 'fresh',
        updatedAt: persistence.lastValidAt,
      };
    }
    if (fallback.status === 'unavailable' && this.subsystem.listOverrides().length === 0) {
      return fallback;
    }
    return {
      ...fallback,
      status: fallback.status === 'degraded' ? 'degraded' : 'ready',
      source: 'pricing-subsystem',
      freshness: this.combinedFreshness(fallback.freshness),
    };
  }

  private combinedFreshness(fallbackFreshness: TokenPriceFreshness): TokenPriceFreshness {
    const persistence = this.subsystem.getPersistenceState();
    if (persistence.status === 'stale') return 'stale';
    if (persistence.status === 'empty') return fallbackFreshness;
    return 'fresh';
  }
}
