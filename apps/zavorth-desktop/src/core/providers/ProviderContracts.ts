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

export type ProviderStatus = 'ready' | 'connecting' | 'degraded' | 'offline';

export type ModelModality = 'text' | 'image' | 'audio' | 'video' | 'tools';

export interface ProviderModelItem {
  readonly id: string;
  readonly name: string;
  readonly target?: string;
  readonly contextLength?: number;
  readonly reasoning?: boolean;
  readonly modalities?: readonly ModelModality[];
}

export interface ProviderLatencyMetric {
  readonly providerId: string;
  readonly pingMs: number;
  readonly ttftMs: number;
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
  readonly apiKey?: string;
  readonly priority: number;
  readonly chatPath?: string;
  readonly modelsPath?: string;
  readonly headers?: Record<string, string>;
  readonly models: readonly ProviderModelItem[];
  readonly status: ProviderStatus;
  readonly latencyMs?: number;
  readonly ttftMs?: number;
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
  readonly activeProviders: number;
  readonly customProvidersCount: number;
  readonly avgLatencyMs: number;
  readonly avgTtftMs: number;
}
