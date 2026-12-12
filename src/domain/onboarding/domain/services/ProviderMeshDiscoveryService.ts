import fs from 'node:fs';
import path from 'node:path';
import { PROVIDER_IDS } from '../../../providers/catalog/ProviderIdentifiers.js';
import { logger } from '../../../../logger.js';

export type DiscoveredProviderKind = 'local_loopback' | 'env_key' | 'custom_endpoint';
export type DiscoveredProviderStatus = 'ready' | 'needs_key' | 'offline';

export type DiscoveredProviderDescriptor = {
  id: string;
  name: string;
  kind: DiscoveredProviderKind;
  status: DiscoveredProviderStatus;
  baseUrl?: string;
  envKey?: string;
  detectedModel?: string;
  availableModels: string[];
  source: 'discovered_loopback' | 'discovered_env';
  isZeroConfig: boolean;
  latencyMs?: number;
};

export type DiscoveredProviderReport = {
  generatedAt: string;
  durationMs: number;
  providers: DiscoveredProviderDescriptor[];
  readyCount: number;
  recommended: DiscoveredProviderDescriptor | null;
};

export type ProviderMeshDiscoveryOptions = {
  projectRoot?: string;
  probeTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  envSource?: Record<string, string | undefined>;
  now?: () => Date;
};

type LoopbackTarget = {
  id: string;
  name: string;
  defaultPort: number;
  baseUrl: string;
  probePath: string;
  parser: (json: unknown) => string[];
};

type CanonicalEnvProvider = {
  id: string;
  name: string;
  envKey: string;
  baseUrl: string;
  defaultModel?: string;
};

