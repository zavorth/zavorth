/**
 * ProtocolAdapter → LLMAdapter bridge.
 *
 * Provider adapters migrated to the protocol-oriented `ProtocolAdapter`
 * contract (config-in, response-out). Consumers that still speak the older
 * `LLMAdapter` shape — messages + options in, `CompletionResult`/`StreamChunk`
 * out — wrap them through this bridge instead of duplicating provider logic.
 */

import type {
  ChatMessage,
  CompletionOptions,
  CompletionResult,
  LLMAdapter,
  ModelMetadata,
  StreamChunk,
  TokenUsage,
  ToolDefinition,
} from './LLMAdapterContract.js';
import type {
  AdapterConfig,
  ProtocolAdapter,
  ProviderMetrics,
} from '../protocols/ProtocolAdapter.js';
import type {
  ChatMessage as ProtocolChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolCall as ProtocolToolCall,
} from '../../domain/ports/ILanguageModelProvider.js';
import { reasoningEffortFromThinkingOptions } from './reasoningEffortPayload.js';

export interface LlmAdapterBridgeOptions {
  /** Adapter id used for registry lookups (e.g. `openai`, `anthropic`). */
  readonly id: string;
  /** Human-readable name surfaced by introspection. */
  readonly name: string;
  /** Configuration passed through on every protocol call. */
  readonly config: AdapterConfig;
  /** Receives telemetry so the bridge can be wired to existing metrics sinks. */
  readonly onMetrics?: (metrics: ProviderMetrics) => void;
}

const STOP_REASONS = new Set(['stop', 'length', 'tool_calls', 'content_filter']);

export class LlmAdapterBridge implements LLMAdapter {
  public readonly id: string;
  public readonly name: string;

  private readonly config: AdapterConfig;
  private readonly onMetrics?: (metrics: ProviderMetrics) => void;

  constructor(
    private readonly adapter: ProtocolAdapter,
    options: LlmAdapterBridgeOptions,
  ) {
    this.id = options.id;
    this.name = options.name;
    this.config = options.config;
    this.onMetrics = options.onMetrics;
  }

  public async complete(
    messages: ChatMessage[],
    options: CompletionOptions,
  ): Promise<CompletionResult> {
    const startedAt = Date.now();
    try {
      const response = await this.adapter.chat(
        this.config,
        this.toProtocolMessages(messages),
        options.tools as ToolDefinition[] | undefined,
        this.toProviderOptions(options),
      );
      const usage = this.mapUsage(response.tokens);
      this.emitMetrics('chat', startedAt, true, usage);
      return {
        content: response.content ?? '',
        toolCalls: this.fromProtocolToolCalls(response.toolCalls),
        finishReason: this.mapFinishReason(response.finishReason),
        usage,
        model: options.model,
        provider: this.id,
        latencyMs: Date.now() - startedAt,
        costUsd: 0,
      };
    } catch (error: unknown) {
      this.emitMetrics('chat', startedAt, false);
      throw error;
    }
  }

  public async *streamComplete(
    messages: ChatMessage[],
    options: CompletionOptions,
  ): AsyncIterable<StreamChunk> {
    const startedAt = Date.now();
    let lastUsage: TokenUsage | undefined;
    try {
      for await (const event of this.adapter.streamChat(
        this.config,
        this.toProtocolMessages(messages),
        options.tools as ToolDefinition[] | undefined,
        this.toProviderOptions(options),
      )) {
        if (event.delta !== undefined) {
          yield { deltaText: event.delta };
        }
        if (event.toolCallDelta) {
          yield { deltaText: '', toolCallDeltas: [event.toolCallDelta] };
        }
        if (event.type === 'done' && event.response) {
          lastUsage = this.mapUsage(event.response.tokens);
          yield {
            deltaText: '',
            finishReason: this.mapStopReason(event.response.finishReason),
            usage: lastUsage,
          };
        }
      }
    } finally {
      this.emitMetrics('streamChat', startedAt, true, lastUsage);
    }
  }

  public async listModels(): Promise<ModelMetadata[]> {
    if (!this.adapter.fetchModels) {
      return [];
    }
    const models = await this.adapter.fetchModels(this.config);
    if (!models) {
      return [];
    }
    return models.map((id) => ({
      id,
      provider: this.id,
      displayName: id,
      contextWindow: 0,
      maxOutputTokens: 0,
      supportsTools: false,
      supportsVision: false,
      supportsReasoning: false,
    }));
  }

