/**
 * Agent LLM Runtime — compatibility facade over the canonical model runtime.
 *
 * Default execution path: the canonical `LlmRuntimeService` (late-bound route
 * resolution, governed provider fallback, failure taxonomy, single route
 * receipt). The adapter registry below is a compatibility escape hatch for
 * proven legacy consumers only — it is never selected silently: the canonical
 * path is always attempted first, and the adapter cascade runs solely when a
 * registry was explicitly injected at construction and the canonical path
 * failed. Every legacy call is recorded in `getUsageMetrics()`.
 *
 * Legacy-path removal plan (real consumers audited today):
 *  - `src/cli/main.ts` injects a plugin adapter registry — keep the escape
 *    hatch while plugin adapters exist;
 *  - `src/ai-gateway/shared/services/cli-runtime/cliDiscoveryLlmPort.ts` calls
 *    `complete()` with the default constructor — already on the canonical path;
 *  - `src/cli/ZavorthCli.ts` reads `getRegistry().getDefault()` for adapter
 *    introspection only.
 * Removal condition: `getUsageMetrics()` reporting zero legacy adapter calls
 * across a release window allows deleting the cascade, the default registry
 * construction and the `fallbackAdapters` option without consumer impact.
 */

import { AdapterRegistry } from '../../../providers/infrastructure/adapters/AdapterRegistry.js';
import { LlmAdapterBridge } from '../../../providers/infrastructure/adapters/LlmAdapterBridge.js';
import { OpenAICompatibleAdapter } from '../../../providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import { AnthropicAdapter } from '../../../providers/infrastructure/adapters/AnthropicAdapter.js';
import { GoogleGenAiAdapter } from '../../../providers/infrastructure/adapters/GoogleGenAiAdapter.js';
import { ProviderHotPathCircuitBreaker } from '../../../providers/infrastructure/llm/ProviderHotPathCircuitBreaker.js';
import { DynamicCostEstimator } from '../../../../domain/governance/pricing/DynamicCostEstimator.js';
import { IntraTurnCompactor } from './flows/IntraTurnCompactor.js';
import { InterjectionQueue } from './InterjectionQueue.js';
import { DynamicModelCatalogService } from '../../../../domain/providers/catalog/DynamicModelCatalogService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';
import type {
  LLMAdapter,
  ChatMessage,
  CompletionOptions,
  CompletionResult,
  StreamChunk,
  ToolCall,
} from '../../../providers/infrastructure/adapters/LLMAdapterContract.js';
import type { ChatMessage as RuntimeChatMessage } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import type { LlmRuntimeResult, LlmRuntimeStreamEvent } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';

export interface AgentLLMRuntimeOptions {
  registry?: AdapterRegistry;
  circuitBreaker?: ProviderHotPathCircuitBreaker;
  /** @deprecated Competing adapter fallback chain. Kept only for consumers that explicitly inject a legacy registry; fallback policy belongs to the canonical runtime. */
  fallbackAdapters?: string[];
  llmRuntimeService?: LlmRuntimeService;
}

export type AgentLLMRuntimeUsageMetrics = {
  canonicalCompleteCalls: number;
  canonicalStreamCalls: number;
  legacyAdapterCompleteCalls: number;
  legacyAdapterStreamCalls: number;
  lastLegacyAdapterCallAt: string | null;
};

export class AgentLLMRuntime {
  private readonly registry: AdapterRegistry;
  private readonly circuitBreaker: ProviderHotPathCircuitBreaker;
  private readonly fallbackAdapters: string[];
  private readonly llmRuntimeService: LlmRuntimeService;
  private readonly legacyAdaptersEnabled: boolean;
  private readonly usage: AgentLLMRuntimeUsageMetrics = {
    canonicalCompleteCalls: 0,
    canonicalStreamCalls: 0,
    legacyAdapterCompleteCalls: 0,
    legacyAdapterStreamCalls: 0,
    lastLegacyAdapterCallAt: null,
  };

  constructor(options: AgentLLMRuntimeOptions = {}) {
    this.registry = options.registry || this.buildDefaultRegistry();
    this.circuitBreaker = options.circuitBreaker || ProviderHotPathCircuitBreaker.getInstance();
    this.fallbackAdapters = options.fallbackAdapters || ['anthropic', 'openai', 'google', 'openai-compatible'];
    // Canonical runtime is the default path — never a provider frozen at
    // import: the service resolves its route late on every call.
    this.llmRuntimeService = options.llmRuntimeService ?? new LlmRuntimeService();
    this.legacyAdaptersEnabled = options.registry !== undefined;
  }

