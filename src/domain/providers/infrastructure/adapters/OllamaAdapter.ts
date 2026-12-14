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
import { throwProviderHttpError, classifyFailureByStatus } from '../protocols/ProviderFailure.js';
import type { ProviderErrorDetails } from '../protocols/ProviderFailure.js';
import { buildOllamaGrammarConstrainedPayload } from '../llm/constrained/OllamaGrammarFormatter.js';

interface OllamaMessage {
  role: string;
  content: string;
  images?: string[];
  tool_calls?: unknown[];
}

interface OllamaOptions {
  temperature?: number;
  num_predict?: number;
  num_ctx?: number;
  [key: string]: unknown;
}

interface OllamaRequest {
  model: string;
  messages: OllamaMessage[];
  stream: boolean;
  options?: OllamaOptions;
  think?: boolean;
  [key: string]: unknown;
}

interface OllamaResponse {
  message?: { content?: string; tool_calls?: unknown };
  done?: boolean;
  prompt_eval_count?: number;
  eval_count?: number;
}

export class OllamaAdapter implements ProtocolAdapter {
  public readonly protocolId = 'ollama_native';

  classifyError(error: unknown): ProviderErrorDetails | null {
    if (!(error instanceof Error)) {
      return null;
    }
    const statusCode = (error as Error & { statusCode?: number }).statusCode;
    const retryAfterMs = (error as Error & { retryAfterMs?: number }).retryAfterMs;
    const modelMissing = /model .{0,64}not found/i.test(error.message);
    const base = modelMissing
      ? { category: 'model_not_found' as const, retryable: false }
      : classifyFailureByStatus(statusCode, error.message);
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
    stream: boolean
  ): OllamaRequest {
    const body: OllamaRequest = {
      model: options?.modelName ?? config.defaultModel,
      messages: messages.map((m) => {
        const msg: OllamaMessage = { role: m.role, content: m.content ?? '' };
        const raw = m as unknown as {
          inlineData?: Array<{ data?: string }>;
          images?: string[];
          toolCalls?: unknown[];
          tool_calls?: unknown[];
        };
        if (Array.isArray(raw.images) && raw.images.length > 0) {
          msg.images = raw.images;
        } else if (Array.isArray(raw.inlineData) && raw.inlineData.length > 0) {
          const imgs = raw.inlineData
            .map((d) => (typeof d?.data === 'string' ? d.data : ''))
            .filter(Boolean);
          if (imgs.length > 0) {
            msg.images = imgs;
          }
        }
        if (Array.isArray(raw.tool_calls) && raw.tool_calls.length > 0) {
          msg.tool_calls = raw.tool_calls;
        } else if (Array.isArray(raw.toolCalls) && raw.toolCalls.length > 0) {
          msg.tool_calls = raw.toolCalls;
        }
        return msg;
      }),
      stream,
    };
    if (tools && tools.length > 0 && options?.constrainedDecoding?.enabled !== false) {
      body.tools = tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description ?? '',
          parameters: tool.parameters ?? { type: 'object', properties: {} },
        },
      }));
    }
    const ollamaOptions: OllamaOptions = {};
    if (options?.temperature !== undefined) {
      ollamaOptions.temperature = options.temperature;
    }
    if (options?.maxTokens !== undefined) {
      ollamaOptions.num_predict = options.maxTokens;
    }
    const configuredNumCtx = config.extra?.['num_ctx'];
    if (typeof configuredNumCtx === 'number' && Number.isFinite(configuredNumCtx) && configuredNumCtx > 0) {
      ollamaOptions.num_ctx = Math.floor(configuredNumCtx);
    }
    if (Object.keys(ollamaOptions).length > 0) {
      body.options = ollamaOptions;
    }
    const reasoningEffort = (options as unknown as { reasoningEffort?: string } | undefined)?.reasoningEffort;
    if (typeof reasoningEffort === 'string' && reasoningEffort !== 'none' && reasoningEffort !== 'off') {
      body.think = true;
    }
    if (config.extra) {
      const { headers: _headers, num_ctx: _numCtx, ...rest } = config.extra;
      Object.assign(body, rest);
    }
    const constrainedRequest = options?.constrainedDecoding;
    if (constrainedRequest?.enabled) {
      const constrained = buildOllamaGrammarConstrainedPayload(constrainedRequest);
      if (constrained.format !== undefined) {
        body.format = constrained.format;
      }
      if (constrained.grammar !== undefined) {
        body.grammar = constrained.grammar;
      }
      if (constrained.extraBody) {
        Object.assign(body, constrained.extraBody);
      }
    }
    return body;
  }

  private parseResponse(data: OllamaResponse): LlmResponse {
    return {
      content: data.message?.content ?? '',
      finishReason: data.done ? 'stop' : 'unknown',
      toolCalls: extractNativeToolCalls(data.message?.tool_calls),
      tokens: {
        input: data.prompt_eval_count ?? 0,
        output: data.eval_count ?? 0
      },
      metadata: {
        provider: 'ollama',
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
    const endpoint = `${config.baseUrl}/api/chat`;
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
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, false)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok) {
        throwProviderHttpError(
          response.status,
          `Ollama API Error: ${response.status} - ${await response.text()}`,
          response.headers.get('Retry-After'),
        );
      }
      const data = (await response.json()) as OllamaResponse;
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
    const endpoint = `${config.baseUrl}/api/chat`;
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
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, true)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok || !response.body) {
        throwProviderHttpError(
          response.status,
          `Ollama Streaming Error: ${response.status}`,
          response.headers.get('Retry-After'),
        );
      }
      yield { type: 'start', accumulated: '', done: false };
      let accumulated = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let lastToolCalls: unknown[] = [];
      let emittedToolCallsJson = '';
      for await (const payload of readJsonPayloads(response.body)) {
        const data = payload as OllamaResponse;
        const chunkToolCalls = data.message?.tool_calls;
        if (Array.isArray(chunkToolCalls) && chunkToolCalls.length > 0) {
          lastToolCalls = chunkToolCalls;
          const serialized = JSON.stringify(chunkToolCalls);
          if (serialized !== emittedToolCallsJson) {
            emittedToolCallsJson = serialized;
            const parsedCalls = extractNativeToolCalls(chunkToolCalls);
            for (let index = 0; index < parsedCalls.length; index += 1) {
              const call = parsedCalls[index];
              if (!call) {
                continue;
              }
              yield {
                type: 'tool_call_delta',
                toolCallDelta: {
                  index,
                  id: call.id,
                  name: call.name,
                  arguments: JSON.stringify(call.arguments)
                },
                accumulated,
                done: false
              };
            }
          }
        }
        if (data.done) {
          inputTokens = data.prompt_eval_count ?? inputTokens;
          outputTokens = data.eval_count ?? outputTokens;
          yield {
            type: 'done',
            accumulated,
            done: true,
            response: {
              content: accumulated || null,
              toolCalls: extractNativeToolCalls(lastToolCalls),
              finishReason: 'stop',
              tokens: { input: inputTokens, output: outputTokens }
            }
          };
          return;
        }
        const delta = data.message?.content ?? '';
        if (delta) {
          accumulated += delta;
          yield { type: 'delta', delta, accumulated, done: false };
        }
      }
      yield {
        type: 'done',
        accumulated,
        done: true,
        response: {
          content: accumulated || null,
          toolCalls: extractNativeToolCalls(lastToolCalls),
          finishReason: 'stop',
          tokens: { input: inputTokens, output: outputTokens }
        }
      };
    } finally {
      done();
    }
  }
}
