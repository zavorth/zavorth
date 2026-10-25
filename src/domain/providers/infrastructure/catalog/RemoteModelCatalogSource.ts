/**
 * Remote model catalog source (models.dev open catalog).
 *
 * This is the HTTP implementation of the `ModelCatalogSource` port. It owns
 * the models.dev wire format and maps it into the canonical provider shape;
 * the synchronization flow downstream never sees the wire format.
 *
 * The endpoint serves a ~6 MB document and ignores conditional requests, so
 * the refresh cadence is owned by the caller (see the sync service) rather
 * than by re-validating the payload on every bootstrap.
 */

import { logger } from '../../../../logger.js';
import type {
  ModelCatalogSnapshot,
  ModelCatalogSource,
} from '../../catalog/ModelCatalogSource.js';
import type {
  ModelModalities,
  ProviderDefinition,
} from '../../catalog/DynamicModelCatalogService.js';

export const REMOTE_MODEL_CATALOG_URL = 'https://models.dev/api.json';

/** Timeout for one catalog read; the document is large but the origin is a CDN. */
const CATALOG_FETCH_TIMEOUT_MS = 30_000;

type RemoteModelPayload = {
  id?: string;
  name?: string;
  description?: string;
  family?: string;
  attachment?: boolean;
  reasoning?: boolean;
  reasoning_options?: ProviderDefinition['models'][string]['reasoning_options'];
  tool_call?: boolean;
  structured_output?: boolean;
  temperature?: boolean;
  release_date?: string;
  last_updated?: string;
  modalities?: ModelModalities;
  open_weights?: boolean;
  knowledge?: string;
  status?: string;
  interleaved?: { field?: string } | boolean;
  limit?: { context?: number; output?: number; input?: number };
  cost?: { input?: number; output?: number; cache_read?: number; cache_write?: number; reasoning?: number };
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

export type RemoteModelCatalogSourceOptions = {
  url?: string;
  fetchImpl?: typeof fetch;
};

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
      structured_output: raw.structured_output,
      temperature: raw.temperature,
      open_weights: raw.open_weights,
      knowledge: raw.knowledge,
      status: raw.status,
      interleaved_field:
        typeof raw.interleaved === 'object' && raw.interleaved?.field
          ? raw.interleaved.field
          : raw.interleaved === true
            ? 'reasoning_content'
            : undefined,
      modalities: raw.modalities?.input !== undefined || raw.modalities?.output !== undefined
        ? { input: raw.modalities?.input ?? [], output: raw.modalities?.output ?? [] }
        : undefined,
      limit: raw.limit?.context !== undefined || raw.limit?.output !== undefined
        ? {
          context: raw.limit?.context ?? 0,
          output: raw.limit?.output ?? 0,
          input: raw.limit?.input,
        }
        : undefined,
      // A price without an input price cannot be priced, so the cost is
      // anchored on the input price: "has a cost" and "has an input price"
      // are the same statement for every consumer of the canonical shape.
      cost: raw.cost?.input !== undefined
        ? {
          input: raw.cost.input,
          output: raw.cost.output ?? 0,
          cache_read: raw.cost.cache_read,
          cache_write: raw.cost.cache_write,
          reasoning: raw.cost.reasoning,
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

/** HTTP catalog source backed by the open models.dev catalog. */
export class RemoteModelCatalogSource implements ModelCatalogSource {
  public readonly id = 'models.dev';
  private readonly url: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: RemoteModelCatalogSourceOptions = {}) {
    this.url = options.url ?? process.env.ZAVORTH_MODELS_CATALOG_URL ?? REMOTE_MODEL_CATALOG_URL;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  /**
   * Reads the remote catalog and maps it into the canonical shape. A response
   * that carries no usable provider is an error, not an empty catalog: the
   * caller must keep the cache it already has.
   */
  public async fetchCatalog(): Promise<ModelCatalogSnapshot> {
    const response = await this.fetchImpl(this.url, {
      headers: { 'User-Agent': 'zavorth-runtime' },
      signal: AbortSignal.timeout(CATALOG_FETCH_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Catalog endpoint returned HTTP ${response.status}`);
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
      throw new Error('Remote catalog payload contained no usable providers');
    }

    logger.debug('[RemoteModelCatalogSource] Catalog read.', {
      source: this.id,
      providers: providers.size,
      models: modelCount,
    });

    return { providers, modelCount };
  }
}
