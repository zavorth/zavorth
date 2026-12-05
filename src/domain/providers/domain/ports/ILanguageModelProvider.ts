/**
 * Types and interface for LLM providers.
 */

import type { TaskRouteEffort } from '../../../../contracts/runtime/TaskRouteContract.js';
import type { ConstrainedDecodingRequest } from '../contracts/ConstrainedDecoding.js';

export interface InlineData {
  mimeType: string;
  data: string; // Base64
  fileName?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | null;
  inlineData?: InlineData[];
  toolCallId?: string;
  toolName?: string;
  toolCalls?: ToolCall[];
  /**
   * Provider-agnostic cache breakpoint marker (Anthropic strategy).
   * "Everything up to and including this message is cache-stable."
   * Providers without prompt caching ignore it.
   */
  cacheBreakpoint?: boolean;
}

export interface ToolParameter {
  type?: string;
  description?: string;
  enum?: string[];
  items?: ToolParameter | { type?: string; description?: string } | Record<string, unknown>;
  properties?: Record<string, unknown>;
  required?: string[];
  [key: string]: unknown;
}

export interface ToolDefinition {
  name: string;
  description: string;
  category?: string;
  dangerLevel?: string;
  requiresPermission?: boolean;
  metadata?: {
    pluginId?: string;
    source?: string;
    sourceTrusted?: boolean;
    [key: string]: unknown;
  };
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameter>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

/**
 * CompactToolDefinition — lightweight tool definition for initial LLM prompts.
 * Contains only name + short description. Full parameters resolved on demand.
 * Reduces per-tool token cost by ~80%.
 */
export interface CompactToolDefinition {
  name: string;
  description: string;
  compact: true;
  category?: string;
  metadata?: ToolDefinition['metadata'];
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface LlmResponse {
  content: string | null;
  toolCalls: ToolCall[];
  finishReason: string;
  metadata?: Record<string, unknown>;
  /** Optional token usage reported by the provider response. Cache fields count cached prompt tokens. */
  tokens?: { input: number; output: number; cacheRead?: number; cacheWrite?: number; reasoning?: number };
}

export type LlmStreamToolCallDelta = {
  index: number;
  id?: string;
  name?: string;
  argumentsDelta?: string;
  arguments?: string;
};

export type LlmStreamEvent = {
  type: 'start' | 'delta' | 'tool_call_delta' | 'done';
  delta?: string;
  accumulated?: string;
  chunkIndex?: number;
  toolCallDelta?: LlmStreamToolCallDelta;
  response?: LlmResponse;
  done?: boolean;
  metadata?: Record<string, unknown>;
};

export interface ProviderChatOptions {
  modelName?: string;
  providerNativeTools?: ProviderNativeToolRequest[];
  signal?: AbortSignal;
  /** Optional request timeout in milliseconds. */
  timeoutMs?: number;
  sessionId?: string;
  multimodalFallbackRequired?: boolean;
  /** Optional provider reasoning_effort / thinking budget (when supported). */
  reasoningEffort?: TaskRouteEffort;
  /** Optional hard completion budget in tokens. When omitted the provider adapter derives one. */
  maxTokens?: number;
  /** Optional sampling temperature (providers whose protocol supports it apply it). */
  temperature?: number;
  /**
   * Opt out of provider prompt caching for this call. Defaults to enabled
   * wherever the transport supports cache breakpoints (Anthropic).
   */
  enablePromptCache?: boolean;
  /**
   * F9: ask the route to constrain output natively (strict JSON schema or
   * grammar) when the provider family supports it; otherwise the route
   * degrades cleanly to the declarative dialect fallback.
   */
  constrainedDecoding?: ConstrainedDecodingRequest;
}

export type ProviderNativeToolName =
  | 'google_search'
  | 'provider_web_search'
  | 'provider_code_execution'
  | 'code_execution'
  | 'provider_vision'
  | 'provider_audio'
  | 'provider_media_generation';

export type ProviderNativeToolRequest = {
  name: ProviderNativeToolName;
  reason: string;
  requiredEvidence?: 'citations' | 'grounding_metadata' | 'none';
};

/**
 * ILlmProvider — Interface for LLM providers.
 * Implementations must convert between internal format and API format.
 */
export interface ILlmProvider {
  readonly name: string;

  /**
   * Sends messages to the LLM and receives a response.
   * @param messages - Message history
   * @param tools - Available tools (optional)
   * @returns LLM response with possible tool calls
   */
  chat(messages: ChatMessage[], tools?: ToolDefinition[], options?: ProviderChatOptions): Promise<LlmResponse>;
  streamChat?(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent>;
}


/**
 * Canonical domain alias: the blueprint's ILanguageModelProvider is the existing
 * ILlmProvider contract absorbed verbatim - same runtime, canonical name.
 */
export type ILanguageModelProvider = ILlmProvider;
