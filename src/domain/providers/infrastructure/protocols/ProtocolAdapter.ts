import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition
} from '../../domain/ports/ILanguageModelProvider.js';
import type { ModelCapabilities } from './ModelCapabilities.js';
import type { ProviderErrorDetails } from './ProviderFailure.js';
import type { TokenUnitPrices, UsageCostBreakdown } from './ProviderCost.js';
import type { ImageInputMode } from '../../../../providers/vision/ImageInputRouter.js';

export interface ProviderMetrics {
  readonly providerId: string;
  readonly operation: 'chat' | 'streamChat' | 'healthCheck';
  readonly startTimeMs: number;
  readonly endTimeMs: number;
  readonly latencyMs: number;
  readonly success: boolean;
  readonly error?: string;
  readonly tokensUsed?: { input: number; output: number; cacheRead?: number; cacheWrite?: number };
  readonly estimatedCostUsd?: number | null;
  readonly estimatedCostBreakdown?: UsageCostBreakdown;
}

export interface ProviderHooks {
  transformMessages?(messages: ChatMessage[], providerId: string): ChatMessage[];
  prepareRequest?(body: Record<string, unknown>, providerId: string, messages: ChatMessage[]): Record<string, unknown>;
  parseResponse?(data: unknown, providerId: string): LlmResponse;
  handleError?(error: Error, providerId: string, retry: () => Promise<LlmResponse>): Promise<LlmResponse>;
}

export interface AdapterConfig {
  readonly providerId: string;
  readonly protocol: string;
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly defaultModel: string;
  readonly extra?: Record<string, unknown>;
  readonly stdioCommand?: string;
  readonly stdioArgs?: string[];
  readonly stdioEnv?: Record<string, string>;
  readonly cwd?: string;
  readonly hooks?: ProviderHooks;
  readonly onMetrics?: (metrics: ProviderMetrics) => void;
  readonly modelCapabilities?: ModelCapabilities;
  readonly pluginVision?: boolean;
  readonly unitPrices?: TokenUnitPrices;
  readonly authType?: string;
  readonly imageInputMode?: ImageInputMode;
}

export interface ProtocolAdapter {
  readonly protocolId: string;
  chat(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): Promise<LlmResponse>;
  streamChat(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): AsyncIterable<LlmStreamEvent>;
  fetchModels?(config: AdapterConfig): Promise<string[] | null>;
  classifyError?(error: unknown): ProviderErrorDetails | null;
  healthCheck?(config: AdapterConfig): Promise<{ reachable: boolean; latencyMs: number }>;
  transformRequest?(body: Record<string, unknown>, providerId: string): Record<string, unknown>;
  transformResponse?(data: unknown, providerId: string): LlmResponse;
}
