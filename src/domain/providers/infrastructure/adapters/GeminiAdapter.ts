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
import { fetchWithTimeout } from '../protocols/utils/http.js';
import { parseToolArguments } from '../protocols/utils/toolCallParsing.js';
import { throwProviderHttpError, classifyFailureByStatus } from '../protocols/ProviderFailure.js';
import type { ProviderErrorDetails, ProviderFailureCategory } from '../protocols/ProviderFailure.js';
import {
  exclusiveTokenCount,
  normalizeTokenUsage,
  type TokenUsage,
} from '../../domain/ports/TokenUsage.js';
import { buildGeminiFunctionCallingConstrainedPayload } from '../llm/constrained/GeminiFunctionCallingFormatter.js';

/** Raw Gemini usageMetadata as returned by generateContent. */
export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  cachedContentTokenCount?: number;
  thoughtsTokenCount?: number;
}

/**
 * Maps Gemini usageMetadata to canonical TokenUsage. Gemini prompt tokens
 * include cached content tokens, while thoughts are reported separately.
 */
export function parseGeminiUsage(metadata: GeminiUsageMetadata | undefined): TokenUsage {
  const cacheRead = metadata?.cachedContentTokenCount;
  const reasoning = metadata?.thoughtsTokenCount;
  return normalizeTokenUsage({
    input: exclusiveTokenCount(metadata?.promptTokenCount ?? 0, cacheRead ?? 0),
    output: metadata?.candidatesTokenCount ?? 0,
    ...(cacheRead !== undefined ? { cacheRead } : {}),
    ...(reasoning !== undefined ? { reasoning } : {}),
  });
}

interface GeminiContent {
  role: string;
  parts: Array<{ text: string }>;
}

interface GeminiRequest {
  contents: GeminiContent[];
  generationConfig: {
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
    responseSchema?: Record<string, unknown>;
    thinkingConfig?: { thinkingBudget: number };
  };
  [key: string]: unknown;
}

/**
 * Models whose generation config accepts a thinking budget. Gemini 2.0
 * and older families have no thinking control, so sending it there would
 * be an invalid argument.
 */
const GEMINI_THINKING_CONTROL_MODELS = ['gemini-2.5'];

export function supportsGeminiThinkingControl(modelId: string | undefined): boolean {
  const base = String(modelId || '').split('/').pop() ?? '';
  return GEMINI_THINKING_CONTROL_MODELS.some((prefix) => base.startsWith(prefix));
}

interface GeminiResponsePart {
  text?: string;
  functionCall?: { name?: string; args?: unknown };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiResponsePart[] };
    finishReason?: string;
  }>;
  usageMetadata?: GeminiUsageMetadata;
}

export class GeminiAdapter implements ProtocolAdapter {
  public readonly protocolId = 'gemini_native';

  classifyError(error: unknown): ProviderErrorDetails | null {
    if (!(error instanceof Error)) {
      return null;
    }
    const statusCode = (error as Error & { statusCode?: number }).statusCode;
    const retryAfterMs = (error as Error & { retryAfterMs?: number }).retryAfterMs;
    const googleStatus = /"status"\s*:\s*"([A-Z_]+)"/.exec(error.message)?.[1];
    const geminiMap: Record<string, { category: ProviderFailureCategory; retryable: boolean }> = {
      UNAUTHENTICATED: { category: 'auth', retryable: false },
      PERMISSION_DENIED: { category: 'auth', retryable: false },
      NOT_FOUND: { category: 'model_not_found', retryable: false },
      INVALID_ARGUMENT: { category: 'invalid_request', retryable: false },
      DEADLINE_EXCEEDED: { category: 'timeout', retryable: true },
      INTERNAL: { category: 'overloaded', retryable: true },
      UNAVAILABLE: { category: 'overloaded', retryable: true },
    };
    let mapped = googleStatus ? geminiMap[googleStatus] : undefined;
    if (googleStatus === 'RESOURCE_EXHAUSTED') {
      const rate = /rate|retry|too many/i.test(error.message);
      mapped = rate
        ? { category: 'rate_limit', retryable: true }
        : { category: 'quota', retryable: false };
    }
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

  private buildRequestBody(
    config: AdapterConfig,
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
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
    // Reasoning effort "none" disables thinking on models that expose a
    // thinking budget. Thinking tokens are charged from the same
    // maxOutputTokens budget as the visible reply, so a structured-output
    // call that leaves thinking on can burn its whole budget before the
    // answer starts. Models without thinking control are left untouched.
    if (
      options?.reasoningEffort === 'none'
      && supportsGeminiThinkingControl(options.modelName ?? config.defaultModel)
    ) {
      body.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    if (config.extra) {
      const { headers: _headers, ...rest } = config.extra;
      Object.assign(body, rest);
    }
    const constrainedRequest = options?.constrainedDecoding;
    if (constrainedRequest?.enabled) {
      const constrained = buildGeminiFunctionCallingConstrainedPayload(tools ?? [], constrainedRequest);
      if (constrained.tools) {
        body.tools = constrained.tools.map((entry) => ({
          functionDeclarations: entry.function_declarations,
        }));
      }
      if (constrained.tool_config) {
        const callingConfig = constrained.tool_config.function_calling_config;
        body.toolConfig = {
          functionCallingConfig: {
            mode: callingConfig.mode,
            ...(callingConfig.allowed_function_names
              ? { allowedFunctionNames: callingConfig.allowed_function_names }
              : {}),
          },
        };
      }
      if (constrained.generation_config) {
        body.generationConfig.responseMimeType = constrained.generation_config.response_mime_type;
        body.generationConfig.responseSchema = constrained.generation_config.response_schema;
      }
    }
    return body;
  }

  private parseResponse(data: GeminiResponse): LlmResponse {
    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    const text = parts
      .filter((part) => typeof part.text === 'string')
      .map((part) => part.text ?? '')
      .join('');
    const toolCalls: ToolCall[] = [];
    for (const part of parts) {
      if (part.functionCall?.name) {
        toolCalls.push({
          id: `call_${toolCalls.length}`,
          name: part.functionCall.name,
          arguments: parseToolArguments(part.functionCall.args)
        });
      }
    }
    return {
      content: text,
      finishReason: candidate?.finishReason ?? 'STOP',
      toolCalls,
      tokens: parseGeminiUsage(data.usageMetadata),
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
