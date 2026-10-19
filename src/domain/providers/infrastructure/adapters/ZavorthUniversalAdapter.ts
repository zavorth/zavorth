import type { AdapterConfig } from '../protocols/ProtocolAdapter.js';
import { ProtocolRegistry } from '../protocols/ProtocolRegistry.js';
import { clampReasoningEffort, type ModelCapabilities } from '../protocols/ModelCapabilities.js';
import { estimateUsageCostUsd, buildUsageCostBreakdown, type TokenUsage } from '../protocols/ProviderCost.js';
import { withProviderErrorDetails, redactProviderSecrets } from '../protocols/ProviderFailure.js';
import { resolveCallAuth, type ResolvedCallAuth } from '../auth/resolveCallAuth.js';
import { getCredentialPool, type CredentialPool } from '../auth/CredentialPool.js';
import {
  decideImageDelivery,
  messagesContainImages,
  type ImageInputMode,
} from '../vision/ImageInputRouter.js';
import { resolveVisionWithOptionalLive } from '../catalog/ModelCapabilitiesSource.js';
import {
  getImageDescriber,
  isVisionDescriptionActive,
} from '../vision/ImageDescriberService.js';
import {
  getMediaContentNegotiator,
  isMultimodalRejectionError,
  markMultimodalFallbackRequired,
  isMultimodalFallbackRequired,
  type MediaNegotiationTarget,
} from '../negotiation/MediaContentNegotiator.js';
import { logger } from '../../../../logger.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition
} from '../../domain/ports/ILanguageModelProvider.js';

export class ZavorthUniversalAdapter implements ILlmProvider {
  public readonly name: string;
  private readonly config: AdapterConfig;
  private readonly protocolId: string;

  constructor(config: AdapterConfig) {
    this.name = config.providerId;
    this.config = { ...config };
    this.protocolId = config.protocol.toLowerCase().trim();
    if (!ProtocolRegistry.has(this.protocolId)) {
      throw new Error(
        `Protocol '${config.protocol}' is not registered. ` +
        `Available protocols: ${ProtocolRegistry.list().join(', ')}`
      );
    }
  }

  private warnedVision = false;
  private warnedVisionFallback = false;
  private liveVisionChecked = false;
  private liveVisionSupported = false;

  private resolveAdapter() {
    const adapter = ProtocolRegistry.get(this.protocolId);
    if (!adapter) {
      throw new Error(`Protocol '${this.config.protocol}' is not registered.`);
    }
    return adapter;
  }

  getModelCapabilities(): ModelCapabilities | null {
    return this.config.modelCapabilities ?? null;
  }

  private effectiveOptions(
    options: ProviderChatOptions | undefined,
  ): ProviderChatOptions | undefined {
    const caps = this.config.modelCapabilities;
    if (!caps) {
      return options;
    }
    if (!caps.omitTemperature && options?.reasoningEffort === undefined) {
      return options;
    }
    const out: ProviderChatOptions = { ...(options ?? {}) };
    if (caps.omitTemperature && out.temperature !== undefined) {
      delete out.temperature;
    }
    if (out.reasoningEffort !== undefined) {
      const clamped = clampReasoningEffort(out.reasoningEffort, caps.reasoningVocabulary);
      if (clamped === undefined) {
        delete out.reasoningEffort;
      } else {
        out.reasoningEffort = clamped;
      }
    }
    return out;
  }

  private applyCapabilitiesToMessages(messages: ChatMessage[]): ChatMessage[] {
    const caps = this.config.modelCapabilities;
    const cacheSupported = caps?.promptCaching ?? false;
    const needsStrip = messages.some((m) => m.cacheBreakpoint === true);
    if (needsStrip && !cacheSupported) {
      return messages.map((m) =>
        m.cacheBreakpoint ? { ...m, cacheBreakpoint: undefined } : m,
      );
    }
    return messages;
  }

  private getNegotiationTarget(options?: ProviderChatOptions): MediaNegotiationTarget {
    const vision = Boolean(this.config.modelCapabilities?.vision || this.liveVisionSupported);
    return {
      providerId: this.config.providerId,
      modelId: this.config.defaultModel,
      protocol: this.config.protocol,
      sessionId: options?.sessionId,
      modelSupportsVision: vision,
    };
  }

  private async negotiateMediaContent(
    messages: ChatMessage[],
    options?: ProviderChatOptions,
    forceTextFallback = false,
  ): Promise<ChatMessage[]> {
    const mode = this.config.imageInputMode ?? 'auto';
    if (!this.liveVisionChecked && mode === 'auto' && this.config.pluginVision !== false) {
      await this.resolveEffectiveVision(mode);
    }
    const target = this.getNegotiationTarget(options);
    const negotiator = getMediaContentNegotiator();
    const result = await negotiator.negotiate(
      messages,
      target,
      options,
      forceTextFallback || mode === 'text',
    );
    return result.messages;
  }

  private async routeImageContent(messages: ChatMessage[]): Promise<ChatMessage[]> {
    return this.negotiateMediaContent(messages);
  }