  private buildDefaultRegistry(): AdapterRegistry {
    const reg = new AdapterRegistry();
    const costEstimator = (model: string, usage: any) => DynamicCostEstimator.estimateCost(model, usage); // eslint-disable-line @typescript-eslint/no-explicit-any

    // Provider adapters migrated to the protocol-oriented contract; the bridge
    // adapts them for the legacy `LLMAdapter` shape this compatibility cascade
    // speaks, so no provider logic is duplicated here.
    const baseAdapterConfig = (providerId: string, defaultModel: string) => ({
      providerId,
      protocol: providerId,
      baseUrl: '',
      apiKey: '',
      defaultModel,
    });

    reg.register(new LlmAdapterBridge(new AnthropicAdapter(), {
      id: 'anthropic',
      name: 'Anthropic Engine',
      config: baseAdapterConfig('anthropic', 'claude-sonnet-4-5'),
    }));
    reg.register(new LlmAdapterBridge(new OpenAICompatibleAdapter(), {
      id: 'openai',
      name: 'OpenAI Engine',
      config: baseAdapterConfig('openai', 'gpt-5.1'),
    }));
    reg.register(new GoogleGenAiAdapter({ costEstimator }));
    reg.register(new LlmAdapterBridge(new OpenAICompatibleAdapter(), {
      id: 'openai-compatible',
      name: 'OpenAI-Compatible Generic Engine',
      config: baseAdapterConfig('openai-compatible', 'default'),
    }));
    return reg;
  }

  /**
   * Prepares messages by injecting pending live operator steering and applying intra-turn compaction.
   */
  public prepareMessages(messages: ChatMessage[]): ChatMessage[] {
    const prepared = [...messages];

    // 1. Inject pending mid-turn interjections if present
    if (InterjectionQueue.hasPending()) {
      const interjections = InterjectionQueue.dequeueAll();
      const steeringMessage = InterjectionQueue.formatAsMessage(interjections);
      if (steeringMessage) {
        prepared.push(steeringMessage);
      }
    }

    // 2. Apply intra-turn compaction
    const { compactedMessages } = IntraTurnCompactor.compact(prepared);
    return compactedMessages;
  }

  /**
   * Returns the underlying adapter registry (compatibility surface for legacy
   * introspection; not the default execution path anymore).
   */
  public getRegistry(): AdapterRegistry {
    return this.registry;
  }

  /**
   * Legacy-path visibility: the old adapter cascade must never
   * run silently — every legacy call is counted and timestamped here.
   */
  public getUsageMetrics(): AgentLLMRuntimeUsageMetrics {
    return { ...this.usage };
  }

  /**
   * Runtime diagnostics: which engine instance backs this
   * facade, so composition roots can prove instance identity end to end.
   */
  public describeEngine(): {
    engineInstanceId: string;
    canonicalContractVersion: string;
    legacyAdaptersEnabled: boolean;
  } {
    return {
      engineInstanceId: this.llmRuntimeService.instanceId,
      canonicalContractVersion: this.llmRuntimeService.contractVersion,
      legacyAdaptersEnabled: this.legacyAdaptersEnabled,
    };
  }

  /**
   * Executes a non-streaming completion through the canonical runtime first.
   * The legacy adapter cascade runs only for explicitly injected registries
   * after a canonical failure.
   */
  public async complete(messages: ChatMessage[], options: CompletionOptions): Promise<CompletionResult> {
    const preparedMessages = this.prepareMessages(messages);
    const runtimeMessages = this.toRuntimeMessages(preparedMessages);
    try {
      return await this.completeViaCanonicalRuntime(runtimeMessages, options);
    } catch (canonicalError: unknown) {
      if (!this.legacyAdaptersEnabled) {
        throw canonicalError;
      }
      this.usage.legacyAdapterCompleteCalls += 1;
      this.usage.lastLegacyAdapterCallAt = new Date().toISOString();
      return this.completeViaLegacyAdapters(preparedMessages, options, canonicalError);
    }
  }

  /**
   * Streams completion tokens through the canonical runtime first; the legacy
   * adapter path applies only to explicitly injected registries on failure.
   */
  public async *streamComplete(messages: ChatMessage[], options: CompletionOptions): AsyncIterable<StreamChunk> {
    const preparedMessages = this.prepareMessages(messages);
    const runtimeMessages = this.toRuntimeMessages(preparedMessages);
    try {
      for await (const chunk of this.streamViaCanonicalRuntime(runtimeMessages, options)) {
        yield chunk;
      }
      return;
    } catch (canonicalError: unknown) {
      if (!this.legacyAdaptersEnabled) {
        throw canonicalError;
      }
      this.usage.legacyAdapterStreamCalls += 1;
      this.usage.lastLegacyAdapterCallAt = new Date().toISOString();
      yield* this.streamViaLegacyAdapter(preparedMessages, options);
    }
  }

