import { logger } from '../../../../logger.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';

export type ProviderHealthStatus = 'optimal' | 'moderate' | 'slow' | 'offline';

export interface ProviderLatencyMetric {
  readonly providerId: string;
  readonly providerName: string;
  readonly endpointUrl: string;
  readonly latencyMs: number;
  readonly estimatedTtftMs: number;
  readonly status: ProviderHealthStatus;
  readonly httpStatus?: number;
  readonly lastProbedAt: string;
  readonly error?: string;
}

export interface ProbeOptions {
  readonly timeoutMs?: number;
  readonly customHeaders?: Record<string, string>;
}

export class ProviderLatencyRadarService {
  private static readonly KNOWN_ENDPOINTS: Record<string, { name: string; url: string }> = {
    openai: { name: 'OpenAI', url: 'https://api.openai.com/v1/models' },
    anthropic: { name: 'Anthropic', url: 'https://api.anthropic.com' },
    google: { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com' },
    deepseek: { name: 'DeepSeek', url: 'https://api.deepseek.com' },
    groq: { name: 'Groq', url: 'https://api.groq.com/openai/v1/models' },
    mistral: { name: 'Mistral AI', url: 'https://api.mistral.ai/v1/models' },
    openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1/models' },
    ollama: { name: 'Ollama (Local)', url: 'http://127.0.0.1:11434/api/tags' },
    lmstudio: { name: 'LM Studio (Local)', url: 'http://127.0.0.1:1234/v1/models' }
  };

  private readonly metricsCache: Map<string, ProviderLatencyMetric> = new Map();
  private isProbingAll = false;

  public getKnownEndpoints(): Record<string, { name: string; url: string }> {
    return { ...ProviderLatencyRadarService.KNOWN_ENDPOINTS };
  }

  public getCachedMetrics(): ProviderLatencyMetric[] {
    return Array.from(this.metricsCache.values());
  }

  public getCachedMetric(providerId: string): ProviderLatencyMetric | undefined {
    return this.metricsCache.get(providerId.toLowerCase().trim());
  }

  public calculateStatus(latencyMs: number, isOffline = false): ProviderHealthStatus {
    if (isOffline || latencyMs < 0) return 'offline';
    if (latencyMs <= 250) return 'optimal';
    if (latencyMs <= 800) return 'moderate';
    return 'slow';
  }

  public async probeProvider(
    providerId: string,
    options?: ProbeOptions
  ): Promise<ProviderLatencyMetric> {
    const key = providerId.toLowerCase().trim();
    const known = ProviderLatencyRadarService.KNOWN_ENDPOINTS[key];
    const endpointUrl = known?.url ?? `https://${key}.api.zavorth.internal`;
    const providerName = known?.name ?? providerId;
    const timeoutMs = options?.timeoutMs ?? 4000;

    const startTime = Date.now();
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch(endpointUrl, {
        method: 'HEAD',
        signal: controller.signal,
        headers: options?.customHeaders
      }).catch(async () => {
        // Fallback to GET with small byte expectation if HEAD is disallowed by provider gateway
        return fetch(endpointUrl, {
          method: 'GET',
          signal: controller.signal,
          headers: options?.customHeaders
        });
      });

      clearTimeout(timeoutId);

      const endTime = Date.now();
      const latencyMs = Math.max(1, endTime - startTime);
      // TTFT estimation: transport handshake + first response chunk multiplier
      const estimatedTtftMs = Math.round(latencyMs * 1.35);
      const status = this.calculateStatus(latencyMs, !response.ok && response.status >= 500);

      const metric: ProviderLatencyMetric = {
        providerId: key,
        providerName,
        endpointUrl,
        latencyMs,
        estimatedTtftMs,
        status,
        httpStatus: response.status,
        lastProbedAt: new Date().toISOString()
      };

      this.metricsCache.set(key, metric);
      return metric;
    } catch (err: unknown) {
      const errorMsg = asErrorLike(err).message;
      const isAbort = errorMsg.includes('abort') || errorMsg.includes('timeout');
      const latencyMs = isAbort ? timeoutMs : -1;

      const metric: ProviderLatencyMetric = {
        providerId: key,
        providerName,
        endpointUrl,
        latencyMs,
        estimatedTtftMs: -1,
        status: 'offline',
        lastProbedAt: new Date().toISOString(),
        error: errorMsg
      };

      this.metricsCache.set(key, metric);
      return metric;
    }
  }

  public async probeAllActiveProviders(
    providerIds?: string[],
    options?: ProbeOptions
  ): Promise<ProviderLatencyMetric[]> {
    if (this.isProbingAll) {
      return this.getCachedMetrics();
    }

    this.isProbingAll = true;
    try {
      let targets = providerIds;
      if (!targets || targets.length === 0) {
        // Collect from known endpoints + registered catalog providers
        const catalogModels = DynamicModelCatalogService.getAllModels();
        const catalogProviders = new Set<string>();
        for (const m of catalogModels) {
          if (m.providerId) catalogProviders.add(m.providerId.toLowerCase());
        }
        targets = Array.from(
          new Set([...Object.keys(ProviderLatencyRadarService.KNOWN_ENDPOINTS), ...catalogProviders])
        );
      }

      const promises = targets.map(id => this.probeProvider(id, options));
      const results = await Promise.allSettled(promises);

      const metrics: ProviderLatencyMetric[] = [];
      for (const res of results) {
        if (res.status === 'fulfilled') {
          metrics.push(res.value);
        }
      }

      return metrics;
    } finally {
      this.isProbingAll = false;
    }
  }
}
