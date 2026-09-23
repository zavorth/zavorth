import type { AdapterConfig, ProtocolAdapter } from '../ProtocolAdapter.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition
} from '../../ILlmProvider.js';
import { sanitizedProviderFetch } from '../../../security/SanitizedProviderFetch.js';
import { fetchWithTimeout, readJsonPayloads } from '../utils/http.js';
import { throwProviderHttpError } from '../ProviderFailure.js';

interface OpenAIChatMessage {
  role: string;
  content: string;
}

interface OpenAIChatRequest {
  model: string;
  messages: OpenAIChatMessage[];
  stream: boolean;
  max_tokens?: number;
  temperature?: number;
  [key: string]: unknown;
}

interface OpenAIChoice {
  message?: { content?: string; reasoning_content?: string };
  delta?: { content?: string; reasoning_content?: string };
  finish_reason?: string | null;
}

interface OpenAIChatResponse {
  choices?: OpenAIChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
}

export class OpenAICompatibleAdapter implements ProtocolAdapter {
  public readonly protocolId = 'openai_compatible';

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
    _tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    stream: boolean
  ): OpenAIChatRequest {
    const body: OpenAIChatRequest = {
      model: options?.modelName ?? config.defaultModel,
      messages: messages.map((m) => ({ role: m.role, content: m.content ?? '' })),
      stream
    };
    if (options?.temperature !== undefined) {
      body.temperature = options.temperature;
    }
    if (options?.maxTokens !== undefined) {
      body.max_tokens = options.maxTokens;
    }
    if (config.extra) {
      const { headers: _headers, ...rest } = config.extra;
      Object.assign(body, rest);
    }
    return body;
  }

  private parseResponse(data: OpenAIChatResponse): LlmResponse {
    const choice = data.choices?.[0];
    return {
      content: choice?.message?.content ?? '',
      finishReason: choice?.finish_reason ?? 'stop',
      toolCalls: [],
      tokens: {
        input: data.usage?.prompt_tokens ?? 0,
        output: data.usage?.completion_tokens ?? 0
      },
      metadata: {
        ...(choice?.message?.reasoning_content
          ? { reasoningContent: choice.message.reasoning_content }
          : {}),
        ...(data.usage?.completion_tokens_details?.reasoning_tokens !== undefined
          ? { reasoningTokens: data.usage.completion_tokens_details.reasoning_tokens }
          : {}),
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
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, false)),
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
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options, true)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok || !response.body) {
        throwProviderHttpError(
          response.status,
          `OpenAI-compatible Streaming Error: ${response.status}`,
          response.headers.get('Retry-After'),
        );
      }
      yield { type: 'start', accumulated: '', done: false };
      let accumulated = '';
      for await (const payload of readJsonPayloads(response.body, { linePrefix: 'data:' })) {
        const data = payload as OpenAIChatResponse;
        const choice = data.choices?.[0];
        if (choice?.finish_reason) {
          continue;
        }
        const delta = choice?.delta?.content ?? '';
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
          toolCalls: [],
          finishReason: 'stop',
          tokens: { input: 0, output: 0 }
        }
      };
    } finally {
      done();
    }
  }
}
