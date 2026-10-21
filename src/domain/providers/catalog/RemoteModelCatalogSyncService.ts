/**
 * Model catalog synchronization service.
 *
 * Keeps the local catalog cache current without hardcoding where the catalog
 * comes from. The service owns three policies and nothing else:
 *
 *   1. freshness — a cache is usable while it is recent AND written in the
 *      current format version, so a format change refreshes itself;
 *   2. retrieval — the catalog comes from an injected `ModelCatalogSource`,
 *      so the source can be swapped without touching this flow;
 *   3. durability — a failed refresh keeps the cache that is already on disk.
 *
 * The remote implementation lives in the infrastructure layer
 * (`RemoteModelCatalogSource`); this class never performs I/O of its own
 * beyond the cache file it owns.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../../logger.js';
import { DynamicModelCatalogService, type ProviderDefinition } from './DynamicModelCatalogService.js';
import type { ModelCatalogSource } from './ModelCatalogSource.js';
import {
  isCurrentModelCatalogCache,
  writeModelCatalogCache,
} from './modelCatalogCacheEnvelope.js';

/**
 * Refresh cadence. The catalog document is several megabytes and the origin
 * ignores conditional requests, so re-reading it on every bootstrap would
 * spend bandwidth for no new data. Six hours keeps a business day of model
 * releases inside one refresh cycle.
 */
export const CATALOG_FRESHNESS_MS = 6 * 60 * 60 * 1000;

export type RemoteCatalogSyncResult = {
  status: 'synced' | 'fresh' | 'failed';
  providerCount: number;
  modelCount: number;
  durationMs: number;
  error?: string;
  cachePath?: string;
};

export type RemoteCatalogSyncOptions = {
  /** Catalog source; the caller owns the choice of implementation. */
  source?: ModelCatalogSource;
  /** Cache file location; defaults to the user cache directory. */
  cachePath?: string;
  /** Freshness window in milliseconds; defaults to `CATALOG_FRESHNESS_MS`. */
  freshnessWindowMs?: number;
  now?: () => number;
};

export type RemoteCatalogSyncRequest = {
  /** Ignore the freshness window and read the catalog again. */
  force?: boolean;
};

export class RemoteModelCatalogSyncService {
  private readonly source?: ModelCatalogSource;
  private readonly now: () => number;
  private readonly cachePathOverride?: string;
  private readonly freshnessWindowMs: number;

  constructor(options: RemoteCatalogSyncOptions = {}) {
    this.source = options.source;
    this.now = options.now ?? Date.now;
    this.cachePathOverride = options.cachePath;
    this.freshnessWindowMs = options.freshnessWindowMs ?? CATALOG_FRESHNESS_MS;
  }

  public getCachePath(): string {
    return this.cachePathOverride ?? path.join(os.homedir(), '.cache', 'zavorth', 'models.json');
  }

  /**
   * Refreshes the cache when it is stale, and reports what happened.
   * Never throws: a failed refresh keeps the cache that is already on disk.
   */
  public async sync(request: RemoteCatalogSyncRequest = {}): Promise<RemoteCatalogSyncResult> {
    const startedAt = this.now();
    const cachePath = this.getCachePath();
    const force = request.force ?? false;

    if (!force && this.isCacheFresh(cachePath)) {
      return {
        status: 'fresh',
        providerCount: 0,
        modelCount: 0,
        durationMs: this.now() - startedAt,
        cachePath,
      };
    }

    const source = this.source ?? (await this.createDefaultSource());
    if (!source) {
      return {
        status: 'failed',
        providerCount: 0,
        modelCount: 0,
        durationMs: this.now() - startedAt,
        error: 'No model catalog source is configured',
        cachePath,
      };
    }

    try {
      const snapshot = await source.fetchCatalog();
      this.writeCache(cachePath, snapshot.providers);

      logger.info('[RemoteModelCatalogSync] Catalog synced.', {
        source: source.id,
        providers: snapshot.providers.size,
        models: snapshot.modelCount,
        cachePath,
      });

      return {
        status: 'synced',
        providerCount: snapshot.providers.size,
        modelCount: snapshot.modelCount,
        durationMs: this.now() - startedAt,
        cachePath,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('[RemoteModelCatalogSync] Sync failed; keeping existing cache.', {
        source: source.id,
        error: message,
      });
      return {
        status: 'failed',
        providerCount: 0,
        modelCount: 0,
        durationMs: this.now() - startedAt,
        error: message,
        cachePath,
      };
    }
  }

  /** Default source: the open models.dev catalog over HTTP. */
  private async createDefaultSource(): Promise<ModelCatalogSource | null> {
    try {
      const { RemoteModelCatalogSource } = await import(
        '../infrastructure/catalog/RemoteModelCatalogSource.js'
      );
      return new RemoteModelCatalogSource();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('[RemoteModelCatalogSync] Default catalog source unavailable.', { error: message });
      return null;
    }
  }

  private isCacheFresh(cachePath: string): boolean {
    try {
      const stats = fs.statSync(cachePath);
      if (this.now() - stats.mtimeMs >= this.freshnessWindowMs) {
        return false;
      }
      // A recent cache written in an older format is still stale: the format
      // version is what decides whether the cache carries the capabilities
      // this runtime knows about.
      return isCurrentModelCatalogCache(fs.readFileSync(cachePath, 'utf-8'));
    } catch {
      return false;
    }
  }

  private writeCache(cachePath: string, providers: Map<string, ProviderDefinition>): void {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    const payload: Record<string, ProviderDefinition> = {};
    for (const [id, definition] of providers) {
      payload[id] = definition;
    }
    fs.writeFileSync(cachePath, writeModelCatalogCache(payload), 'utf8');
    DynamicModelCatalogService.invalidateCache();
  }
}