  /**
   * Returns registered models across all active adapters and dynamic catalogs.
   */
  public listAvailableModels(): string[] {
    return DynamicModelCatalogService.listProviders().flatMap((p) => Object.keys(p.models)).map((id) => id);
  }

  private async completeViaCanonicalRuntime(
    messages: RuntimeChatMessage[],
    options: CompletionOptions,
  ): Promise<CompletionResult> {
    const startTime = Date.now();
    const runtimeResult = await this.llmRuntimeService.chatDetailed(messages, undefined, {
      modelName: options.model,
      signal: options.signal,
    });
    this.usage.canonicalCompleteCalls += 1;

    const mappedToolCalls = this.mapToolCallsToAdapter(runtimeResult);
    const finishReason = this.mapFinishReason(runtimeResult, mappedToolCalls.length > 0);
    const inputTokens = runtimeResult.response.tokens?.input || 0;
    const outputTokens = runtimeResult.response.tokens?.output || 0;
    const costRecord = recordOrNull(runtimeResult.metadata?.cost);

    return {
      content: runtimeResult.response.content || '',
      toolCalls: mappedToolCalls.length > 0 ? mappedToolCalls : undefined,
      finishReason,
      usage: {
        promptTokens: inputTokens,
        completionTokens: outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
      model: options.model,
      provider: runtimeResult.providerName,
      latencyMs: Date.now() - startTime,
      costUsd: typeof costRecord?.estimatedUsd === 'number' ? costRecord.estimatedUsd : 0,
    };
  }

  private async completeViaLegacyAdapters(
    preparedMessages: ChatMessage[],
    options: CompletionOptions,
    canonicalError: unknown,
  ): Promise<CompletionResult> {
    void canonicalError;
    const primaryAdapter = this.registry.resolveAdapterForModel(options.model);
    const candidateAdapters: LLMAdapter[] = [];

    if (primaryAdapter) {
      candidateAdapters.push(primaryAdapter);
    }

    for (const fbId of this.fallbackAdapters) {
      const fbAdapter = this.registry.get(fbId);
      if (fbAdapter && !candidateAdapters.includes(fbAdapter)) {
        candidateAdapters.push(fbAdapter);
      }
    }

    if (candidateAdapters.length === 0) {
      const defaultAdapter = this.registry.getDefault() || this.registry.list()[0];
      if (defaultAdapter) {
        candidateAdapters.push(defaultAdapter);
      }
    }

    let lastError: Error | null = null;

    for (const adapter of candidateAdapters) {
      const isAllowed = this.circuitBreaker.canAttempt(adapter.id);
      if (!isAllowed) {
        continue;
      }

      try {
        const result = await adapter.complete(preparedMessages, options);
        await this.circuitBreaker.recordSuccess(adapter.id);
        return result;
      } catch (error: unknown) {
        const err = asErrorLike(error);
        lastError = err instanceof Error ? err : new Error(err.message);
        await this.circuitBreaker.recordFailure(adapter.id, lastError.message);
      }
    }

    throw new Error(
      `[AgentLLMRuntime] All candidate LLM adapters failed. Last error: ${lastError?.message || 'Unknown error'}`,
    );
  }

  private async *streamViaCanonicalRuntime(
    messages: RuntimeChatMessage[],
    options: CompletionOptions,
  ): AsyncGenerator<StreamChunk> {
    this.usage.canonicalStreamCalls += 1;
    const queue: StreamChunk[] = [];
    let wake: (() => void) | null = null;
    const settled: { done: boolean; error: unknown } = { done: false, error: null };
    const resume = (): void => {
      const pending = wake;
      wake = null;
      pending?.();
    };
    void this.llmRuntimeService.chatDetailed(messages, undefined, {
      modelName: options.model,
      ...(options.signal ? { signal: options.signal } : {}),
      stream: {
        mode: 'auto',
        onEvent: (event) => {
          const chunk = this.toStreamChunk(event);
          if (chunk) {
            queue.push(chunk);
          }
          return undefined;
        },
      },
    }).then(
      (result) => {
        queue.push(this.finalStreamChunk(result));
        settled.done = true;
        resume();
      },
      (error: unknown) => {
        settled.error = error;
        settled.done = true;
        resume();
      },
    );
    for (;;) {
      while (queue.length > 0) {
        const chunk = queue.shift();
        if (chunk) {
          yield chunk;
        }
      }
      if (settled.done) {
        break;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
        if (settled.done || queue.length > 0) {
          wake = null;
          resolve();
        }
      });
    }
    if (settled.error !== null) {
      throw settled.error;
    }
  }

