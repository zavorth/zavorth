/**
 * Strict domain contracts for AI Providers and LLM mesh.
 * Aligned with Zavorth core providerRegistry and provider_nodes database schema.
 */

export type ProviderType =
  | 'openai'
  | 'anthropic'
  | 'claude'
  | 'google'
  | 'gemini'
  | 'groq'
  | 'openrouter'
  | 'ollama'
  | 'mistral'
  | 'deepseek'
  | 'cohere'
  | 'together'
  | 'cerebras'
  | 'sambanova'
  | 'huggingface'
  | 'github'
  | 'vllm'
  | 'lmstudio'
  | 'xai'
  | 'perplexity'
  | 'qwen'
  | 'moonshot'
  | 'zai'
  | 'deepinfra'
  | 'fireworks'
  | 'fal'
  | 'runway'
  | 'elevenlabs'
  | 'chutes'
  | 'custom';

export type ProviderApiType = 'openai-compatible' | 'custom-rest';

export type ProviderStatus =
  | 'unconfigured'
  | 'configured'
  | 'connecting'
  | 'connected'
  | 'degraded'
  | 'error';

/** What the app knows about the secret required by a provider. */
export type ProviderCredentialState = 'present' | 'missing' | 'not-required' | 'unknown';

export type ModelModality = 'text' | 'image' | 'audio' | 'video' | 'tools';

export interface ProviderModelItem {
  readonly id: string;
  readonly name: string;
  readonly target?: string;
  readonly contextLength?: number;
  readonly reasoning?: boolean;
  readonly reasoningEfforts?: readonly string[];
  readonly modalities?: readonly ModelModality[];
}

export interface ProviderLatencyMetric {
  readonly providerId: string;
  /** Measured round-trip in milliseconds. Absent when no measurement exists. */
  readonly pingMs?: number;
  /** Measured time-to-first-token in milliseconds. Absent unless the probe reports it. */
  readonly ttftMs?: number;
  readonly measuredAt: string;
  readonly isHealthy: boolean;
  readonly errorMessage?: string;
}

export interface ProviderRecord {
  readonly id: string;
  readonly name: string;
  readonly type: ProviderType;
  readonly apiType: ProviderApiType;
  readonly enabled: boolean;
  readonly isCustom: boolean;
  readonly baseUrl: string;
  /** Masked or in-memory secret. Never persisted to scoped settings. */
  readonly apiKey?: string;
  readonly credentialState: ProviderCredentialState;
  readonly priority: number;
  readonly chatPath?: string;
  readonly modelsPath?: string;
  readonly headers?: Record<string, string>;
  readonly models: readonly ProviderModelItem[];
  readonly status: ProviderStatus;
  /** Only set after a probe measured it. */
  readonly latencyMs?: number;
  /** Only set when the probe reports a real TTFT. */
  readonly ttftMs?: number;
  readonly lastProbeAt?: string;
  readonly healthError?: string;
  readonly updatedAt: string;
}

export interface CreateCustomProviderPayload {
  readonly id?: string;
  readonly name: string;
  readonly apiType: ProviderApiType;
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly prefix?: string;
  readonly chatPath?: string;
  readonly modelsPath?: string;
  readonly customHeaders?: Record<string, string>;
  readonly models?: readonly string[];
}

export interface ProviderTelemetryStats {
  readonly totalProviders: number;
  /** Providers the user enabled and configured (credential or no credential required). */
  readonly activeProviders: number;
  /** Providers whose last real probe succeeded. */
  readonly connectedProviders: number;
  readonly customProvidersCount: number;
  /** Null when no provider has a measured latency. Never zero-as-unknown. */
  readonly avgLatencyMs: number | null;
  /** Null when no provider has a measured TTFT. Never zero-as-unknown. */
  readonly avgTtftMs: number | null;
}
