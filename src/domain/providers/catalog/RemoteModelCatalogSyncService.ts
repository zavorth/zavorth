/**
 * Remote model catalog synchronization service.
 *
 * Syncs the open-source models.dev catalog into the local
 * DynamicModelCatalogService cache. This keeps provider definitions, model
 * metadata, pricing, and capabilities current without hardcoding provider
 * lists in source code.
 *
 * Sync cadence: catalog data is considered fresh for CATALOG_FRESHNESS_MS.
 * A sync only hits the network when the local cache is stale or missing.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { logger } from '../../../logger.js';
import { DynamicModelCatalogService, type ProviderDefinition, type ModelModalities } from './DynamicModelCatalogService.js';

export const REMOTE_MODEL_CATALOG_URL = 'https://models.dev/api.json';
const CATALOG_FRESHNESS_MS = 60 * 60 * 1000;

export type RemoteCatalogSyncResult = {
  status: 'synced' | 'fresh' | 'failed';
  providerCount: number;
  modelCount: number;
  durationMs: number;
  error?: string;
  cachePath?: string;
};

export type RemoteCatalogSyncOptions = {
  url?: string;
  fetchImpl?: typeof fetch;
  force?: boolean;
  now?: () => number;
  cachePath?: string;
};

type RemoteModelPayload = {
  id?: string;
  name?: string;
  description?: string;
  family?: string;
  attachment?: boolean;
  reasoning?: boolean;
  reasoning_options?: DynamicModelCatalogService extends never ? never : ProviderDefinition['models'][string]['reasoning_options'];
  tool_call?: boolean;
  temperature?: boolean;
  release_date?: string;
  last_updated?: string;
  modalities?: ModelModalities;
  open_weights?: boolean;
  limit?: { context?: number; output?: number };
  cost?: { input?: number; output?: number; cache_read?: number; cache_write?: number };
};

type RemoteProviderPayload = {
  id?: string;
  name?: string;
  env?: string[];
  npm?: string;
  api?: string;
  doc?: string;
  models?: Record<string, RemoteModelPayload>;
};

type RemoteCatalogPayload = Record<string, RemoteProviderPayload>;

function toProviderDefinition(id: string, payload: RemoteProviderPayload): ProviderDefinition | null {
  const models: ProviderDefinition['models'] = {};
  for (const [modelId, raw] of Object.entries(payload.models ?? {})) {
    const resolvedId = String(raw.id ?? modelId).trim();
    if (!resolvedId) continue;
    models[modelId] = {
      id: resolvedId,
      name: String(raw.name ?? resolvedId),
      description: raw.description,
      family: raw.family,
      attachment: raw.attachment,
      reasoning: raw.reasoning,
      reasoning_options: raw.reasoning_options,
      tool_call: raw.tool_call,
      temperature: raw.temperature,
      open_weights: raw.open_weights,
      modalities: raw.modalities?.input !== undefined || raw.modalities?.output !== undefined
        ? { input: raw.modalities?.input ?? [], output: raw.modalities?.output ?? [] }
        : undefined,
      limit: raw.limit?.context !== undefined || raw.limit?.output !== undefined
        ? { context: raw.limit?.context ?? 0, output: raw.limit?.output ?? 0 }
        : undefined,
      cost: raw.cost?.input !== undefined || raw.cost?.output !== undefined
        ? {
          input: raw.cost?.input ?? 0,
          output: raw.cost?.output ?? 0,
          cache_read: raw.cost?.cache_read,
          cache_write: raw.cost?.cache_write,
        }
        : undefined,
    };
  }

  return {
    id,
    name: String(payload.name ?? id),
    api: payload.api,
    env: payload.env,
    doc: payload.doc,
    models,
  };
}

export class RemoteModelCatalogSyncService {
  private readonly url: string;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly cachePathOverride?: string;

  constructor(options: RemoteCatalogSyncOptions = {}) {
    this.url = options.url ?? process.env.ZAVORTH_MODELS_CATALOG_URL ?? REMOTE_MODEL_CATALOG_URL;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.now = options.now ?? Date.now;
    this.cachePathOverride = options.cachePath;
  }

  public getCachePath(): string {
    return this.cachePathOverride ?? path.join(os.homedir(), '.cache', 'zavorth', 'models.json');
  }

  public async sync(options: RemoteCatalogSyncOptions = {}): Promise<RemoteCatalogSyncResult> {
    const startedAt = this.now();
    const cachePath = this.getCachePath();
    const force = options.force ?? false;

    if (!force && this.isCacheFresh(cachePath)) {
      return {
        status: 'fresh',
        providerCount: 0,
        modelCount: 0,
        durationMs: this.now() - startedAt,
        cachePath,
      };
    }

    try {
      const response = await this.fetchImpl(this.url, {
        headers: { 'User-Agent': 'zavorth-runtime' },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        return {
          status: 'failed',
          providerCount: 0,
          modelCount: 0,
          durationMs: this.now() - startedAt,
          error: `Catalog endpoint returned HTTP ${response.status}`,
          cachePath,
        };
      }

      const payload = (await response.json()) as RemoteCatalogPayload;
      const providers = new Map<string, ProviderDefinition>();
      let modelCount = 0;

      for (const [key, raw] of Object.entries(payload)) {
        const id = String(raw.id ?? key).trim().toLowerCase();
        if (!id) continue;
        const definition = toProviderDefinition(id, raw);
        if (!definition) continue;
        providers.set(id, definition);
        modelCount += Object.keys(definition.models).length;
      }

      if (providers.size === 0) {
        return {
          status: 'failed',
          providerCount: 0,
          modelCount: 0,
          durationMs: this.now() - startedAt,
          error: 'Remote catalog payload contained no usable providers',
          cachePath,
        };
      }

      this.writeCache(cachePath, providers);

      logger.info('[RemoteModelCatalogSync] Catalog synced.', {
        providers: providers.size,
        models: modelCount,
        cachePath,
      });

      return {
        status: 'synced',
        providerCount: providers.size,
        modelCount,
        durationMs: this.now() - startedAt,
        cachePath,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('[RemoteModelCatalogSync] Sync failed; keeping existing cache.', { error: message });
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

  private isCacheFresh(cachePath: string): boolean {
    try {
      const stats = fs.statSync(cachePath);
      return this.now() - stats.mtimeMs < CATALOG_FRESHNESS_MS;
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
    fs.writeFileSync(cachePath, JSON.stringify(payload), 'utf8');
    DynamicModelCatalogService.invalidateCache();
  }
}
