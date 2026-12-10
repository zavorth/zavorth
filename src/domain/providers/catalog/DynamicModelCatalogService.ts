/**
 * Dynamic Model Catalog Service.
 * Data-driven model registry loading schema definitions from cache files.
 * Falls back to a small built-in catalog of well-known providers.
 * Dynamically registers custom providers at runtime via registerProvider/registerModel.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import type { VisionBillingRule, PageGeometry } from '../../../../src/domain/providers/infrastructure/llm/compression/ImageTokenCostCalculator.js';
import type { ModelReasoningVariant } from './ModelReasoningVariantService.js';
import { ModelReasoningVariantService } from './ModelReasoningVariantService.js';
import { readModelCatalogCache } from './modelCatalogCacheEnvelope.js';
import type { ModelCatalogSource } from './ModelCatalogSource.js';
import { logger } from '../../../logger.js';

export interface ModelCost {
  input: number;
  output: number;
  cache_read?: number;
  cache_write?: number;
  /** Price of a reasoning token, when the origin prices it separately. */
  reasoning?: number;
}

export interface ModelLimit {
  context: number;
  output: number;
  /** Maximum input tokens, when the origin states it separately. */
  input?: number;
}

export interface ModelModalities {
  input?: string[];
  output?: string[];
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
  modalities?: ModelModalities;
  /** Knowledge cutoff date, when the origin states it. */
  knowledge?: string;
  /** Lifecycle status of the model (preview, stable, deprecated...). */
  status?: string;
  /** Field that carries the interleaved reasoning content, when the origin uses one. */
  interleaved_field?: string;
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
   * Lookup-safe accessor. Returns null when no catalog cache is available.
   *
   * Enrichment callers (cost, capabilities, media negotiation, pickers,
   * routing) must degrade: an absent cache is the normal state of a fresh
   * install and of CI, never a reason to break provider resolution or boot.
   * Explicit catalog sync/doctor flows keep using `loadCatalog()` so a real
   * absence is still reported where it matters.
   */
  static tryLoadCatalog(): Map<string, ProviderDefinition> | null {
    try {
      return this.loadCatalog();
    } catch {
      return null;
    }
  }