const CANONICAL_ENV_PROVIDERS: CanonicalEnvProvider[] = [
  { id: 'groq', name: 'Groq Cloud', envKey: 'GROQ_API_KEY', baseUrl: 'https://api.groq.com/openai/v1', defaultModel: 'llama-3.3-70b-versatile' },
  { id: 'deepseek', name: 'DeepSeek', envKey: 'DEEPSEEK_API_KEY', baseUrl: 'https://api.deepseek.com', defaultModel: 'deepseek-chat' },
  { id: 'openrouter', name: 'OpenRouter', envKey: 'OPENROUTER_API_KEY', baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'auto' },
  { id: 'fireworks', name: 'Fireworks AI', envKey: 'FIREWORKS_API_KEY', baseUrl: 'https://api.fireworks.ai/inference/v1', defaultModel: 'accounts/fireworks/models/deepseek-r1' },
  { id: PROVIDER_IDS.openai, name: 'OpenAI', envKey: 'OPENAI_API_KEY', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o' },
  { id: PROVIDER_IDS.anthropic, name: 'Anthropic Claude', envKey: 'ANTHROPIC_API_KEY', baseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-3-7-sonnet-20250219' },
  { id: PROVIDER_IDS.gemini, name: 'Google Gemini', envKey: 'GEMINI_API_KEY', baseUrl: 'https://generativelanguage.googleapis.com', defaultModel: 'gemini-2.5-flash' },
  { id: 'mistral', name: 'Mistral AI', envKey: 'MISTRAL_API_KEY', baseUrl: 'https://api.mistral.ai/v1', defaultModel: 'mistral-large-latest' },
  { id: 'together', name: 'Together AI', envKey: 'TOGETHER_API_KEY', baseUrl: 'https://api.together.xyz/v1', defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo' },
  { id: 'xai', name: 'xAI Grok', envKey: 'XAI_API_KEY', baseUrl: 'https://api.x.ai/v1', defaultModel: 'grok-2-latest' },
  { id: 'cerebras', name: 'Cerebras', envKey: 'CEREBRAS_API_KEY', baseUrl: 'https://api.cerebras.ai/v1', defaultModel: 'llama3.3-70b' },
];

export class ProviderMeshDiscoveryService {
  private readonly projectRoot: string;
  private readonly probeTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly envSource: Record<string, string | undefined>;
  private readonly now: () => Date;

  constructor(options: ProviderMeshDiscoveryOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.probeTimeoutMs = options.probeTimeoutMs || 150;
    this.fetchImpl = options.fetchImpl || globalThis.fetch.bind(globalThis);
    this.envSource = options.envSource || process.env;
    this.now = options.now || (() => new Date());
  }

  public async discover(): Promise<DiscoveredProviderReport> {
    const startTime = Date.now();
    const envVars = this.loadMergedEnv();

    const loopbackTargets: LoopbackTarget[] = [
      {
        id: 'ollama',
        name: 'Ollama Local Daemon',
        defaultPort: 11434,
        baseUrl: envVars.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
        probePath: '/api/tags',
        parser: (json: unknown) => {
          if (!json || typeof json !== 'object') return [];
          const record = json as { models?: Array<{ name?: string }> };
          return Array.isArray(record.models)
            ? record.models.map((m) => m.name).filter((n): n is string => Boolean(n))
            : [];
        },
      },
      {
        id: 'lmstudio',
        name: 'LM Studio Local Server',
        defaultPort: 1234,
        baseUrl: envVars.LM_STUDIO_BASE_URL || 'http://127.0.0.1:1234',
        probePath: '/v1/models',
        parser: (json: unknown) => {
          if (!json || typeof json !== 'object') return [];
          const record = json as { data?: Array<{ id?: string }> };
          return Array.isArray(record.data)
            ? record.data.map((m) => m.id).filter((n): n is string => Boolean(n))
            : [];
        },
      },
      {
        id: 'vllm',
        name: 'vLLM / LocalAI Server',
        defaultPort: 8000,
        baseUrl: envVars.VLLM_BASE_URL || 'http://127.0.0.1:8000',
        probePath: '/v1/models',
        parser: (json: unknown) => {
          if (!json || typeof json !== 'object') return [];
          const record = json as { data?: Array<{ id?: string }> };
          return Array.isArray(record.data)
            ? record.data.map((m) => m.id).filter((n): n is string => Boolean(n))
            : [];
        },
      },
      {
        id: 'llama_cpp',
        name: 'llama.cpp Server',
        defaultPort: 8080,
        baseUrl: envVars.LLAMA_SERVER_BASE_URL || 'http://127.0.0.1:8080',
        probePath: '/v1/models',
        parser: (json: unknown) => {
          if (!json || typeof json !== 'object') return [];
          const record = json as { data?: Array<{ id?: string }> };
          return Array.isArray(record.data)
            ? record.data.map((m) => m.id).filter((n): n is string => Boolean(n))
            : [];
        },
      },
    ];

    // Non-blocking parallel execution: loopback probes run concurrently with <150ms timeout
    const loopbackPromise = Promise.all(
      loopbackTargets.map((target) => this.probeLoopback(target)),
    );

    const envProviders = this.scanEnvProviders(envVars);
    const loopbackResults = await loopbackPromise;

    // Combine discovered providers
    const allProviders: DiscoveredProviderDescriptor[] = [
      ...loopbackResults.filter((p) => p.status === 'ready'),
      ...envProviders.filter((p) => p.status === 'ready'),
      ...loopbackResults.filter((p) => p.status !== 'ready'),
      ...envProviders.filter((p) => p.status !== 'ready'),
    ];

    // Pick recommended Zero-Config candidate
    const readyCandidates = allProviders.filter((p) => p.isZeroConfig);
    const recommended = readyCandidates.length > 0 ? readyCandidates[0] : null;

    const durationMs = Date.now() - startTime;

    return {
      generatedAt: this.now().toISOString(),
      durationMs,
      providers: allProviders,
      readyCount: readyCandidates.length,
      recommended,
    };
  }

  private async probeLoopback(target: LoopbackTarget): Promise<DiscoveredProviderDescriptor> {
    const probeUrl = `${target.baseUrl.replace(/\/+$/, '')}${target.probePath}`;
    const start = Date.now();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.probeTimeoutMs);

    try {
      const response = await this.fetchImpl(probeUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.ok) {
        const json = await response.json();
        const models = target.parser(json);
        const latencyMs = Date.now() - start;

        return {
          id: target.id,
          name: target.name,
          kind: 'local_loopback',
          status: 'ready',
          baseUrl: target.baseUrl,
          detectedModel: models[0],
          availableModels: models,
          source: 'discovered_loopback',
          isZeroConfig: true,
          latencyMs,
        };
      }
    } catch (error) { logger.debug('Ignored: expected when port is closed or times out within 150ms', error); } finally {
      clearTimeout(timer);
    }

    return {
      id: target.id,
      name: target.name,
      kind: 'local_loopback',
      status: 'offline',
      baseUrl: target.baseUrl,
      availableModels: [],
      source: 'discovered_loopback',
      isZeroConfig: false,
    };
  }

  private scanEnvProviders(env: Record<string, string | undefined>): DiscoveredProviderDescriptor[] {
    const list: DiscoveredProviderDescriptor[] = [];

    for (const canonical of CANONICAL_ENV_PROVIDERS) {
      const keyValue = env[canonical.envKey];
      const hasKey = Boolean(keyValue && keyValue.trim().length > 0);

      list.push({
        id: canonical.id,
        name: canonical.name,
        kind: 'env_key',
        status: hasKey ? 'ready' : 'needs_key',
        baseUrl: canonical.baseUrl,
        envKey: canonical.envKey,
        detectedModel: canonical.defaultModel,
        availableModels: canonical.defaultModel ? [canonical.defaultModel] : [],
        source: 'discovered_env',
        isZeroConfig: hasKey,
      });
    }

    // Generic wildcard scanner for custom endpoints: *_API_KEY with optional *_BASE_URL
    const knownKeys = new Set(CANONICAL_ENV_PROVIDERS.map((p) => p.envKey));
    for (const [key, value] of Object.entries(env)) {
      if (!key.endsWith('_API_KEY') || knownKeys.has(key)) {
        continue;
      }
      if (!value || value.trim().length === 0) {
        continue;
      }

      const prefix = key.slice(0, -'_API_KEY'.length);
      const baseUrlKey = `${prefix}_BASE_URL`;
      const baseUrl = env[baseUrlKey] || undefined;
      const customId = prefix.toLowerCase().replace(/_/g, '-');

      list.push({
        id: customId,
        name: `${prefix.replace(/_/g, ' ')} (Custom)`,
        kind: 'custom_endpoint',
        status: 'ready',
        baseUrl,
        envKey: key,
        availableModels: [],
        source: 'discovered_env',
        isZeroConfig: true,
      });
    }

    return list;
  }

  private loadMergedEnv(): Record<string, string | undefined> {
    const merged: Record<string, string | undefined> = { ...this.envSource };

    // Gracefully inspect .env and .env.local if present
    const envFiles = [
      path.join(this.projectRoot, '.env'),
      path.join(this.projectRoot, '.env.local'),
    ];

    for (const file of envFiles) {
      if (!fs.existsSync(file)) continue;
      try {
        const text = fs.readFileSync(file, 'utf8');
        const lines = text.split(/\r?\n/);
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx > 0) {
            const key = trimmed.slice(0, eqIdx).trim();
            let val = trimmed.slice(eqIdx + 1).trim();
            // strip surrounding quotes if present
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            if (!merged[key]) {
              merged[key] = val;
            }
          }
        }
      } catch (error) { logger.debug('Fallback gracefully on read error', error); }
    }

    return merged;
  }
}