  /**
   * Effective vision support for image routing: static capabilities first,
   * then a single flag-gated live catalog check per adapter in auto mode.
   * Explicit plugin vision=false vetoes the live upgrade.
   */  private async resolveEffectiveVision(mode: ImageInputMode): Promise<boolean> {
    if (this.config.modelCapabilities?.vision) {
      return true;
    }
    if (this.liveVisionSupported) {
      return true;
    }
    if (mode !== 'auto' || this.liveVisionChecked || this.config.pluginVision === false) {
      return false;
    }
    this.liveVisionChecked = true;
    const live = await resolveVisionWithOptionalLive({
      providerId: this.config.providerId,
      modelId: this.config.defaultModel,
      protocol: this.config.protocol,
      pluginVision: this.config.pluginVision,
    });
    if (live.vision) {
      this.liveVisionSupported = true;
      logger.debug(
        '[Provider] Catalog evidence confirmed vision support; sending images natively.',
        { provider: this.config.providerId, model: this.config.defaultModel, source: live.source },
      );
      return true;
    }
    return false;
  }

  private emitMetrics(
    operation: 'chat' | 'streamChat' | 'healthCheck',
    startTimeMs: number,
    success: boolean,
    error?: string,
    tokensUsed?: TokenUsage
  ): void {
    const endTimeMs = Date.now();
    this.config.onMetrics?.({
      providerId: this.config.providerId,
      operation,
      startTimeMs,
      endTimeMs,
      latencyMs: endTimeMs - startTimeMs,
      success,
      error,
      tokensUsed,
      estimatedCostUsd: estimateUsageCostUsd(tokensUsed, this.config.unitPrices),
      estimatedCostBreakdown: buildUsageCostBreakdown(tokensUsed, this.config.unitPrices) ?? undefined,
    });
  }

  /** Security invariant: credentials never cross the error boundary unredacted. */
  private collectSecretCandidates(config: AdapterConfig): string[] {
    const candidates: string[] = [];
    if (config.apiKey) {
      candidates.push(config.apiKey);
    }
    const headers = config.extra?.['headers'];
    if (headers && typeof headers === 'object' && !Array.isArray(headers)) {
      for (const value of Object.values(headers as Record<string, string>)) {
        if (typeof value === 'string') {
          candidates.push(value);
          const bearer = /^Bearer\s+(.+)$/i.exec(value);
          if (bearer?.[1]) {
            candidates.push(bearer[1]);
          }
        }
      }
    }
    return candidates;
  }

  private enrichError(error: unknown): unknown {
    if (!(error instanceof Error)) {
      return error;
    }
    const redactor = (value: string): string => redactProviderSecrets(value, this.collectSecretCandidates(this.config));
    if (typeof error.message === 'string') {
      try {
        error.message = redactor(error.message);
      } catch {
        // Getter-only message (standard in SDK/fetch error classes): skip
        // redaction instead of crashing the error path and masking the
        // original provider error behind a TypeError.
      }
    }
    const details = this.resolveAdapter().classifyError?.(error);
    return withProviderErrorDetails(error, details ?? {});
  }

  private poolPromise?: Promise<CredentialPool | null>;

  private pool(): Promise<CredentialPool | null> {
    this.poolPromise ??= getCredentialPool();
    return this.poolPromise;
  }

  private async resolveAuthForCall(): Promise<ResolvedCallAuth> {
    return resolveCallAuth(this.config, await this.pool());
  }

  private async reportPoolSuccess(poolEntryId: string | undefined): Promise<void> {
    if (poolEntryId === undefined) {
      return;
    }
    (await this.pool())?.markSuccess(poolEntryId);
  }

  private async reportPoolFailure(poolEntryId: string | undefined, enriched: unknown): Promise<void> {
    if (poolEntryId === undefined) {
      return;
    }
    const category =
      enriched instanceof Error ? (enriched as Error & { category?: string }).category : undefined;
    if (category !== 'auth') {
      return;
    }
    (await this.pool())?.markAuthFailure(poolEntryId);
  }

