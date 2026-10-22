/**
 * Dynamic Model Catalog Service.
 * Data-driven model registry loading schema definitions from cache files.
 * Falls back to a small built-in catalog of well-known providers.
 * Dynamically registers custom providers at runtime via registerProvider/registerModel.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { RemoteModelCatalogSyncService, type RemoteCatalogSyncOptions } from './RemoteModelCatalogSyncService.js';
import type { VisionBillingRule, PageGeometry } from '../../../../src/domain/providers/infrastructure/llm/compression/ImageTokenCostCalculator.js';
import type { ModelReasoningVariant } from './ModelReasoningVariantService.js';
import { ModelReasoningVariantService } from './ModelReasoningVariantService.js';

export interface ModelCost {
  input: number;
  output: number;
  cache_read?: number;
  cache_write?: number;
}

export interface ModelLimit {
  context: number;
  output: number;
}

export interface ReasoningOption {
  type: 'toggle' | 'effort';
  values?: string[];
}

export interface ModelDefinition {
  id: string;
  name: string;
  description?: string;
  family?: string;
  attachment?: boolean;
  reasoning?: boolean;
  reasoning_options?: ReasoningOption[];
  tool_call?: boolean;
  structured_output?: boolean;
  temperature?: boolean;
  open_weights?: boolean;
  supportsImageCompression?: boolean;
  visionBilling?: VisionBillingRule;
  pageGeometry?: PageGeometry;
  limit?: ModelLimit;
  cost?: ModelCost;
  providerId: string;
  providerName: string;
}

export interface ProviderDefinition {
  id: string;
  name: string;
  api?: string;
  env?: string[];
  npm?: string;
  doc?: string;
  models: Record<string, Omit<ModelDefinition, 'providerId' | 'providerName'>>;
}

/**
 * Empirical compression certifications — benchmark results, NOT a model catalog.
 * Each entry records which model ids passed the 30/30 dense-render benchmark and
 * their measured vision billing/geometry. Model availability comes exclusively
 * from the catalog cache; this table only annotates certified models found there.
 */
const COMPRESSION_CERTIFICATIONS: Record<
  string,
  Pick<ModelDefinition, 'supportsImageCompression'> & Partial<Pick<ModelDefinition, 'visionBilling' | 'pageGeometry'>>
> = {
  'claude-fable-5': {
    supportsImageCompression: true,
    visionBilling: {
      type: 'patch',
      patchSize: 28,
      longEdgeMax: 1568,
      tokenCap: 1568,
    },
    pageGeometry: {
      cols: 312,
      widthPx: 1568,
      heightPx: 728,
      linesPerPage: 90,
    },
  },
};

export class DynamicModelCatalogService {
  private static cachedProviders: Map<string, ProviderDefinition> | null = null;
  private static freshCatalogInFlight: Promise<{ status: string; providerCount: number; modelCount: number; error?: string }> | null = null;

  /**
   * Invalidates the in-memory catalog cache so the next loadCatalog() call
   * re-reads the on-disk cache file. Used after a remote catalog sync replaces
   * the cache file.
   */
  static invalidateCache(): void {
    this.cachedProviders = null;
  }

  /**
   * Resolves the path to the models.json cache file.
   */
  static getCachePaths(): string[] {
    const home = os.homedir();
    return [
      path.join(home, '.cache', 'zavorth', 'models.json'),
      path.join(home, '.config', 'zavorth', 'models.json'),
    ];
  }

  /**
   * Loads all provider and model definitions from local cache or fallback.
   */
  static loadCatalog(): Map<string, ProviderDefinition> {
    if (this.cachedProviders) {
      return this.cachedProviders;
    }

    const providersMap = new Map<string, ProviderDefinition>();

    // 1. Try loading from cache paths
    for (const filePath of this.getCachePaths()) {
      if (fs.existsSync(filePath)) {
        try {
          const raw = fs.readFileSync(filePath, 'utf-8');
          const data: unknown = JSON.parse(raw);
          const rawProviders: Record<string, unknown> =
            data && typeof data === 'object' && 'providers' in data && data.providers && typeof data.providers === 'object'
              ? (data.providers as Record<string, unknown>)
              : (data && typeof data === 'object' ? (data as Record<string, unknown>) : {});

          for (const [key, value] of Object.entries(rawProviders)) {
            if (value && typeof value === 'object' && 'models' in value && typeof (value as { models: unknown }).models === 'object') {
              providersMap.set(key.toLowerCase(), value as ProviderDefinition);
            }
          }
          if (providersMap.size > 0) {
            break;
          }
        } catch {
          // Graceful fallback to next path
        }
      }
    }

    // 2. Merge empirical compression certifications into cached models.
    for (const [modelId, certification] of Object.entries(COMPRESSION_CERTIFICATIONS)) {
      for (const provider of providersMap.values()) {
        if (!provider || !provider.models) continue;
        const matching = provider.models[modelId];
        if (!matching) continue;
        if (matching.supportsImageCompression === undefined) {
          matching.supportsImageCompression = certification.supportsImageCompression;
        }
        if (!matching.visionBilling && certification.visionBilling) {
          matching.visionBilling = certification.visionBilling;
        }
        if (!matching.pageGeometry && certification.pageGeometry) {
          matching.pageGeometry = certification.pageGeometry;
        }
      }
    }

    if (providersMap.size === 0) {
      throw new Error(
        'Model catalog is empty: no models.json cache found. ' +
        'Run the catalog sync command (zavorth catalog sync) to populate it. ' +
        'The catalog is the single source of truth for available models; ' +
        'no built-in model list exists by design (models churn monthly).',
      );
    }

    this.cachedProviders = providersMap;
    return this.cachedProviders;
  }

