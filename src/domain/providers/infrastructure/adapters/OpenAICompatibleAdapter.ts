import type { AdapterConfig, ProtocolAdapter } from '../protocols/ProtocolAdapter.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition
} from '../../domain/ports/ILanguageModelProvider.js';
import { sanitizedProviderFetch } from '../../../../domain/security/SanitizedProviderFetch.js';
import { fetchWithTimeout, readJsonPayloads } from '../protocols/utils/http.js';
import { extractNativeToolCalls } from '../protocols/utils/toolCallParsing.js';
import { streamOpenAICompatibleCompletion } from './OpenAICompatibleStreaming.js';
import type { OpenAICompatibleStreamChunk } from './OpenAICompatibleStreaming.js';
import { throwProviderHttpError, classifyFailureByStatus } from '../protocols/ProviderFailure.js';
import type { ProviderErrorDetails } from '../protocols/ProviderFailure.js';
import type { TokenUsage } from '../protocols/ProviderCost.js';
import {
  buildEnabledOpenAiConstrainedPayload,
  buildOpenAiToolNameMap,
  sanitizeOpenAiToolName,
} from '../llm/constrained/OpenAiStructuredOutputsFormatter.js';
import { buildOpenAiReasoningEffortBody } from './reasoningEffortPayload.js';
import { buildOpenAIUserContent } from '../utils/openaiConversion.js';
import type OpenAI from 'openai';

/** Raw OpenAI-style usage object as returned by chat-completions or responses APIs. */
export interface OpenAiUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  prompt_tokens_details?: { cached_tokens?: number };
  completion_tokens_details?: { reasoning_tokens?: number };
}

/**
 * Normalizes provider usage into the canonical token shape.
 * Preserves all token classes: input, output, cacheRead, cacheWrite, reasoning.
 * OpenAI includes cached tokens in prompt_tokens; cache_read is separate.
 * reasoning_tokens is in completion_tokens_details.
 */
export function parseOpenAiUsage(usage: OpenAiUsage | undefined): TokenUsage {
  const input = usage?.prompt_tokens ?? 0;
  const output = usage?.completion_tokens ?? 0;
  const cached = usage?.prompt_tokens_details?.cached_tokens;
  const reasoning = usage?.completion_tokens_details?.reasoning_tokens;
  // OpenAI reports cache hits only; there is no cache-write token class.
  return {
    input,
    output,
    ...(cached !== undefined && cached > 0 ? { cacheRead: cached } : {}),
    ...(reasoning !== undefined && reasoning > 0 ? { reasoning } : {}),
  };
}

interface OpenAIChatMessage {
  role: string;
  content: string | OpenAI.ChatCompletionContentPart[];
  tool_call_id?: string;
  name?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
}

interface OpenAIChatRequest {
  model: string;
  messages: OpenAIChatMessage[];
  stream: boolean;
  max_tokens?: number;
  temperature?: number;
  [key: string]: unknown;
}

/** Raw wire tool call as emitted by OpenAI-style chat-completions responses. */
interface OpenAIWireToolCall {
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: unknown };
}

interface OpenAIChoice {
  message?: {
    content?: string;
    reasoning_content?: string;
    tool_calls?: OpenAIWireToolCall[];
  };
  finish_reason?: string | null;
}

interface OpenAIChatResponse {
  id?: string;
  choices?: OpenAIChoice[];
  usage?: OpenAiUsage;
}

export class OpenAICompatibleAdapter implements ProtocolAdapter {
  public readonly protocolId = 'openai_compatible';

  classifyError(error: unknown): ProviderErrorDetails | null {
    if (!(error instanceof Error)) {
      return null;
    }
    const statusCode = (error as Error & { statusCode?: number }).statusCode;
    const retryAfterMs = (error as Error & { retryAfterMs?: number }).retryAfterMs;
    const base = classifyFailureByStatus(statusCode, error.message);
    if (base.category === 'unknown' && statusCode === undefined) {
      return null;
    }
    return { statusCode, retryAfterMs, ...base };
  }