  async chat(
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): Promise<LlmResponse> {
    const startTimeMs = Date.now();
    const hooks = this.config.hooks;
    let poolEntryId: string | undefined;
    try {
      const hookedMessages = hooks?.transformMessages
        ? hooks.transformMessages(messages, this.config.providerId)
        : messages;
      const negotiatedMessages = await this.negotiateMediaContent(hookedMessages, options);
      const finalMessages = this.applyCapabilitiesToMessages(negotiatedMessages);
      const finalOptions = this.effectiveOptions(options);
      const auth = await this.resolveAuthForCall();
      poolEntryId = auth.poolEntryId;
      const callConfig = auth.callConfig;
      const adapter = this.resolveAdapter();
      let response: LlmResponse;
      try {
        response = await adapter.chat(callConfig, finalMessages, tools, finalOptions);
      } catch (error) {
        const target = this.getNegotiationTarget(options);
        const hasMedia = messages.some((m) => m.inlineData && m.inlineData.length > 0);
        if (isMultimodalRejectionError(error) && !isMultimodalFallbackRequired(target) && hasMedia) {
          logger.warn(
            '[ContentNegotiation] Remote endpoint returned HTTP 400 multimodal rejection. Activating optimistic rollback in the same turn.',
            { provider: this.config.providerId, model: this.config.defaultModel },
          );
          markMultimodalFallbackRequired(target);
          const rollbackNegotiated = await this.negotiateMediaContent(hookedMessages, options, true);
          const rollbackMessages = this.applyCapabilitiesToMessages(rollbackNegotiated);
          response = await adapter.chat(callConfig, rollbackMessages, tools, finalOptions);
        } else if (hooks?.handleError && error instanceof Error) {
          response = await hooks.handleError(error, this.config.providerId, () =>
            adapter.chat(callConfig, finalMessages, tools, finalOptions)
          );
        } else {
          throw error;
        }
      }
      await this.reportPoolSuccess(poolEntryId);
      this.emitMetrics('chat', startTimeMs, true, undefined, response.tokens);
      return response;
    } catch (error) {
      const enriched = this.enrichError(error);
      await this.reportPoolFailure(poolEntryId, enriched);
      this.emitMetrics(
        'chat',
        startTimeMs,
        false,
        enriched instanceof Error ? enriched.message : String(enriched)
      );
      throw enriched;
    }
  }

  async *streamChat(
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined
  ): AsyncIterable<LlmStreamEvent> {
    const startTimeMs = Date.now();
    const hooks = this.config.hooks;
    const hookedMessages = hooks?.transformMessages
      ? hooks.transformMessages(messages, this.config.providerId)
      : messages;
    const negotiatedMessages = await this.negotiateMediaContent(hookedMessages, options);
    const finalMessages = this.applyCapabilitiesToMessages(negotiatedMessages);
    const finalOptions = this.effectiveOptions(options);
    const auth = await this.resolveAuthForCall();
    const poolEntryId = auth.poolEntryId;
    const callConfig = auth.callConfig;
    const adapter = this.resolveAdapter();
    try {
      try {
        yield* adapter.streamChat(callConfig, finalMessages, tools, finalOptions);
      } catch (error) {
        const target = this.getNegotiationTarget(options);
        const hasMedia = messages.some((m) => m.inlineData && m.inlineData.length > 0);
        if (isMultimodalRejectionError(error) && !isMultimodalFallbackRequired(target) && hasMedia) {
          logger.warn(
            '[ContentNegotiation] Remote stream returned HTTP 400 multimodal rejection. Activating optimistic rollback in the same turn.',
            { provider: this.config.providerId, model: this.config.defaultModel },
          );
          markMultimodalFallbackRequired(target);
          const rollbackNegotiated = await this.negotiateMediaContent(hookedMessages, options, true);
          const rollbackMessages = this.applyCapabilitiesToMessages(rollbackNegotiated);
          yield* adapter.streamChat(callConfig, rollbackMessages, tools, finalOptions);
        } else {
          throw error;
        }
      }
      await this.reportPoolSuccess(poolEntryId);
      this.emitMetrics('streamChat', startTimeMs, true);
    } catch (error) {
      const enriched = this.enrichError(error);
      await this.reportPoolFailure(poolEntryId, enriched);
      this.emitMetrics(
        'streamChat',
        startTimeMs,
        false,
        enriched instanceof Error ? enriched.message : String(enriched)
      );
      throw enriched;
    }
  }

  async healthCheck(): Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; latencyMs: number; error?: string }> {
    const startTimeMs = Date.now();
    try {
      const adapter = this.resolveAdapter();
      if (adapter.healthCheck) {
        const result = await adapter.healthCheck(this.config);
        this.emitMetrics('healthCheck', startTimeMs, result.reachable);
        return result.reachable
          ? { status: 'healthy', latencyMs: result.latencyMs }
          : { status: 'unhealthy', latencyMs: result.latencyMs, error: 'Endpoint unreachable' };
      }
      if (adapter.fetchModels) {
        await adapter.fetchModels(this.config);
        const latencyMs = Date.now() - startTimeMs;
        this.emitMetrics('healthCheck', startTimeMs, true);
        return { status: 'healthy', latencyMs };
      }
      const latencyMs = Date.now() - startTimeMs;
      this.emitMetrics('healthCheck', startTimeMs, true);
      return { status: 'healthy', latencyMs };
    } catch (error) {
      const latencyMs = Date.now() - startTimeMs;
      const message = error instanceof Error ? error.message : String(error);
      this.emitMetrics('healthCheck', startTimeMs, false, message);
      return { status: 'unhealthy', latencyMs, error: message };
    }
  }

  getProtocol(): string {
    return this.config.protocol;
  }

  getBaseUrl(): string {
    return this.config.baseUrl;
  }

  getDefaultModel(): string {
    return this.config.defaultModel;
  }
}
