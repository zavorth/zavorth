import { sanitizedProviderFetch } from '../security/SanitizedProviderFetch.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from './ILlmProvider.js';
import { applyProviderTransforms } from './transform/ProviderTransform.js';

export interface DynamicAdapterConfig {
  providerId: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  protocol: 'openai_compatible' | 'gemini_native' | 'claude_native' | 'ollama_native';
  /** Injectable transport for tests; defaults to the sanitized provider fetch. */
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
}

interface OpenAiChatRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  stream: boolean;
  max_tokens?: number;
  temperature?: number;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string;
}

const BASE_COMPLETION_BUDGET_TOKENS = 4096;
const REASONING_EFFORT_BUDGET_MULTIPLIER: Record<NonNullable<ProviderChatOptions['reasoningEffort']>, number> = {
  none: 1,
  low: 1.5,
  medium: 2,
  high: 3,
  xhigh: 4,
};
const TRUNCATED_EMPTY_RETRY_BUDGET_MULTIPLIER = 3;

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

type OpenAiCompatibleChoice = {
  message?: { content?: string; reasoning_content?: string; tool_calls?: unknown[] };
  finish_reason?: string;
};

type OpenAiCompatibleResponse = {
  choices?: OpenAiCompatibleChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } };
};

/**
 * Derives a provider-agnostic completion budget. Reasoning-capable endpoints
 * spend part of the budget on hidden reasoning before any visible text, so the
 * budget scales with the requested effort instead of a single magic number.
 */
export function resolveCompletionBudgetTokens(options?: Pick<ProviderChatOptions, 'maxTokens' | 'reasoningEffort'>): number {
  if (options?.maxTokens && Number.isFinite(options.maxTokens) && options.maxTokens > 0) {
    return Math.floor(options.maxTokens);
  }
  const effort = options?.reasoningEffort ?? 'none';
  return Math.floor(BASE_COMPLETION_BUDGET_TOKENS * (REASONING_EFFORT_BUDGET_MULTIPLIER[effort] ?? 1));
}

export class ZavorthUniversalDynamicAdapter implements ILlmProvider {
  public readonly name: string;
  private readonly config: DynamicAdapterConfig;
  private readonly fetchImpl: FetchLike;

  constructor(config: DynamicAdapterConfig) {
    this.config = config;
    this.name = config.providerId;
    this.fetchImpl = config.fetchImpl || sanitizedProviderFetch;
  }

  getConfig(): DynamicAdapterConfig {
    return { ...this.config };
  }

  getBaseUrl(): string {
    return this.config.baseUrl;
  }

  getApiKey(): string {
    return this.config.apiKey;
  }

  getDefaultModel(): string {
    return this.config.defaultModel;
  }

  getProtocol(): string {
    return this.config.protocol;
  }

