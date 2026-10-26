import type { ModelCatalogProviderInput } from '../ModelCatalogAggregationService.js';
import { assertProviderRequestTargetAllowed } from '../../../../ai-gateway/lib/domain/security/egressGuard.js';
import { logger } from '../../../../logger';
import { classifyDiscoveredModelType } from './ModelTypeClassifier.js';

export type OpenAiCompatibleModelDiscoveryInput = {
  providerId: string;
  alias?: string | null;
  label?: string | null;
  baseUrl: string;
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
  egressGuard?: (rawUrl: string) => Promise<unknown>;
  timeoutMs?: number;
  ttlMs?: number;
  forceRefresh?: boolean;
};

export type OpenAiCompatibleModelDiscoveryResult = {
  providerCatalog: ModelCatalogProviderInput;
  source: 'live_api' | 'fallback_catalog';
  warning: string | null;
  status: number | null;
};

function normalizeBaseUrl(baseUrl: string): string {
  let base = String(baseUrl || '').trim().replace(/\/$/, '');
  if (base.endsWith('/chat/completions')) {
    base = base.slice(0, -17);
  } else if (base.endsWith('/completions')) {
    base = base.slice(0, -12);
  } else if (base.endsWith('/v1')) {
    base = base.slice(0, -3);
  }
  return base;
}

const DEFAULT_DISCOVERY_TTL_MS = 5 * 60 * 1000;

export class OpenAiCompatibleModelDiscoveryAdapter {
  private cache = new Map<string, { result: OpenAiCompatibleModelDiscoveryResult; expiresAt: number }>();

  public clearCache(): void {
    this.cache.clear();
  }

  public syncToRouter(
    discoveryResult: OpenAiCompatibleModelDiscoveryResult,
    router: { addModelProfile: (profile: Record<string, unknown>) => void },
  ): number {
    let count = 0;
    const providerId = discoveryResult.providerCatalog.providerId;
    for (const model of discoveryResult.providerCatalog.models) {
      const profileId = `${providerId}:${model.id}`;
      const isVision = model.type === 'image';
      router.addModelProfile({
        id: profileId,
        provider: providerId,
        model: model.id,
        capabilities: ['chat', ...(isVision ? ['vision'] : [])],
        cost_per_1k_input: 0,
        cost_per_1k_output: 0,
        max_context_tokens: 32768,
        supports_streaming: true,
        supports_vision: isVision,
        supports_function_calling: true,
        reasoning_effort: 'medium',
        latency_tier: 'medium',
        quality_tier: 'standard',
      });
      count++;
    }
    return count;
  }

  public async discover(input: OpenAiCompatibleModelDiscoveryInput): Promise<OpenAiCompatibleModelDiscoveryResult> {
    const base = normalizeBaseUrl(input.baseUrl);
    const cacheKey = `${input.providerId}:${base}`;
    const now = Date.now();

    if (!input.forceRefresh) {
      const hit = this.cache.get(cacheKey);
      if (hit && hit.expiresAt > now) {
        return hit.result;
      }
    }

    const fetchImpl = input.fetchImpl || fetch;
    const egressGuard = input.egressGuard || assertProviderRequestTargetAllowed;
    const endpoints = [
      `${base}/v1/models`,
      `${base}/models`,
      `${String(input.baseUrl || '').trim().replace(/\/$/, '')}/models`,
    ];
    const uniqueEndpoints = Array.from(new Set(endpoints));
    let lastStatus: number | null = null;

    for (const endpoint of uniqueEndpoints) {
      try {
        await egressGuard(endpoint);
        const response = await fetchImpl(endpoint, {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
            ...(input.apiKey ? { Authorization: `Bearer ${input.apiKey}` } : {}),
          },
          signal: AbortSignal.timeout(input.timeoutMs || 5000),
        });
        if (response.ok) {
          const data = await response.json();
          const rawModels = Array.isArray(data.data) ? data.data : Array.isArray(data.models) ? data.models : [];
          const result: OpenAiCompatibleModelDiscoveryResult = {
            source: 'live_api',
            status: response.status,
            warning: null,
            providerCatalog: {
              providerId: input.providerId,
              alias: input.alias,
              label: input.label,
              active: true,
              source: 'live_api',
              models: rawModels.map((model: Record<string, unknown>) => ({
                id: String(model.id || model.name || '').replace(/^models\//, ''),
                name: String(model.name || model.id || '').replace(/^models\//, ''),
                type: classifyDiscoveredModelType(model),
                source: 'live_api',
                raw: model,
              })),
            },
          };
          this.cache.set(cacheKey, {
            result,
            expiresAt: now + (input.ttlMs || DEFAULT_DISCOVERY_TTL_MS),
          });
          return result;
        }
        lastStatus = response.status;
        if (response.status === 401 || response.status === 403) {
          break;
        }
      } catch (error: unknown) {// Try the next compatible endpoint.
      logger.warn('[Open Ai Compatible Model Discovery Adapter] operation failed', error);
    }
    }

    return {
      source: 'fallback_catalog',
      status: lastStatus,
      warning: lastStatus ? `OpenAI-compatible discovery failed with ${lastStatus}.` : 'OpenAI-compatible discovery failed.',
      providerCatalog: {
        providerId: input.providerId,
        alias: input.alias,
        label: input.label,
        active: false,
        source: 'fallback_catalog',
        models: [],
      },
    };
  }
}