  public async validateConfig(): Promise<{ valid: boolean; reason?: string }> {
    if (!this.adapter.healthCheck) {
      return { valid: true };
    }
    const result = await this.adapter.healthCheck(this.config);
    return result.reachable
      ? { valid: true }
      : { valid: false, reason: `Provider ${this.id} unreachable` };
  }

  private toProviderOptions(options: CompletionOptions): ProviderChatOptions {
    const reasoningEffort = reasoningEffortFromThinkingOptions(options.thinking);
    return {
      modelName: options.model,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      signal: options.signal,
      ...(reasoningEffort ? { reasoningEffort } : {}),
    };
  }

  /** `LLMAdapter.ChatMessage` → protocol `ChatMessage` (role unions and tool-call shapes differ). */
  private toProtocolMessages(messages: ChatMessage[]): ProtocolChatMessage[] {
    return messages.map((message) => ({
      role: this.toProtocolRole(message.role),
      content: message.content,
      ...(message.name !== undefined ? { toolName: message.name } : {}),
      ...(message.toolCallId !== undefined ? { toolCallId: message.toolCallId } : {}),
      ...(message.toolCalls !== undefined
        ? { toolCalls: this.toProtocolToolCalls(message.toolCalls) }
        : {}),
    }));
  }

  /** Adapter tool calls carry a JSON `arguments` string; the protocol expects parsed arguments. */
  private toProtocolToolCalls(toolCalls: ChatMessage['toolCalls']): ProtocolToolCall[] {
    return (toolCalls ?? []).map((call) => ({
      id: call.id,
      name: call.function.name,
      arguments: this.parseToolArguments(call.function.arguments),
    }));
  }

  private parseToolArguments(raw: string): Record<string, unknown> {
    try {
      const parsed: unknown = JSON.parse(raw);
      return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }

  private toProtocolRole(role: ChatMessage['role']): ProtocolChatMessage['role'] {
    switch (role) {
      case 'system':
      case 'user':
      case 'assistant':
      case 'tool':
        return role;
      default:
        return 'user';
    }
  }

  /** Protocol tool calls use `Record<string, unknown>` arguments; the adapter contract uses a JSON string. */
  private fromProtocolToolCalls(toolCalls: ProtocolToolCall[]) {
    return toolCalls.map((call) => ({
      id: call.id,
      type: 'function' as const,
      function: {
        name: call.name,
        arguments: JSON.stringify(call.arguments),
      },
    }));
  }

  /** Non-streaming completions require a terminal reason; `error` stands in for unmapped ones. */
  private mapFinishReason(reason: string): CompletionResult['finishReason'] {
    return STOP_REASONS.has(reason) ? (reason as CompletionResult['finishReason']) : 'error';
  }

  /** Streaming chunks accept `null` for a non-terminal reason. */
  private mapStopReason(reason: string): StreamChunk['finishReason'] {
    return STOP_REASONS.has(reason) ? (reason as NonNullable<StreamChunk['finishReason']>) : null;
  }

  private mapUsage(tokens: LlmResponse['tokens']): TokenUsage {
    if (!tokens) {
      return { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    }
    const promptTokens = tokens.input;
    const completionTokens = tokens.output;
    return {
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      ...(tokens.cacheRead !== undefined ? { cacheReadTokens: tokens.cacheRead } : {}),
      ...(tokens.cacheWrite !== undefined ? { cacheWriteTokens: tokens.cacheWrite } : {}),
    };
  }

  private emitMetrics(
    operation: ProviderMetrics['operation'],
    startTimeMs: number,
    success: boolean,
    tokens?: TokenUsage,
  ): void {
    this.onMetrics?.({
      providerId: this.id,
      operation,
      startTimeMs,
      endTimeMs: Date.now(),
      latencyMs: Date.now() - startTimeMs,
      success,
      ...(tokens
        ? {
            tokensUsed: {
              input: tokens.promptTokens,
              output: tokens.completionTokens,
              ...(tokens.cacheReadTokens !== undefined ? { cacheRead: tokens.cacheReadTokens } : {}),
              ...(tokens.cacheWriteTokens !== undefined ? { cacheWrite: tokens.cacheWriteTokens } : {}),
            },
          }
        : {}),
    });
  }
}

export type { AdapterConfig };
