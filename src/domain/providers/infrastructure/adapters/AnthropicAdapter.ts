import type { AdapterConfig, ProtocolAdapter } from '../protocols/ProtocolAdapter.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolCall,
  ToolDefinition
} from '../../domain/ports/ILanguageModelProvider.js';
import { sanitizedProviderFetch } from '../../../../domain/security/SanitizedProviderFetch.js';
import { fetchWithTimeout, readJsonPayloads } from '../protocols/utils/http.js';
import { asRecord, parseToolArguments } from '../protocols/utils/toolCallParsing.js';
import { throwProviderHttpError, classifyFailureByStatus } from '../protocols/ProviderFailure.js';
import type { ProviderErrorDetails, ProviderFailureCategory } from '../protocols/ProviderFailure.js';
import type { TokenUsage } from '../protocols/ProviderCost.js';
import { buildAnthropicToolUseConstrainedPayload } from '../llm/constrained/AnthropicToolUseFormatter.js';
import { buildAnthropicThinkingHint } from './reasoningEffortPayload.js';

/** Raw Anthropic usage object as returned by the messages API. */
export interface AnthropicUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

/**
 * Maps an Anthropic usage payload to TokenUsage. cacheRead/cacheWrite are present
 * only when the response reported prompt caching activity.
 * Anthropic input_tokens excludes cache_read and cache_creation tokens.
 * These are reported separately and must be added explicitly for pricing.
 */
export function parseAnthropicUsage(usage: AnthropicUsage | undefined): TokenUsage {
  const input = usage?.input_tokens ?? 0;
  const output = usage?.output_tokens ?? 0;
  const cacheRead = usage?.cache_read_input_tokens;
  const cacheWrite = usage?.cache_creation_input_tokens;
  return {
    input,
    output,
    ...(cacheRead !== undefined && cacheRead > 0 ? { cacheRead } : {}),
    ...(cacheWrite !== undefined && cacheWrite > 0 ? { cacheWrite } : {}),
  };
}

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface AnthropicRequest {
  model: string;
  max_tokens: number;
  messages: AnthropicMessage[];
  stream: boolean;
  temperature?: number;
  thinking?: { type: 'enabled'; budget_tokens: number } | { type: 'adaptive' };
  [key: string]: unknown;
}

interface AnthropicContentBlock {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

interface AnthropicResponse {
  content?: AnthropicContentBlock[];
  stop_reason?: string;
  usage?: AnthropicUsage;
}

interface AnthropicStreamEvent {
  type?: string;
  delta?: { type?: string; text?: string; stop_reason?: string | null; partial_json?: string };
  content_block?: { type?: string; id?: string; name?: string };
  message?: { usage?: AnthropicUsage };
  usage?: AnthropicUsage;
}

export class AnthropicAdapter implements ProtocolAdapter {
  public readonly protocolId = 'claude_native';

  classifyError(error: unknown): ProviderErrorDetails | null {
    if (!(error instanceof Error)) {
      return null;
    }
    const statusCode = (error as Error & { statusCode?: number }).statusCode;
    const retryAfterMs = (error as Error & { retryAfterMs?: number }).retryAfterMs;
    const anthropicType = /"type"\s*:\s*"([a-z_]+)"/.exec(error.message)?.[1];
    const anthropicMap: Partial<Record<string, { category: ProviderFailureCategory; retryable: boolean }>> = {
      overloaded_error: { category: 'overloaded', retryable: true },
      rate_limit_error: { category: 'rate_limit', retryable: true },
      authentication_error: { category: 'auth', retryable: false },
      permission_error: { category: 'auth', retryable: false },
      not_found_error: { category: 'model_not_found', retryable: false },
      invalid_request_error: { category: 'invalid_request', retryable: false },
      billing_error: { category: 'quota', retryable: false },
    };
    const mapped = anthropicType ? anthropicMap[anthropicType] : undefined;
    const base = mapped ?? classifyFailureByStatus(statusCode, error.message);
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

  private anthropicHeaders(config: AdapterConfig): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      ...(config.apiKey ? { 'x-api-key': config.apiKey } : {}),
      'anthropic-version': '2023-06-01',
      ...this.extraHeaders(config)
    };
  }