  private extraHeaders(config: AdapterConfig): Record<string, string> {
    const headers = config.extra?.['headers'];
    if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
      return headers as Record<string, string>;
    }
    return {};
  }

  private buildRequestBody(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    stream: boolean,
    originalToWire?: ReadonlyMap<string, string>,
  ): OpenAIChatRequest {
    const toWireName = (name: string): string => originalToWire?.get(name) ?? sanitizeOpenAiToolName(name);
    const body: OpenAIChatRequest = {
      model: options?.modelName ?? config.defaultModel,
      messages: messages.map((m) => {
        const mapped: OpenAIChatMessage = {
          role: m.role,
          content: m.role === 'user' ? buildOpenAIUserContent(m) : (m.content ?? ''),
        };
        if (m.role === 'tool') {
          // Strict OpenAI-compatible providers (e.g. NVIDIA) reject tool-role
          // messages that carry no originating tool_call_id (HTTP 400
          // "missing field `tool_call_id`"), which broke every post-tool
          // follow-up call of the governed tool loop.
          if (m.toolCallId) {
            mapped.tool_call_id = m.toolCallId;
          }
          if (m.toolName) {
            mapped.name = toWireName(m.toolName);
          }
        }
        if (m.role === 'assistant' && Array.isArray(m.toolCalls) && m.toolCalls.length > 0) {
          mapped.tool_calls = m.toolCalls.map((toolCall) => ({
            id: toolCall.id,
            type: 'function',
            function: {
              name: toWireName(toolCall.name),
              arguments: JSON.stringify(toolCall.arguments ?? {})
            }
          }));
        }
        return mapped;
      }),
      stream,
      // Ask the provider to report token usage on a trailing stream chunk;
      // without it usage accounting (and Lab token reporting) sees zeros.
      ...(stream ? { stream_options: { include_usage: true } } : {}),
    };
    if (options?.temperature !== undefined) {
      body.temperature = options.temperature;
    }
    if (options?.maxTokens !== undefined) {
      body.max_tokens = options.maxTokens;
    }
    Object.assign(body, buildOpenAiReasoningEffortBody(options));
    if (config.extra) {
      const { headers: _headers, ...rest } = config.extra;
      Object.assign(body, rest);
    }
    const constrained = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
    if (constrained) {
      if (constrained.tools) {
        body.tools = constrained.tools;
      }
      if (constrained.tool_choice) {
        body.tool_choice = constrained.tool_choice;
      }
      if (constrained.response_format) {
        body.response_format = constrained.response_format;
      }
    }
    return body;
  }

  private parseResponse(
    data: OpenAIChatResponse,
    wireToOriginal?: ReadonlyMap<string, string>,
  ): LlmResponse {
    const choice = data.choices?.[0];
    const parsedToolCalls = extractNativeToolCalls(choice?.message?.tool_calls);
    return {
      content: choice?.message?.content ?? '',
      finishReason: choice?.finish_reason ?? 'stop',
      toolCalls: wireToOriginal && parsedToolCalls
        ? parsedToolCalls.map((tc) => ({ ...tc, name: wireToOriginal.get(tc.name) ?? tc.name }))
        : parsedToolCalls,
      tokens: parseOpenAiUsage(data.usage),
      metadata: {
        ...(choice?.message?.reasoning_content
          ? { reasoningContent: choice.message.reasoning_content }
          : {}),
        ...(data.usage?.completion_tokens_details?.reasoning_tokens !== undefined
          ? { reasoningTokens: data.usage.completion_tokens_details.reasoning_tokens }
          : {}),
        ...(data.id ? { providerRequestId: data.id } : {}),
        provider: 'openai-compatible',
        timestamp: new Date().toISOString()
      }
    };
  }

  async chat(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): Promise<LlmResponse> {
    const nameMap = buildOpenAiToolNameMap(tools);
    const endpoint = `${config.baseUrl}/chat/completions`;
    const { response, done } = await fetchWithTimeout(
      sanitizedProviderFetch,
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
          ...this.extraHeaders(config)
        },
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, false, nameMap.originalToWire)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok) {
        throwProviderHttpError(
          response.status,
          `OpenAI-compatible API Error: ${response.status} - ${await response.text()}`,
          response.headers.get('Retry-After'),
        );
      }
      const data = (await response.json()) as OpenAIChatResponse;
      return this.parseResponse(data, nameMap.wireToOriginal);
    } finally {
      done();
    }
  }

  async *streamChat(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): AsyncIterable<LlmStreamEvent> {
    const nameMap = buildOpenAiToolNameMap(tools);
    const endpoint = `${config.baseUrl}/chat/completions`;
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const { response, done } = await fetchWithTimeout(
        sanitizedProviderFetch,
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
            ...this.extraHeaders(config)
          },
          body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, true, nameMap.originalToWire)),
          timeoutMs: options?.timeoutMs,
          signal: options?.signal
        }
      );
      try {
        if (!response.ok || !response.body) {
          const errorText = await response.text().catch(() => '');
          const retryAfter = response.headers.get('Retry-After');
          if ((response.status === 429 || response.status === 503) && attempt + 1 < maxAttempts) {
            const retrySec = retryAfter ? Number(retryAfter) : NaN;
            const waitMs = Number.isFinite(retrySec) && retrySec > 0
              ? Math.min(15_000, retrySec * 1000)
              : 3_000 * (attempt + 1);
            await new Promise<void>((resolve, reject) => {
              const timer = setTimeout(resolve, waitMs);
              options?.signal?.addEventListener('abort', () => {
                clearTimeout(timer);
                reject(Object.assign(new Error('Aborted during rate-limit backoff'), { name: 'AbortError' }));
              }, { once: true });
            });
            continue;
          }
          throwProviderHttpError(
            response.status,
            `OpenAI-compatible Streaming Error: ${response.status}${errorText ? ` - ${errorText}` : ''}`,
            retryAfter,
          );
        }
        yield* streamOpenAICompatibleCompletion(
          readJsonPayloads(response.body, { linePrefix: 'data:' }) as AsyncIterable<OpenAICompatibleStreamChunk>,
          undefined,
          nameMap.wireToOriginal,
        );
        return;
      } finally {
        done();
      }
    }
  }
}