  /**
   * Native token streaming (certification limitation #1). Implemented for the
   * two dominant wire transports — `openai_compatible` (SSE) and
   * `ollama_native` (NDJSON). Other protocols fall back to the shared
   * emulation decorator's terminal-event projection.
   */
  async *streamChat(
    messages: ChatMessage[],
    _tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    if (this.config.protocol === 'gemini_native' || this.config.protocol === 'claude_native') {
      // These transports are not natively streamed here; expose the same
      // terminal projection the decorator provides so callers get one shape.
      const response = await this.chat(messages, _tools, options);
      yield { type: 'start', accumulated: '', done: false };
      yield { type: 'done', accumulated: response.content || '', response, done: true };
      return;
    }
    const model = options?.modelName || this.config.defaultModel;
    const normalizedMessages = applyProviderTransforms(this.config.providerId, messages);
    const endpoint = this.config.protocol === 'ollama_native'
      ? `${this.config.baseUrl}/api/chat`
      : `${this.config.baseUrl}/chat/completions`;
    const messagePayload = normalizedMessages.map((m) => ({ role: m.role, content: m.content ?? '' }));
    const body = {
      model,
      messages: messagePayload,
      stream: true,
      max_tokens: resolveCompletionBudgetTokens(options),
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
    };
    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? 60_000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (options?.signal) {
      if (options.signal.aborted) controller.abort();
      else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    let accumulated = '';
    let chunkIndex = 0;
    let finishReason = 'stop';
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const errorText = res.body ? '' : 'no response body';
        throw new Error(`HTTP ${res.status}: ${errorText || 'streaming request failed'}`);
      }
      yield { type: 'start', accumulated: '', done: false };
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n');
        while (boundary >= 0) {
          const line = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 1);
          boundary = buffer.indexOf('\n');
          const event = this.parseStreamLine(line);
          if (!event) continue;
          if (event.textDelta) {
            accumulated += event.textDelta;
            chunkIndex += 1;
            yield { type: 'delta', delta: event.textDelta, accumulated, chunkIndex, done: false };
          }
          if (event.reasoningDelta) {
            // reasoning arrives before visible text; expose it as an event too
            chunkIndex += 1;
            yield {
              type: 'delta',
              delta: '',
              accumulated,
              chunkIndex,
              done: false,
              metadata: { reasoningContent: event.reasoningDelta },
            };
          }
          if (event.finishReason) finishReason = event.finishReason;
          if (event.usage) {
            inputTokens = event.usage.input;
            outputTokens = event.usage.output;
          }
          if (event.done) {
            yield {
              type: 'done',
              accumulated,
              done: true,
              response: {
                content: accumulated || null,
                toolCalls: [],
                finishReason,
                tokens: { input: inputTokens, output: outputTokens },
                metadata: { providerNativeTokenStreaming: true },
              },
            };
            return;
          }
        }
      }
      // Stream closed without an explicit terminal signal: synthesize one.
      yield {
        type: 'done',
        accumulated,
        done: true,
        response: {
          content: accumulated || null,
          toolCalls: [],
          finishReason,
          tokens: { input: inputTokens, output: outputTokens },
          metadata: { providerNativeTokenStreaming: true },
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Parse one SSE/NDJSON line into its observable parts. */
  private parseStreamLine(line: string): {
    textDelta?: string;
    reasoningDelta?: string;
    finishReason?: string;
    usage?: { input: number; output: number };
    done?: boolean;
  } | null {
    if (!line) return null;
    if (this.config.protocol === 'ollama_native') {
      if (line === '[DONE]') return { done: true };
      try {
        const parsed = JSON.parse(line) as {
          message?: { content?: string };
          done?: boolean;
          prompt_eval_count?: number;
          eval_count?: number;
        };
        return {
          textDelta: parsed.message?.content || undefined,
          finishReason: parsed.done ? 'stop' : undefined,
          usage: parsed.done ? { input: parsed.prompt_eval_count ?? 0, output: parsed.eval_count ?? 0 } : undefined,
          done: parsed.done || undefined,
        };
      } catch {
        return null;
      }
    }
    if (!line.startsWith('data:')) return null;
    const payload = line.slice(5).trim();
    if (!payload) return null;
    if (payload === '[DONE]') return { done: true };
    try {
      const parsed = JSON.parse(payload) as {
        choices?: Array<{
          delta?: { content?: string; reasoning_content?: string };
          finish_reason?: string | null;
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = parsed.choices?.[0];
      return {
        textDelta: choice?.delta?.content || undefined,
        reasoningDelta: choice?.delta?.reasoning_content || undefined,
        finishReason: choice?.finish_reason || undefined,
        usage: parsed.usage
          ? { input: parsed.usage.prompt_tokens ?? 0, output: parsed.usage.completion_tokens ?? 0 }
          : undefined,
      };
    } catch {
      return null;
    }
  }

  async chat(
    messages: ChatMessage[],
    _tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const model = options?.modelName || this.config.defaultModel;
    const timeoutMs = options?.timeoutMs ?? 60_000;
    const normalized = applyProviderTransforms(this.config.providerId, messages);

    switch (this.config.protocol) {
      case 'openai_compatible':
      case 'ollama_native':
        return this.chatOpenAiCompatible(normalized, model, timeoutMs, options);
      case 'gemini_native':
        return this.chatGeminiNative(normalized, model, timeoutMs, options?.temperature);
      case 'claude_native':
        return this.chatClaudeNative(normalized, model, timeoutMs, options?.temperature);
      default:
        return this.chatOpenAiCompatible(normalized, model, timeoutMs, options);
    }
  }

  private async chatOpenAiCompatible(
    messages: ChatMessage[],
    model: string,
    timeoutMs: number,
    options?: Pick<ProviderChatOptions, 'maxTokens' | 'reasoningEffort' | 'temperature'>,
  ): Promise<LlmResponse> {
    const endpoint = this.config.protocol === 'ollama_native'
      ? `${this.config.baseUrl}/api/chat`
      : `${this.config.baseUrl}/chat/completions`;
    const messagePayload = messages.map((m) => ({ role: m.role, content: m.content ?? '' }));

    const initialBudget = resolveCompletionBudgetTokens(options);
    const first = await this.requestOpenAiCompatible(
      endpoint,
      model,
      messagePayload,
      initialBudget,
      timeoutMs,
      options?.temperature,
    );
    if (first.content || first.finishReason !== 'length') {
      return first;
    }
    // Hidden reasoning consumed the whole budget before any visible text: one
    // retry with a scaled budget keeps the answer reachable without silently
    // returning an empty response to the caller.
    const retried = await this.requestOpenAiCompatible(
      endpoint,
      model,
      messagePayload,
      initialBudget * TRUNCATED_EMPTY_RETRY_BUDGET_MULTIPLIER,
      timeoutMs,
      options?.temperature,
    );
    return retried.content || retried.finishReason !== 'length' ? retried : first;
  }

  private async requestOpenAiCompatible(
    endpoint: string,
    model: string,
    messagePayload: Array<{ role: string; content: string }>,
    maxTokens: number,
    timeoutMs: number,
    temperature?: number,
  ): Promise<LlmResponse> {
    const body: OpenAiChatRequest = {
      model,
      messages: messagePayload,
      stream: false,
      max_tokens: maxTokens,
      ...(temperature !== undefined ? { temperature } : {}),
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.config.apiKey ? { Authorization: `Bearer ${this.config.apiKey}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text().catch(() => 'Unknown error');
        throw new Error(`HTTP ${res.status}: ${errorText}`);
      }

      const data = await res.json() as OpenAiCompatibleResponse;
      const choice = data.choices?.[0];
      const content = choice?.message?.content ?? '';
      const reasoningContent = choice?.message?.reasoning_content ?? '';
      const finishReason = choice?.finish_reason ?? 'stop';
      const reasoningTokens = data.usage?.completion_tokens_details?.reasoning_tokens ?? null;

      return {
        content,
        finishReason,
        toolCalls: [],
        tokens: {
          input: data.usage?.prompt_tokens ?? 0,
          output: data.usage?.completion_tokens ?? 0,
        },
        metadata: {
          ...(reasoningContent ? { reasoningContent } : {}),
          ...(reasoningTokens !== null ? { reasoningTokens } : {}),
          ...(!content && finishReason === 'length' ? { truncated: true } : {}),
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async chatGeminiNative(
    messages: ChatMessage[],
    model: string,
    timeoutMs: number,
    temperature?: number,
  ): Promise<LlmResponse> {
    const contents: GeminiContent[] = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content ?? '' }],
    }));

    const endpoint = `${this.config.baseUrl}/models/${model}:generateContent?key=${this.config.apiKey}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents,
          ...(temperature !== undefined ? { generationConfig: { temperature } } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text().catch(() => 'Unknown error');
        throw new Error(`HTTP ${res.status}: ${errorText}`);
      }

      const data = await res.json() as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };

      const candidate = data.candidates?.[0];
      const content = candidate?.content?.parts?.[0]?.text ?? '';
      const finishReason = candidate?.finishReason ?? 'STOP';

      return {
        content,
        finishReason,
        toolCalls: [],
        tokens: {
          input: data.usageMetadata?.promptTokenCount ?? 0,
          output: data.usageMetadata?.candidatesTokenCount ?? 0,
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async chatClaudeNative(
    messages: ChatMessage[],
    model: string,
    timeoutMs: number,
    temperature?: number,
  ): Promise<LlmResponse> {
    const claudeMessages: ClaudeMessage[] = messages.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content ?? '',
    }));

    const endpoint = `${this.config.baseUrl}/messages`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model,
          max_tokens: 4096,
          messages: claudeMessages,
          ...(temperature !== undefined ? { temperature } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errorText = await res.text().catch(() => 'Unknown error');
        throw new Error(`HTTP ${res.status}: ${errorText}`);
      }

      const data = await res.json() as {
        content?: Array<{ type?: string; text?: string }>;
        stop_reason?: string;
        usage?: { input_tokens?: number; output_tokens?: number };
      };

      const content = data.content?.[0]?.text ?? '';
      const finishReason = data.stop_reason ?? 'end_turn';

      return {
        content,
        finishReason,
        toolCalls: [],
        tokens: {
          input: data.usage?.input_tokens ?? 0,
          output: data.usage?.output_tokens ?? 0,
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