  private buildRequestBody(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    stream: boolean
  ): AnthropicRequest {
    const body: AnthropicRequest = {
      model: options?.modelName ?? config.defaultModel,
      max_tokens: options?.maxTokens ?? 4096,
      messages: messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content ?? ''
      })),
      stream
    };
    if (options?.temperature !== undefined) {
      body.temperature = options.temperature;
    }
    const thinkingHint = buildAnthropicThinkingHint(options);
    if (thinkingHint) {
      // Anthropic contract: extended thinking needs a completion budget above
      // the thinking budget and a temperature pinned to 1.
      body.thinking = thinkingHint;
      const thinkingBudget = thinkingHint.type === 'enabled' ? thinkingHint.budget_tokens : 4096;
      body.max_tokens = Math.max(body.max_tokens, thinkingBudget + 1024);
      body.temperature = 1.0;
    }
    if (config.extra) {
      const { headers: _headers, ...rest } = config.extra;
      Object.assign(body, rest);
    }
    const constrainedRequest = options?.constrainedDecoding;
    if (constrainedRequest?.enabled) {
      const constrained = buildAnthropicToolUseConstrainedPayload(tools ?? [], constrainedRequest);
      if (constrained.tools) {
        body.tools = constrained.tools;
      }
      if (constrained.tool_choice) {
        body.tool_choice = constrained.tool_choice;
      }
    }
    return body;
  }

  private parseResponse(data: AnthropicResponse & { id?: string }): LlmResponse {
    const blocks = data.content ?? [];
    const text = blocks
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('\n');
    const toolCalls = blocks.flatMap((block, index): ToolCall[] => {
      if (block.type !== 'tool_use') {
        return [];
      }
      return [{
        id: block.id || `call_${index}`,
        name: block.name || 'unknown_tool',
        arguments: asRecord(block.input) ?? {}
      }];
    });
    return {
      content: text || '',
      finishReason: data.stop_reason ?? 'end_turn',
      toolCalls,
      tokens: parseAnthropicUsage(data.usage),
      metadata: {
        ...(data.usage ? { usage: data.usage } : {}),
        ...(data.id ? { providerRequestId: data.id } : {}),
        provider: 'anthropic',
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
    const endpoint = `${config.baseUrl}/messages`;
    const { response, done } = await fetchWithTimeout(
      sanitizedProviderFetch,
      endpoint,
      {
        method: 'POST',
        headers: this.anthropicHeaders(config),
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, false)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok) {
        throwProviderHttpError(
          response.status,
          `Anthropic API Error: ${response.status} - ${await response.text()}`,
          response.headers.get('Retry-After'),
        );
      }
      const data = (await response.json()) as AnthropicResponse;
      return this.parseResponse(data);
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
    const endpoint = `${config.baseUrl}/messages`;
    const { response, done } = await fetchWithTimeout(
      sanitizedProviderFetch,
      endpoint,
      {
        method: 'POST',
        headers: this.anthropicHeaders(config),
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, true)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok || !response.body) {
        throwProviderHttpError(
          response.status,
          `Anthropic Streaming Error: ${response.status}`,
          response.headers.get('Retry-After'),
        );
      }
      yield { type: 'start', accumulated: '', done: false };
      let accumulated = '';
      let finishReason = 'end_turn';
      let usage: AnthropicUsage | undefined;
      const toolCalls: Array<{ id: string; name: string; inputJson: string }> = [];
      let activeToolIndex = -1;
      for await (const payload of readJsonPayloads(response.body, { linePrefix: 'data:' })) {
        const data = payload as AnthropicStreamEvent;
        if (data.type === 'message_start' && data.message?.usage) {
          usage = { ...usage, ...data.message.usage };
        }
        if (data.type === 'content_block_start' && data.content_block?.type === 'tool_use') {
          activeToolIndex = toolCalls.length;
          const id = data.content_block.id || `call_${activeToolIndex}`;
          const name = data.content_block.name || 'unknown_tool';
          toolCalls.push({ id, name, inputJson: '' });
          yield {
            type: 'tool_call_delta',
            toolCallDelta: { index: activeToolIndex, id, name },
            accumulated,
            done: false
          };
        }
        if (data.type === 'content_block_delta') {
          const delta = data.delta?.text ?? '';
          if (delta) {
            accumulated += delta;
            yield { type: 'delta', delta, accumulated, done: false };
          }
          const active = toolCalls[activeToolIndex];
          if (data.delta?.type === 'input_json_delta' && data.delta.partial_json && active) {
            active.inputJson += data.delta.partial_json;
            yield {
              type: 'tool_call_delta',
              toolCallDelta: {
                index: activeToolIndex,
                id: active.id,
                argumentsDelta: data.delta.partial_json,
                arguments: active.inputJson
              },
              accumulated,
              done: false
            };
          }
        }
        if (data.type === 'message_delta') {
          if (data.delta?.stop_reason) {
            finishReason = data.delta.stop_reason;
          }
          if (data.usage) {
            usage = { ...usage, ...data.usage };
          }
        }
      }
      yield {
        type: 'done',
        accumulated,
        done: true,
        response: {
          content: accumulated || null,
          toolCalls: toolCalls.map((toolCall) => ({
            id: toolCall.id,
            name: toolCall.name,
            arguments: parseToolArguments(toolCall.inputJson)
          })),
          finishReason,
          tokens: parseAnthropicUsage(usage)
        }
      };
    } finally {
      done();
    }
  }
}