  private async *streamViaLegacyAdapter(messages: ChatMessage[], options: CompletionOptions): AsyncIterable<StreamChunk> {
    let adapter = this.registry.resolveAdapterForModel(options.model);
    if (!adapter) {
      adapter = this.registry.getDefault() || this.registry.list()[0] || null;
    }
    if (!adapter) {
      throw new Error(`[AgentLLMRuntime] No suitable adapter registered for model "${options.model}".`);
    }

    const isAllowed = this.circuitBreaker.canAttempt(adapter.id);
    if (!isAllowed) {
      throw new Error(`[AgentLLMRuntime] Circuit breaker open for adapter "${adapter.id}".`);
    }

    try {
      for await (const chunk of adapter.streamComplete(messages, options)) {
        yield chunk;
      }
      await this.circuitBreaker.recordSuccess(adapter.id);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      await this.circuitBreaker.recordFailure(adapter.id, err.message);
      throw error;
    }
  }

  private toRuntimeMessages(messages: ChatMessage[]): RuntimeChatMessage[] {
    return messages.map((m) => ({
      role: m.role,
      content: m.content,
      toolCalls: m.toolCalls ? m.toolCalls.map((tc) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: typeof tc.function.arguments === 'string'
          ? (() => {
              try {
                return JSON.parse(tc.function.arguments);
              } catch (err) {
                logger.debug(`Failed to parse tool call arguments JSON: ${asErrorLike(err).message}`);
                return {};
              }
            })()
          : (tc.function.arguments || {}),
      })) : undefined,
      toolCallId: m.toolCallId,
    }));
  }

  private mapToolCallsToAdapter(result: LlmRuntimeResult): ToolCall[] {
    return (result.response.toolCalls || []).map((tc) => ({
      id: tc.id || 'call_' + Math.random().toString(36).substring(2, 9),
      type: 'function' as const,
      function: {
        name: tc.name,
        arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.arguments || {}),
      },
    }));
  }

  private mapFinishReason(result: LlmRuntimeResult, hasToolCalls: boolean): CompletionResult['finishReason'] {
    if (hasToolCalls) {
      return 'tool_calls';
    }
    if (result.response.finishReason === 'length') {
      return 'length';
    }
    if (result.response.finishReason === 'content_filter') {
      return 'content_filter';
    }
    return 'stop';
  }

  private toStreamChunk(event: LlmRuntimeStreamEvent): StreamChunk | null {
    if (event.type === 'tool_call_delta') {
      const delta = event.toolCallDelta;
      return {
        deltaText: '',
        ...(delta ? {
          toolCallDeltas: [{
            index: delta.index,
            ...(delta.id ? { id: delta.id } : {}),
            ...(delta.name ? { name: delta.name } : {}),
            ...(delta.argumentsDelta !== undefined
              ? { arguments: delta.argumentsDelta }
              : delta.arguments !== undefined ? { arguments: delta.arguments } : {}),
          }],
        } : {}),
      };
    }
    if (event.type === 'delta') {
      return { deltaText: String(event.delta ?? '') };
    }
    return null;
  }

  private finalStreamChunk(result: LlmRuntimeResult): StreamChunk {
    const mappedToolCalls = this.mapToolCallsToAdapter(result);
    const inputTokens = result.response.tokens?.input || 0;
    const outputTokens = result.response.tokens?.output || 0;
    const finishReason = toStreamFinishReason(this.mapFinishReason(result, mappedToolCalls.length > 0));
    return {
      deltaText: '',
      ...(mappedToolCalls.length > 0 ? {
        toolCallDeltas: mappedToolCalls.map((tc, index) => ({
          index,
          id: tc.id,
          name: tc.function.name,
          arguments: tc.function.arguments,
        })),
      } : {}),
      finishReason,
      usage: {
        promptTokens: inputTokens,
        completionTokens: outputTokens,
        totalTokens: inputTokens + outputTokens,
      },
    };
  }
}

function recordOrNull(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

/** The adapter stream contract has no 'error' finish reason; failures throw instead. */
function toStreamFinishReason(finishReason: CompletionResult['finishReason']): StreamChunk['finishReason'] {
  return finishReason === 'error' ? null : finishReason;
}
