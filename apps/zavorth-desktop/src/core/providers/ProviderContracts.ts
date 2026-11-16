/**
 * Zavorth Dynamic Provider Domain Contracts.
 *
 * Defines strictly typed structures for dynamic provider discovery,
 * OpenAI-compatible and custom REST endpoints, models catalog,
 * and endpoint latency radar telemetry.
 */

export type ProviderConnectionStatus =
  | 'optimal'
  | 'moderate'
  | 'slow'
  | 'offline'
  | 'rate-limited'
  | 'probing';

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
  | 'custom';

export type ProviderApiFormat =
  | 'openai-compatible'
  | 'anthropic'
  | 'google'
  | 'custom-rest';

export interface ProviderModelItem {
  readonly id: string;
  readonly name: string;
  readonly contextLength?: number | undefined;
  readonly isCustom?: boolean | undefined;
  readonly target?: string | undefined;
}

export interface ProviderRecord {
  readonly id: string;
  readonly name: string;
  readonly type: ProviderType;
  readonly apiFormat: ProviderApiFormat;
  readonly baseUrl: string;
  readonly chatPath?: string | undefined;
  readonly modelsPath?: string | undefined;
  readonly apiKey?: string | undefined;
  readonly enabled: boolean;
  readonly priority: number;
  readonly models: readonly ProviderModelItem[];
  readonly defaultModel: string;
  readonly status: ProviderConnectionStatus;
  readonly latencyMs?: number | undefined;
  readonly estimatedTtftMs?: number | undefined;
  readonly lastProbedAt?: string | undefined;
  readonly isCustom: boolean;
  readonly rateLimitedUntil?: number | null | undefined;
  readonly customHeaders?: Readonly<Record<string, string>> | undefined;
}

export interface CustomProviderPayload {
  readonly name: string;
  readonly type: 'openai-compatible' | 'custom-rest';
  readonly baseUrl: string;
  readonly chatPath?: string | undefined;
  readonly modelsPath?: string | undefined;
  readonly apiKey?: string | undefined;
  readonly defaultModel: string;
  readonly models?: readonly string[] | undefined;
  readonly customHeaders?: Readonly<Record<string, string>> | undefined;
}

export interface ProviderLatencyMetric {
  readonly providerId: string;
  readonly providerName: string;
  readonly endpointUrl: string;
  readonly latencyMs: number;
  readonly estimatedTtftMs: number;
  readonly status: ProviderConnectionStatus;
  readonly httpStatus?: number | undefined;
  readonly lastProbedAt: string;
  readonly error?: string | undefined;
}

export interface ProviderTelemetryStats {
  readonly totalCount: number;
  readonly activeCount: number;
  readonly optimalCount: number;
  readonly moderateCount: number;
  readonly slowCount: number;
  readonly offlineCount: number;
  readonly averageLatencyMs: number;
}
