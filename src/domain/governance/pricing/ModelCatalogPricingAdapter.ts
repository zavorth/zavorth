/**
 * Token pricing over the model catalog.
 *
 * The catalog is the repository's price source: it is synced from the model
 * registry and carries the published rates for most models. A model the
 * catalog does not price is **unpriced** — the quote says so instead of
 * returning a zero that would read as "free".
 */

import fs from 'node:fs';
import { logger } from '../../../logger.js';
import {
  DynamicModelCatalogService,
  type ModelDefinition,
} from '../../providers/catalog/DynamicModelCatalogService.js';
import {
  readModelCatalogCacheHealth,
  type ModelCatalogCacheHealth,
} from '../../providers/catalog/modelCatalogCacheEnvelope.js';
import type {
  TokenPriceFreshness,
  TokenPriceQuote,
  TokenPricingDiagnostics,
  TokenPricingPort,
} from './TokenPricingPort.js';

export type ModelCatalogPriceLookup = (
  modelId: string,
  providerId?: string,
) => ModelDefinition | null;

export type ModelCatalogPricingAdapterOptions = {
  readonly lookup?: ModelCatalogPriceLookup;
  readonly readHealth?: () => ModelCatalogCacheHealth;
  readonly readUpdatedAt?: () => string | null;
};

function unpricedQuote(
  modelId: string,
  providerId: string | null,
  freshness: TokenPriceFreshness,
  detail?: string,
): TokenPriceQuote {
  return {
    status: 'unpriced',
    modelId,
    providerId,
    source: 'model-catalog',
    rates: null,
    updatedAt: null,
    free: false,
    freshness,
    ...(detail ? { detail } : {}),
  };
}

function isValidRate(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function defaultLookup(modelId: string, providerId?: string): ModelDefinition | null {
  return DynamicModelCatalogService.getModel(modelId, providerId);
}

function defaultCatalogPath(): string {
  return (
    DynamicModelCatalogService.getCachePaths().find((candidate) => fs.existsSync(candidate)) ??
    DynamicModelCatalogService.getCachePaths()[0] ??
    ''
  );
}

function defaultHealth(): ModelCatalogCacheHealth {
  const cachePath = defaultCatalogPath();
  return readModelCatalogCacheHealth(cachePath);
}

function defaultUpdatedAt(): string | null {
  const cachePath = defaultCatalogPath();
  try {
    return new Date(fs.statSync(cachePath).mtimeMs).toISOString();
  } catch {
    return null;
  }
}

export class ModelCatalogPricingAdapter implements TokenPricingPort {
  private readonly lookup: ModelCatalogPriceLookup;
  private readonly readHealth: () => ModelCatalogCacheHealth;
  private readonly readUpdatedAt: () => string | null;

  constructor(options: ModelCatalogPricingAdapterOptions = {}) {
    this.lookup = options.lookup ?? defaultLookup;
    this.readHealth = options.readHealth ?? defaultHealth;
    this.readUpdatedAt = options.readUpdatedAt ?? defaultUpdatedAt;
  }

  public quote(modelId: string, providerId?: string | null): TokenPriceQuote {
    const cleanModelId = modelId.trim();
    if (!cleanModelId) {
      return unpricedQuote('', providerId ?? null, 'unknown', 'The model id is empty.');
    }

    const health = this.readHealthSafely();
    const freshness = this.freshnessFromHealth(health);

    let model: ModelDefinition | null;
    try {
      model = this.lookup(cleanModelId, providerId ?? undefined);
    } catch (error) {
      logger.warn(`Token pricing could not read the model catalog for '${cleanModelId}'.`, error);
      return unpricedQuote(
        cleanModelId,
        providerId ?? null,
        freshness,
        'The model catalog could not be read.',
      );
    }

    const cost = model?.cost;
    if (!model || !cost || !isValidRate(cost.input) || !isValidRate(cost.output)) {
      return unpricedQuote(
        cleanModelId,
        providerId ?? null,
        freshness,
        model ? 'The model catalog has no valid price for this model.' : 'The model is not in the catalog.',
      );
    }

    const free = model.open_weights === true;
    const hasMeteredRate = cost.input > 0 || cost.output > 0;
    if (!free && !hasMeteredRate) {
      return unpricedQuote(
        cleanModelId,
        providerId ?? null,
        freshness,
        'The model catalog marks this model as unmetered.',
      );
    }

    return {
      status: 'priced',
      modelId: cleanModelId,
      providerId: model.providerId ?? providerId ?? null,
      source: 'model-catalog',
      rates: {
        inputUsdPerMillion: cost.input,
        outputUsdPerMillion: cost.output,
        cacheReadUsdPerMillion: isValidRate(cost.cache_read) ? cost.cache_read : null,
        cacheWriteUsdPerMillion: isValidRate(cost.cache_write) ? cost.cache_write : null,
        reasoningUsdPerMillion: isValidRate(cost.reasoning) ? cost.reasoning : null,
      },
      updatedAt: this.readUpdatedAtSafely(),
      free,
      freshness,
    };
  }

  public describe(): TokenPricingDiagnostics {
    const health = this.readHealthSafely();
    if (!health.exists) {
      return {
        status: 'unavailable',
        source: 'model-catalog',
        freshness: 'unknown',
        updatedAt: null,
        detail: 'The model catalog cache is missing.',
      };
    }
    if (!health.current) {
      return {
        status: 'degraded',
        source: 'model-catalog',
        freshness: 'stale',
        updatedAt: this.readUpdatedAtSafely(),
        detail: 'The model catalog cache uses an older format.',
      };
    }
    return {
      status: 'ready',
      source: 'model-catalog',
      freshness: 'fresh',
      updatedAt: this.readUpdatedAtSafely(),
    };
  }

  private readHealthSafely(): ModelCatalogCacheHealth {
    try {
      return this.readHealth();
    } catch (error) {
      logger.warn('Token pricing could not read the model catalog health.', error);
      return {
        cachePath: defaultCatalogPath(),
        exists: false,
        ageMs: null,
        version: null,
        current: false,
      };
    }
  }

  private readUpdatedAtSafely(): string | null {
    try {
      return this.readUpdatedAt();
    } catch (error) {
      logger.warn('Token pricing could not read the model catalog timestamp.', error);
      return null;
    }
  }

  private freshnessFromHealth(health: ModelCatalogCacheHealth): TokenPriceFreshness {
    if (!health.exists) return 'unknown';
    return health.current ? 'fresh' : 'stale';
  }
}
