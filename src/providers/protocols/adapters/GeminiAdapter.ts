import type { AdapterConfig, ProtocolAdapter } from '../ProtocolAdapter.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition
} from '../../ILlmProvider.js';
import { sanitizedProviderFetch } from '../../../security/SanitizedProviderFetch.js';
import { fetchWithTimeout } from '../utils/http.js';
import { throwProviderHttpError } from '../ProviderFailure.js';

interface GeminiContent {
  role: string;
  parts: Array<{ text: string }>;
}

interface GeminiRequest {
  contents: GeminiContent[];
  generationConfig: {
    temperature?: number;
    maxOutputTokens?: number;
  };
  [key: string]: unknown;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

export class GeminiAdapter implements ProtocolAdapter {
  public readonly protocolId = 'gemini_native';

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
    options: ProviderChatOptions | undefined
  ): GeminiRequest {
    const body: GeminiRequest = {
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content ?? '' }]
      })),
      generationConfig: {}
    };
    if (options?.temperature !== undefined) {
      body.generationConfig.temperature = options.temperature;
    }
    if (options?.maxTokens !== undefined) {
      body.generationConfig.maxOutputTokens = options.maxTokens;
    }
    if (config.extra) {
      const { headers: _headers, ...rest } = config.extra;
      Object.assign(body, rest);
    }
    return body;
  }

  private parseResponse(data: GeminiResponse): LlmResponse {
    const candidate = data.candidates?.[0];
    return {
      content: candidate?.content?.parts?.[0]?.text ?? '',
      finishReason: candidate?.finishReason ?? 'STOP',
      toolCalls: [],
      tokens: {
        input: data.usageMetadata?.promptTokenCount ?? 0,
        output: data.usageMetadata?.candidatesTokenCount ?? 0
      },
      metadata: {
        ...(data.usageMetadata ? { usage: data.usageMetadata } : {}),
        provider: 'gemini',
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
    const endpoint = `${config.baseUrl}/models/${options?.modelName ?? config.defaultModel}:generateContent?key=${config.apiKey}`;
    const { response, done } = await fetchWithTimeout(
      sanitizedProviderFetch,
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...this.extraHeaders(config) },
        body: JSON.stringify(this.buildRequestBody(config, messages, tools, options)),
        timeoutMs: options?.timeoutMs,
        signal: options?.signal
      }
    );
    try {
      if (!response.ok) {
        throwProviderHttpError(
          response.status,
          `Gemini API Error: ${response.status} - ${await response.text()}`,
          response.headers.get('Retry-After'),
        );
      }
      const data = (await response.json()) as GeminiResponse;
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
    const response = await this.chat(config, messages, tools, options);
    yield { type: 'start', accumulated: '', done: false };
    yield { type: 'done', accumulated: response.content ?? '', response, done: true };
  }

  async healthCheck(config: AdapterConfig): Promise<{ reachable: boolean; latencyMs: number }> {
    const startTimeMs = Date.now();
    try {
      const endpoint = `${config.baseUrl}/models?key=${config.apiKey}`;
      const { response, done } = await fetchWithTimeout(sanitizedProviderFetch, endpoint, {
        method: 'GET',
        timeoutMs: 5000,
      });
      try {
        return { reachable: response.status < 500, latencyMs: Date.now() - startTimeMs };
      } finally {
        done();
      }
    } catch {
      return { reachable: false, latencyMs: Date.now() - startTimeMs };
    }
  }
}