  /**
   * Map used by registration paths: onboarding a custom provider must work
   * even before any catalog cache exists.
   */
  private static loadCatalogForMutation(): Map<string, ProviderDefinition> {
    const catalog = this.tryLoadCatalog();
    if (catalog) return catalog;
    if (!this.cachedProviders) {
      this.cachedProviders = new Map();
    }
    return this.cachedProviders;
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
          const { providers } = readModelCatalogCache(raw);
          for (const [key, value] of Object.entries(providers)) {
            providersMap.set(key.toLowerCase(), value as ProviderDefinition);
          }
          if (providersMap.size > 0) {
            break;
          }
        } catch (error) { logger.debug('Graceful fallback to next path', error); }
      }
    }

    // 2. Merge empirical compression certifications into cached models.
    //    These are benchmark results (30/30 dense-render test), not a model catalog:
    //    they certify capability/billing for specific model ids and must survive
    //    regardless of catalog churn.
    for (const [modelId, certification] of Object.entries(COMPRESSION_CERTIFICATIONS)) {
      for (const provider of providersMap.values()) {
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
   * catalog source when needed. Safe to call on every bootstrap: a fresh
   * cache short-circuits without network I/O and a failed sync keeps any
   * existing cache intact. Concurrent callers share one in-flight sync.
   *
   * `force` bypasses the freshness window, so an explicit refresh request
   * really reads the catalog instead of reporting the cache it already had.
   * A forced refresh waits for a running background sync to settle first, so
   * the cache file is never written twice at the same time, and then holds
   * the in-flight slot itself, so a concurrent caller joins it instead of
   * opening a second download.
   *
   * The source is injected by the caller: the domain never decides where the
   * catalog comes from.
   */
  static ensureFreshCatalog(
    options: { force?: boolean; source: ModelCatalogSource; cachePath?: string },
  ): Promise<{ status: string; providerCount: number; modelCount: number; error?: string }> {
    if (options.force) {
      const pending = this.freshCatalogInFlight;
      const settled = pending ? pending.then(() => undefined, () => undefined) : Promise.resolve();
      return settled.then(() => this.runExclusiveCatalogSync(options.source, true, options.cachePath));
    }
    if (this.freshCatalogInFlight) {
      return this.freshCatalogInFlight;
    }
    return this.runExclusiveCatalogSync(options.source, false, options.cachePath);
  }

  /** Runs one sync while holding the in-flight slot, so callers coalesce. */
  private static runExclusiveCatalogSync(
    source: ModelCatalogSource,
    force: boolean,
    cachePath?: string,
  ): Promise<{ status: string; providerCount: number; modelCount: number; error?: string }> {
    const inFlight = this.runCatalogSync(source, force, cachePath);
    this.freshCatalogInFlight = inFlight;
    const releaseSlot = (): void => {
      if (this.freshCatalogInFlight === inFlight) {
        this.freshCatalogInFlight = null;
      }
    };
    inFlight.then(releaseSlot, releaseSlot);
    return inFlight;
  }

  /** Runs one synchronization and reports its outcome; never throws. */
  private static async runCatalogSync(
    source: ModelCatalogSource,
    force: boolean,
    cachePath?: string,
  ): Promise<{ status: string; providerCount: number; modelCount: number; error?: string }> {
    try {
      const { RemoteModelCatalogSyncService } = await import('./RemoteModelCatalogSyncService.js');
      const sync = new RemoteModelCatalogSyncService({ source, cachePath });
      const result = await sync.sync({ force });
      return {
        status: result.status,
        providerCount: result.providerCount,
        modelCount: result.modelCount,
        error: result.error,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        status: 'failed',
        providerCount: 0,
        modelCount: 0,
        error: message,
      };
    }
  }

  /**
   * Returns all loaded providers.
   */
  static getAllProviders(): ProviderDefinition[] {
    return Array.from(this.tryLoadCatalog()?.values() ?? []);
  }

  /**
   * Returns a specific provider by ID.
   */
  static getProvider(providerId: string): ProviderDefinition | null {
    return this.tryLoadCatalog()?.get(providerId.toLowerCase()) || null;
  }

  /**
   * Finds a model definition by ID across all providers or within a specific provider.
   */
  static getModel(modelId: string, providerId?: string): ModelDefinition | null {
    const catalog = this.tryLoadCatalog();
    if (!catalog) return null;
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
    const catalog = this.loadCatalogForMutation();
    catalog.set(provider.id.toLowerCase(), provider);
  }

  /**
   * Dynamically registers a new model under an existing or new provider.
   */
  static registerModel(providerId: string, model: ModelDefinition): void {
    const catalog = this.loadCatalogForMutation();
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
      structured_output: model.structured_output,
      temperature: model.temperature,
      open_weights: model.open_weights,
      supportsImageCompression: model.supportsImageCompression,
      modalities: model.modalities,
      limit: model.limit,
      cost: model.cost,
    };
  }

  /**
   * Searches models matching a query.
   */
  /**
   * Merges pricing into a model without replacing its capabilities.
   *
   * Governed pricing updates must not erase descriptions, modalities,
   * reasoning flags or limits. When the model already exists, only the cost
   * (and an explicitly supplied context limit) changes.
   */
  public static setModelCost(
    providerId: string,
    modelId: string,
    cost: ModelCost,
    contextWindowTokens?: number,
  ): void {
    const catalog = this.loadCatalog();
    const cleanProviderId = providerId.trim().toLowerCase();
    const cleanModelId = modelId.trim();
    if (!cleanProviderId || !cleanModelId) {
      throw new Error('A provider id and model id are required to set a model price.');
    }

    let provider = catalog.get(cleanProviderId);
    if (!provider) {
      provider = {
        id: cleanProviderId,
        name: providerId,
        models: {},
      };
      catalog.set(cleanProviderId, provider);
    }

    const matchingKey = Object.keys(provider.models).find(
      (key) => key === cleanModelId || key.toLowerCase() === cleanModelId.toLowerCase(),
    );
    const existing = matchingKey ? provider.models[matchingKey] : undefined;
    const key = matchingKey ?? cleanModelId;
    const mergedLimit = contextWindowTokens
      ? {
          context: contextWindowTokens,
          output: existing?.limit?.output ?? Math.min(contextWindowTokens, 16384),
          ...(existing?.limit?.input !== undefined ? { input: existing.limit.input } : {}),
        }
      : existing?.limit;

    provider.models[key] = {
      ...(existing ?? {
        id: cleanModelId,
        name: cleanModelId,
      }),
      cost: { ...cost },
      ...(mergedLimit ? { limit: mergedLimit } : {}),
    };
  }

  static getAllModels(): ModelDefinition[] {
    return this.searchModels('');
  }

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
}