  /**
   * Ensures the on-disk catalog cache is present and fresh by syncing the
   * remote models.dev catalog when needed. Safe to call on every bootstrap:
   * a fresh cache short-circuits without network I/O and a failed sync keeps
   * any existing cache intact. Concurrent callers share one in-flight sync.
   */
  static ensureFreshCatalog(syncOptions?: RemoteCatalogSyncOptions): Promise<{ status: string; providerCount: number; modelCount: number; error?: string }> {
    if (this.freshCatalogInFlight) {
      return this.freshCatalogInFlight;
    }
    this.freshCatalogInFlight = (async () => {
      try {
        const sync = new RemoteModelCatalogSyncService({
          ...syncOptions,
          onCacheInvalidated: () => DynamicModelCatalogService.invalidateCache(),
        });
        const result = await sync.sync(syncOptions);
        return {
          status: result.status,
          providerCount: result.providerCount,
          modelCount: result.modelCount,
          error: result.error,
        };
      } finally {
        this.freshCatalogInFlight = null;
      }
    })();
    return this.freshCatalogInFlight;
  }

  /**
   * Returns all loaded providers.
   */
  static getAllProviders(): ProviderDefinition[] {
    return Array.from(this.loadCatalog().values());
  }

  /**
   * Returns a specific provider by ID.
   */
  static getProvider(providerId: string): ProviderDefinition | null {
    return this.loadCatalog().get(providerId.toLowerCase()) || null;
  }

  /**
   * Finds a model definition by ID across all providers or within a specific provider.
   */
  static getModel(modelId: string, providerId?: string): ModelDefinition | null {
    const catalog = this.loadCatalog();
    const cleanModelId = modelId.trim();

    if (providerId) {
      const provider = catalog.get(providerId.toLowerCase());
      if (provider?.models) {
        const found = provider.models[cleanModelId] || provider.models[cleanModelId.toLowerCase()];
        if (found) {
          return {
            ...found,
            providerId: provider.id,
            providerName: provider.name,
          };
        }
      }
    }

    for (const provider of catalog.values()) {
      if (provider.models) {
        for (const [key, m] of Object.entries(provider.models)) {
          if (key === cleanModelId || key.toLowerCase() === cleanModelId.toLowerCase() || m.id === cleanModelId) {
            return {
              ...m,
              providerId: provider.id,
              providerName: provider.name,
            };
          }
        }
      }
    }

    return null;
  }

  /**
   * Dynamically registers a new custom provider at runtime.
   */
  static registerProvider(provider: ProviderDefinition): void {
    const catalog = this.loadCatalog();
    catalog.set(provider.id.toLowerCase(), provider);
  }

  /**
   * Dynamically registers a new model under an existing or new provider.
   */
  static registerModel(providerId: string, model: ModelDefinition): void {
    const catalog = this.loadCatalog();
    const cleanProviderId = providerId.toLowerCase();
    let provider = catalog.get(cleanProviderId);

    if (!provider) {
      provider = {
        id: cleanProviderId,
        name: model.providerName || providerId,
        models: {},
      };
      catalog.set(cleanProviderId, provider);
    }

    provider.models[model.id] = {
      id: model.id,
      name: model.name || model.id,
      description: model.description,
      family: model.family,
      attachment: model.attachment,
      reasoning: model.reasoning,
      reasoning_options: model.reasoning_options,
      tool_call: model.tool_call,
      supportsImageCompression: model.supportsImageCompression,
      limit: model.limit,
      cost: model.cost,
    };
  }

  /**
   * Searches models matching a query.
   */
  static searchModels(query: string): ModelDefinition[] {
    const q = query.trim().toLowerCase();
    const results: ModelDefinition[] = [];
    const catalog = this.loadCatalog();

    for (const provider of catalog.values()) {
      if (provider.models) {
        for (const m of Object.values(provider.models)) {
          if (
            !q ||
            m.id.toLowerCase().includes(q) ||
            m.name.toLowerCase().includes(q) ||
            provider.name.toLowerCase().includes(q)
          ) {
            results.push({
              ...m,
              providerId: provider.id,
              providerName: provider.name,
            });
          }
        }
      }
    }

    return results;
  }

  static listProviders(_filter?: string): ProviderDefinition[] {
    return this.getAllProviders();
  }

  static findModel(modelId: string, providerId?: string): ModelDefinition | null {
    return this.getModel(modelId, providerId);
  }

  /**
   * Computes the reasoning-effort variants exposed by a model, resolving the
   * model definition from the catalog and delegating to the shared variant
   * computation rules.
   */
  static getModelVariants(modelId: string, providerId?: string): ModelReasoningVariant[] {
    const model = this.getModel(modelId, providerId);
    if (!model) {
      return [];
    }
    return new ModelReasoningVariantService().computeVariants({
      modelId: model.id,
      reasoning: model.reasoning,
      reasoningOptions: model.reasoning_options ?? null,
    });
  }

  /**
   * Returns a flat list of all models registered across all providers.
   */
  static getAllModels(): ModelDefinition[] {
    const models: ModelDefinition[] = [];
    for (const provider of this.loadCatalog().values()) {
      if (!provider || !provider.models) continue;
      for (const m of Object.values(provider.models)) {
        if (m && m.id) {
          models.push({
            ...m,
            providerId: provider.id,
            providerName: provider.name,
          });
        }
      }
    }
    return models;
  }

  /**
   * Returns token pricing rates for a given model if available.
   */
  static getModelCost(modelId: string, providerId?: string): ModelCost | null {
    const model = this.getModel(modelId, providerId);
    return model?.cost ?? null;
  }
}
