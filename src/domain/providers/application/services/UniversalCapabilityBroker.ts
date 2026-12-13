import { z } from 'zod';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import {
  type ICapabilityCompensationBroker,
  type CapabilityCompensationSummary,
  type CapabilityCompensationReceipt,
  type ICapabilityInterceptor,
  type CapabilityCompensationContext,
  ZAVORTH_TOOL_SPEC_IMMUNE_MARKER,
  ZAVORTH_STRUCTURED_OUTPUT_MARKER,
} from '../../domain/ports/ICapabilityCompensationBroker.js';
export {
  ZAVORTH_TOOL_SPEC_IMMUNE_MARKER,
  ZAVORTH_STRUCTURED_OUTPUT_MARKER,
};
import {
  readProviderControlPlaneOps,
  type DialectLearningSink,
  type ToolCallExtractionOptions,
  type ToolCallingCapabilityTracker,
  type ToolInteractionPlan,
} from '../../../../contracts/runtime/ProviderControlPlaneOpsPort.js';
import { DynamicModelCatalogService, type ModelDefinition } from '../../catalog/DynamicModelCatalogService.js';
import type { ResponseFormat } from '../../../../contracts/runtime/model/index.js';
import type { IVisionDistillerEngine } from '../../domain/ports/IVisionDistillerEngine.js';
import { UniversalVisionDistillerEngine } from './UniversalVisionDistillerEngine.js';
import { StructuredOutputBoundary } from '../../infrastructure/llm/StructuredOutputBoundary.js';
import {
  negotiateConstrainedDecoding,
  type ConstrainedDecodingPlan,
} from '../../infrastructure/llm/constrained/ConstrainedDecodingNegotiator.js';
import {
  CONSTRAINED_DECODING_RECEIPT_METADATA_KEY,
  type ConstrainedDecodingInspectionInputs,
} from '../../domain/contracts/ConstrainedDecoding.js';
import {
  assessToolCallBatch,
  buildToolCallReflectionPrompt,
  isTruncatedToolOutput,
  type ToolCallQualityEntry,
} from '../../infrastructure/llm/ToolCallReflectionPolicy.js';
import { logger } from '../../../../logger.js';

const EMULATION_FORMAT_HINT = '__zavorth_emulated_tools__';

export interface UniversalCapabilityBrokerOptions {
  providerType?: string;
  /** F9: protocol family consumed by constrained-decoding capability inspection. */
  protocolFamily?: string;
  /** F9: deployment-level structured-output support (JSON-schema constraints). */
  structuredOutput?: boolean;
  /** F9: deployment-level native tool support evidence. */
  supportsNativeTools?: boolean;
  /** F9: deployment-level grammar endpoints (GBNF / guided_*). */
  deploymentGrammarSupport?: boolean;
  injectEmulationPrompt?: boolean;
  injectMinimalHint?: boolean;
  compressContext?: boolean;
  modelResolver?: (modelName?: string) => ModelDefinition | null;
  repairRetry?: boolean;
  dialectLearning?: boolean;
  forceStructuredOutput?: boolean;
  enableVisionPolyfill?: boolean;
  debugToolLoop?: boolean;
  visionDistiller?: IVisionDistillerEngine;
}

function buildMinimalHint(tools: ToolDefinition[]): string {
  const toolNames = tools.map((tool) => tool.name).join(', ');
  return [
    EMULATION_FORMAT_HINT,
    `Available tools: ${toolNames}`,
    'To invoke a tool, output: {"tool": "tool_name", "arguments": {...}}',
    'You may call several tools in sequence.',
  ].join('\n');
}

/** Prepared request context shared by both delivery channels (chat and stream). */
interface CanonicalRequestPreparation {
  readonly providerName: string;
  readonly modelName: string | null;
  readonly extraction: ToolCallExtractionOptions | undefined;
  readonly finalMessages: ChatMessage[];
  readonly interceptorCtx: CapabilityCompensationContext;
  /** Request-phase tool-interaction decision reused by the reflection retry. */
  readonly toolPlan?: ToolInteractionPlan;
  /** F9 constrained-decoding plan; null when not requested. */
  readonly constrainedPlan?: ConstrainedDecodingPlan | null;
}

/**
 * Universal Capability Compensation Broker.
 * Decouples agents and user applications from provider limitations:
 * 1. Tool Calling: prompt schema injection + multi-dialect parser + reflection policy (format-aware repair retry, truncation refusal, quality metrics).
 * 2. Structured Output: single validation boundary (shared with the canonical runtime) + 1-turn repair retry.
 * 3. Context Budgeting: dynamic window check via catalog + intelligent compression.
 * 4. Vision & Video Distiller: converts visual images & videos into rich perceptual narratives for text-only models.
 */
export class UniversalCapabilityBroker implements ICapabilityCompensationBroker {
  public readonly name: string;
  protected readonly emulationAdapter = readProviderControlPlaneOps().createToolCallingEmulationAdapter();
  protected readonly tracker: ToolCallingCapabilityTracker;
  protected readonly compressor = readProviderControlPlaneOps().createContextImageCompressor();
  protected readonly dialectLearner: DialectLearningSink;
  protected readonly visionDistiller: IVisionDistillerEngine;
  /** Single JSON validation authority shared with the canonical runtime path. */
  protected readonly structuredOutputBoundary = new StructuredOutputBoundary();
  protected lastSummary: CapabilityCompensationSummary | null = null;
  protected readonly interceptors: ICapabilityInterceptor[] = [];

  constructor(
    protected readonly inner: ILlmProvider,
    protected readonly runtime: UniversalCapabilityBrokerOptions = {},
  ) {
    this.name = inner.name;
    this.tracker = readProviderControlPlaneOps().getToolCallingCapabilityTracker();
    this.dialectLearner = readProviderControlPlaneOps().getDialectLearningService();
    this.visionDistiller = runtime.visionDistiller || new UniversalVisionDistillerEngine();
  }

  public getVisionDistiller(): IVisionDistillerEngine {
    return this.visionDistiller;
  }

  public registerInterceptor(interceptor: ICapabilityInterceptor): void {
    this.interceptors.push(interceptor);
    this.interceptors.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  }

  public getInterceptors(): readonly ICapabilityInterceptor[] {
    return this.interceptors;
  }

  public getLastCompensationSummary(): CapabilityCompensationSummary | null {
    return this.lastSummary;
  }

  protected buildExtractionOptions(tools?: ToolDefinition[]): ToolCallExtractionOptions | undefined {
    if (!tools || tools.length === 0) {
      return undefined;
    }
    return {
      offeredTools: tools.map((tool) => tool.name),
      offeredToolSchemas: new Map(tools.map((tool) => [tool.name.toLowerCase(), tool.parameters])),
    };
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const receipts: CapabilityCompensationReceipt[] = [];
    const prepared = await this.prepareCanonicalRequest(messages, tools, options, receipts);
    const callOptions = this.gateConstrainedDecodingOptions(options, prepared);

    // 5. Upstream execution
    const rawResponse = await this.inner.chat(prepared.finalMessages, tools, callOptions);

    return await this.finalizeCanonicalResponse(rawResponse, prepared, tools, callOptions, receipts);
  }

  /**
   * Shared canonical request preparation: vision polyfill, structured-output
   * injection, tool-calling emulation injection, context budgeting and the
   * request-phase interceptors. Both chat() and streamChat() funnel through
   * this method so the prompt shaping can never diverge between channels.
   */
  protected async prepareCanonicalRequest(
    messages: ChatMessage[],
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    receipts: CapabilityCompensationReceipt[],
  ): Promise<CanonicalRequestPreparation> {
    const providerName = this.name;
    const modelName = options?.modelName || null;
    const modelDef = this.resolveModelDefinition(modelName);
    const toolPlan = tools && tools.length > 0
      ? this.emulationAdapter.resolveToolInteractionPlan({
          observedTrack: this.tracker.getTrack(providerName, modelName),
          forceFullEmulation: this.runtime.injectEmulationPrompt === true,
          forceMinimalHint: this.runtime.injectMinimalHint === true,
        })
      : undefined;
    const constrainedPlan = this.resolveConstrainedDecodingPlan(tools, options, modelDef);

    // 1. Vision & Media Distiller for non-multimodal models
    const visionPrepared = await this.maybeApplyVisionPolyfill(messages, modelDef, receipts);

    // 2. Structured output schema injection
    const structuredOutputPrepared = this.maybeInjectStructuredOutputPrompt(
      visionPrepared,
      options,
      modelDef,
      receipts,
    );

    // 3. Tool Calling emulation injection (skipped when the route honors
    // native constrained tools: schemas already travel in the payload and
    // a textual spec would only compete with them — ADR-058).
    const extraction = this.buildExtractionOptions(tools);
    const injectedMessages = this.maybeInjectEmulationPrompt(
      structuredOutputPrepared,
      tools,
      providerName,
      modelName,
      receipts,
      constrainedPlan?.receipt === 'native_constrained',
    );

    // 4. Context budgeting and compression
    const finalMessages = await this.maybeBudgetAndCompressContext(
      injectedMessages,
      options,
      modelDef,
      receipts,
    );

    // 4b. Pluggable capability interceptors (request phase)
    const interceptorCtx: CapabilityCompensationContext = {
      messages: finalMessages,
      tools,
      options,
      modelId: modelName,
    };
    for (const interceptor of this.interceptors) {
      if (interceptor.interceptRequest) {
        try {
          const receipt = await interceptor.interceptRequest(interceptorCtx);
          if (receipt) {
            receipts.push(receipt);
          }
        } catch (interceptorError: unknown) {
          logger.warn(`[UniversalCapabilityBroker] Interceptor ${interceptor.kind} request failed`, interceptorError);
        }
      }
    }

    return {
      providerName,
      modelName,
      extraction,
      finalMessages,
      toolPlan,
      constrainedPlan,
      interceptorCtx,
    };
  }

  /**
   * Shared canonical post-response finalization: tool-call extraction, the
   * one-turn repair loop, structured-output validation and the response-phase
   * interceptors, ending with the compensation summary. Both delivery
   * channels get identical governance over whatever the model returned.
   */
  protected async finalizeCanonicalResponse(
    rawResponse: LlmResponse,
    prepared: CanonicalRequestPreparation,
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    receipts: CapabilityCompensationReceipt[],
  ): Promise<LlmResponse> {
    const { providerName, modelName, extraction, finalMessages, interceptorCtx } = prepared;

    if (this.runtime.debugToolLoop === true) {
      logger.debug('[Broker] finalize raw', {
        providerName,
        modelName,
        contentLen: rawResponse.content?.length ?? 0,
        thinkingLen: (rawResponse as { thinking?: string }).thinking?.length ?? 0,
        reasoningLen: (rawResponse.metadata?.reasoningContent as string | undefined)?.length ?? 0,
        toolCalls: rawResponse.toolCalls?.length ?? 0,
        finishReason: rawResponse.finishReason,
        contentHead: (rawResponse.content || '').slice(0, 120),
      });
    }

    // 6. Process tool calling extraction
    let processed = this.processResponse(rawResponse, providerName, modelName, extraction, receipts);

    // 7. Tool calling 1-turn repair loop (reflection policy: format-aware prompt, truncation refusal)
    const truncatedToolOutput =
      processed.toolCalls.length === 0 &&
      isTruncatedToolOutput({
        content: processed.content || rawResponse.content || '',
        finishReason: processed.finishReason || rawResponse.finishReason || '',
        offeredTools: extraction?.offeredTools,
      });
    if (truncatedToolOutput) {
      processed = {
        ...processed,
        metadata: {
          ...(processed.metadata || {}),
          toolCallRefusedTruncated: true,
        },
      };
      receipts.push({
        kind: 'tool_calling',
        applied: true,
        reason: 'refused the tool-call repair retry: output was truncated mid tool call',
      });
    } else if (
      processed.toolCalls.length === 0 &&
      tools &&
      tools.length > 0 &&
      this.runtime.repairRetry !== false &&
      readProviderControlPlaneOps().hasLikelyToolIntent(processed.content || rawResponse.content || '', extraction?.offeredTools)
    ) {
      processed = await this.attemptRepairRetry({
        processed,
        finalMessages,
        tools,
        options,
        providerName,
        modelName,
        extraction,
        toolPlan: prepared.toolPlan,
      });
      receipts.push({
        kind: 'tool_calling',
        applied: true,
        reason: 'executed 1-turn repair retry for unrecognized tool dialect',
      });
    }

    // 8. Process structured JSON output validation & auto-repair
    processed = await this.processStructuredOutput(processed, options, finalMessages, receipts, {
      providerId: providerName,
      modelId: modelName,
    });

    // 8a. Constrained decoding execution receipt (F9): records whether the
    // route honored the native constraint or kept the declarative fallback.
    if (prepared.constrainedPlan) {
      processed = {
        ...processed,
        metadata: {
          ...(processed.metadata || {}),
          [CONSTRAINED_DECODING_RECEIPT_METADATA_KEY]: prepared.constrainedPlan.receipt,
        },
      };
    }

    // 8b. Pluggable capability interceptors (response phase)
    for (const interceptor of this.interceptors) {
      if (interceptor.interceptResponse) {
        try {
          const interceptResult = await interceptor.interceptResponse(processed, interceptorCtx);
          processed = interceptResult.response;
          if (interceptResult.receipt) {
            receipts.push(interceptResult.receipt);
          }
        } catch (interceptorError: unknown) {
          logger.warn(`[UniversalCapabilityBroker] Interceptor ${interceptor.kind} response failed`, interceptorError);
        }
      }
    }

    this.lastSummary = {
      compensated: receipts.some((r) => r.applied),
      receipts,
    };

    return processed;
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    // Providers without a native stream have no incremental path at all: the
    // whole answer arrives at once. Delegate to chat() so this fallback flows
    // through the exact same canonical governance (extraction, repair retry,
    // structured output, interceptors) instead of a partial shortcut.
    if (!this.inner.streamChat) {
      const response = await this.chat(messages, tools, options);
      yield {
        type: 'done',
        done: true,
        response: {
          ...response,
          metadata: {
            ...(response.metadata || {}),
            emulatedToolCallingStreamFallback: true,
          },
        },
      };
      return;
    }

    const receipts: CapabilityCompensationReceipt[] = [];
    const prepared = await this.prepareCanonicalRequest(messages, tools, options, receipts);
    const callOptions = this.gateConstrainedDecodingOptions(options, prepared);
    const stream = this.inner.streamChat(prepared.finalMessages, tools, callOptions);
    let terminalDoneEmitted = false;
    let fallbackResponse: LlmResponse | null = null;
    const guardEmulatedMarkup = Boolean(
      tools && tools.length > 0 && prepared.constrainedPlan?.receipt !== 'native_constrained',
    );
    let bufferingToolMarkup = false;
    let bufferedRawDelta = '';

    const mayStartToolMarkup = (text: string): boolean => {
      const trimmed = text.trimStart();
      return (
        trimmed.includes('<tool_call') ||
        trimmed.includes('<function') ||
        trimmed.includes('{"tool"') ||
        trimmed.includes('```json') ||
        trimmed.endsWith('<') ||
        trimmed.endsWith('{') ||
        trimmed.endsWith('`')
      );
    };

    for await (const event of stream) {
      if (event.type === 'done' && event.response) {
        terminalDoneEmitted = true;
        const finalized = await this.finalizeCanonicalResponse(event.response, prepared, tools, callOptions, receipts);
        if (bufferingToolMarkup && !finalized.toolCalls?.length && bufferedRawDelta) {
          yield { type: 'delta', delta: bufferedRawDelta };
        }
        yield { ...event, response: finalized };
        continue;
      }
      if (event.response) {
        fallbackResponse = event.response;
      }
      if (guardEmulatedMarkup && event.type === 'delta' && typeof event.delta === 'string') {
        if (bufferingToolMarkup) {
          bufferedRawDelta += event.delta;
          continue;
        }
        if (mayStartToolMarkup(event.delta)) {
          bufferingToolMarkup = true;
          bufferedRawDelta = event.delta;
          continue;
        }
      }
      yield event;
    }

    if (!terminalDoneEmitted && fallbackResponse) {
      const finalized = await this.finalizeCanonicalResponse(fallbackResponse, prepared, tools, callOptions, receipts);
      if (bufferingToolMarkup && !finalized.toolCalls?.length && bufferedRawDelta) {
        yield { type: 'delta', delta: bufferedRawDelta };
      }
      yield {
        type: 'done',
        done: true,
        response: finalized,
      };
    }
  }

  protected resolveModelDefinition(modelName?: string | null): ModelDefinition | null {
    if (!modelName) return null;
    if (this.runtime.modelResolver) {
      return this.runtime.modelResolver(modelName);
    }
    const providerId = this.runtime.providerType || this.name;
    try {
      return DynamicModelCatalogService.getModel(modelName, providerId);
    } catch {
      return null;
    }
  }

  /**
   * Resolves the constrained-decoding plan for one call. Additive to the
   * compensation pipeline: it only decides whether the route can honor a
   * native constraint ('native_constrained') or must keep the declarative
   * dialect path ('dsl_fallback').
   */
  protected resolveConstrainedDecodingPlan(
    tools: ToolDefinition[] | undefined,
    options: ProviderChatOptions | undefined,
    modelDef: ModelDefinition | null,
  ): ConstrainedDecodingPlan | null {
    const inspection: ConstrainedDecodingInspectionInputs = {
      protocolFamily: this.runtime.protocolFamily,
      structuredOutput: modelDef?.structured_output ?? this.runtime.structuredOutput,
      supportsNativeTools: modelDef?.tool_call ?? this.runtime.supportsNativeTools,
      deploymentGrammarSupport: this.runtime.deploymentGrammarSupport,
    };
    const callerRequest = options?.constrainedDecoding;
    if (callerRequest?.enabled) {
      return negotiateConstrainedDecoding({ request: callerRequest, tools, inspection });
    }
    // ADR-058: general chat callers never set constrainedDecoding, but
    // native tools are only attached by adapters when the flag travels.
    // When tools are present and the route declares native tool support,
    // synthesize the request here — the single negotiation owner — instead
    // of silently downgrading every turn to textual emulation.
    const observedTrack = this.tracker.getTrack(this.name, modelDef?.id || null);
    if (
      tools &&
      tools.length > 0 &&
      inspection.supportsNativeTools !== false &&
      observedTrack !== 'emulated'
    ) {
      return negotiateConstrainedDecoding({ request: { enabled: true }, tools, inspection });
    }
    return null;
  }

  /**
   * F9 execution gate: the native constraint only travels to the inner route
   * when negotiation resolved a native mechanism. On 'dsl_fallback' the
   * declarative dialect pipeline owns execution (per the negotiation
   * contract), so forwarding the request would force a native answer on a
   * route that cannot consume it — losing the tool call the emulation
   * pipeline would otherwise capture.
   */
  protected gateConstrainedDecodingOptions(
    options: ProviderChatOptions | undefined,
    prepared: CanonicalRequestPreparation,
  ): ProviderChatOptions | undefined {
    if (prepared.constrainedPlan?.receipt === 'native_constrained') {
      // ADR-058: the broker may have synthesized the request (caller did
      // not set it); the flag must travel so the inner adapter attaches
      // native tools instead of dropping them silently.
      return options?.constrainedDecoding
        ? options
        : { ...(options ?? {}), constrainedDecoding: { enabled: true } };
    }
    if (!options?.constrainedDecoding) {
      return options;
    }
    const { constrainedDecoding: _nativeConstraintDropped, ...rest } = options;
    return rest;
  }

  protected async maybeApplyVisionPolyfill(
    messages: ChatMessage[],
    modelDef: ModelDefinition | null,
    receipts: CapabilityCompensationReceipt[],
  ): Promise<ChatMessage[]> {
    const hasMedia = messages.some((m) => m.inlineData && m.inlineData.length > 0);
    if (!hasMedia) {
      return messages;
    }

    const supportsVision = modelDef?.attachment ?? false;
    if (supportsVision) {
      return messages;
    }

    receipts.push({
      kind: 'vision_polyfill',
      applied: true,
      reason: 'target model lacks native multimodal vision; converting image/video payload to distilled perceptual scene descriptors',
    });

    const updatedMessages: ChatMessage[] = [];
    for (const message of messages) {
      if (!message.inlineData || message.inlineData.length === 0) {
        updatedMessages.push(message);
        continue;
      }

      const descriptors: string[] = [];
      for (let i = 0; i < message.inlineData.length; i++) {
        const item = message.inlineData[i];
        if (item.mimeType.startsWith('video/')) {
          const distilled = await this.visionDistiller.distillVideo({
            videoPathOrUrl: item.data,
            mimeType: item.mimeType,
            promptHint: typeof message.content === 'string' ? message.content : undefined,
          });
          descriptors.push(
            `[Attached Video ${i + 1}: ${item.mimeType}]\n${distilled.description}`,
          );
        } else {
          const distilled = await this.visionDistiller.distillImage({
            data: item.data,
            mimeType: item.mimeType,
            promptHint: typeof message.content === 'string' ? message.content : undefined,
          });
          descriptors.push(
            `[Attached Image ${i + 1}: ${item.mimeType}, size: ~${Math.round((item.data.length * 0.75) / 1024)} KB]\n${distilled.description}`,
          );
        }
      }

      const textAddition = descriptors.join('\n\n');
      updatedMessages.push({
        ...message,
        content: message.content ? `${message.content}\n\n${textAddition}` : textAddition,
        inlineData: undefined,
      });
    }

    return updatedMessages;
  }

  protected maybeInjectStructuredOutputPrompt(
    messages: ChatMessage[],
    options?: ProviderChatOptions,
    modelDef?: ModelDefinition | null,
    receipts?: CapabilityCompensationReceipt[],
  ): ChatMessage[] {
    const isJsonRequested =
      (options as Record<string, unknown> | undefined)?.responseFormat &&
      typeof (options as Record<string, unknown>).responseFormat === 'object' &&
      ((options as Record<string, unknown>).responseFormat as { type?: string }).type === 'json_object';
    const schema = (options as Record<string, unknown> | undefined)?.responseSchema as
      | Record<string, unknown>
      | undefined;

    if (!isJsonRequested && !schema && !this.runtime.forceStructuredOutput) {
      return messages;
    }

    if (modelDef?.structured_output && !this.runtime.forceStructuredOutput) {
      return messages;
    }

    receipts?.push({
      kind: 'structured_output',
      applied: true,
      reason: 'target model does not guarantee native JSON schema; injecting structured format specification',
    });

    const schemaStr = schema ? JSON.stringify(schema, null, 2) : '{"key": "value"}';
    const instructions = [
      ZAVORTH_STRUCTURED_OUTPUT_MARKER,
      'CRITICAL: You MUST respond ONLY with a valid JSON object matching the following schema:',
      schemaStr,
      'Do not output markdown explanations or prose outside the JSON block.',
      ZAVORTH_STRUCTURED_OUTPUT_MARKER,
    ].join('\n');

    const systemIndex = messages.findIndex((m) => m.role === 'system');
    if (systemIndex < 0) {
      return [{ role: 'system', content: instructions }, ...messages];
    }

    const system = messages[systemIndex];
    if (system?.content && system.content.includes(ZAVORTH_STRUCTURED_OUTPUT_MARKER)) {
      return messages;
    }

    const updated = [...messages];
    updated[systemIndex] = {
      ...system,
      content: system.content ? `${system.content}\n\n${instructions}` : instructions,
    };
    return updated;
  }

  protected maybeInjectEmulationPrompt(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    providerName?: string,
    modelName?: string | null,
    receipts?: CapabilityCompensationReceipt[],
    skipForNativeTools = false,
  ): ChatMessage[] {
    if (skipForNativeTools) {
      return messages;
    }
    if (!tools || tools.length === 0) {
      return messages;
    }
    const plan = this.emulationAdapter.resolveToolInteractionPlan({
      observedTrack: this.tracker.getTrack(providerName || this.name, modelName),
      forceFullEmulation: this.runtime.injectEmulationPrompt === true,
      forceMinimalHint: this.runtime.injectMinimalHint === true,
    });
    if (plan.injection === 'none') {
      return messages;
    }

    receipts?.push({
      kind: 'tool_calling',
      applied: true,
      reason: `injected ${plan.injection === 'full' ? 'full emulation prompt' : 'minimal hint'} for track: ${plan.track.toLowerCase()}`,
    });

    const rawSpec = plan.injection === 'full'
      ? this.emulationAdapter.buildPromptToolSpecifications(tools, plan.emulationFormat)
      : buildMinimalHint(tools);
    if (!rawSpec) {
      return messages;
    }
    const spec = `${ZAVORTH_TOOL_SPEC_IMMUNE_MARKER}\n${rawSpec}\n${ZAVORTH_TOOL_SPEC_IMMUNE_MARKER}`;
    const systemIndex = messages.findIndex((message) => message.role === 'system');
    if (systemIndex < 0) {
      return [{ role: 'system', content: spec }, ...messages];
    }
    const system = messages[systemIndex];
    if (!system) {
      return messages;
    }
    if (
      system.content !== null &&
      (system.content.includes(ZAVORTH_TOOL_SPEC_IMMUNE_MARKER) ||
        system.content.includes(EMULATION_FORMAT_HINT))
    ) {
      return messages;
    }
    const updated = [...messages];
    updated[systemIndex] = {
      ...system,
      content: system.content === null ? spec : `${system.content}\n\n${spec}`,
    };
    return updated;
  }

  protected async maybeBudgetAndCompressContext(
    messages: ChatMessage[],
    options?: ProviderChatOptions,
    modelDef?: ModelDefinition | null,
    receipts?: CapabilityCompensationReceipt[],
  ): Promise<ChatMessage[]> {
    if (!this.runtime.compressContext && !modelDef?.supportsImageCompression) {
      return messages;
    }
    const modelName = options?.modelName;
    const providerId = this.runtime.providerType || this.name;
    if (!modelDef?.supportsImageCompression) {
      return messages;
    }
    try {
      const result = await this.compressor.compress(messages, {
        modelName,
        providerId: modelDef.providerId || providerId,
      });
      if (result.totalBlocksCompressed > 0) {
        receipts?.push({
          kind: 'context_budget',
          applied: true,
          reason: `compressed ${result.totalBlocksCompressed} visual blocks in context`,
        });
        return result.compressedMessages;
      }
      return messages;
    } catch {
      return messages;
    }
  }

  protected processResponse(
    response: LlmResponse,
    providerName: string,
    modelName: string | null,
    extraction?: ToolCallExtractionOptions,
    receipts?: CapabilityCompensationReceipt[],
  ): LlmResponse {
    const offeredNames = extraction?.offeredTools;
    const hadNative = response.toolCalls.length > 0;
    if (hadNative) {
      this.tracker.record({ providerName, modelName, hadNativeToolCalls: true, hadEmulatedToolCalls: false });
      return response;
    }
    const content = response.content || '';
    const parsed = this.emulationAdapter.extractToolInvocations(content, extraction);
    const hadEmulated = parsed.hasToolCalls;
    const assessment = assessToolCallBatch({
      parsed,
      truncated: isTruncatedToolOutput({
        content,
        finishReason: response.finishReason,
        offeredTools: offeredNames,
      }),
    });
    this.tracker.record({
      providerName,
      modelName,
      hadNativeToolCalls: false,
      hadEmulatedToolCalls: hadEmulated,
      dialect: parsed.dialects[0] ?? null,
    });
    if (!hadEmulated) {
      if (offeredNames && readProviderControlPlaneOps().hasLikelyToolIntent(content, offeredNames)) {
        if (this.runtime.dialectLearning !== false) {
          try {
            this.dialectLearner.recordObservation({ providerName, modelName, rawText: content });
          } catch (err: unknown) {
            logger.warn('[UniversalCapabilityBroker] Failed to record dialect observation:', err);
          }
        }
        return this.attachToolCallQuality(
          {
            ...response,
            metadata: {
              ...(response.metadata || {}),
              toolIntentUnparsed: true,
              toolIntentDroppedByGrounding: parsed.droppedByGrounding,
            },
          },
          assessment.quality,
        );
      }
      return this.attachToolCallQuality(response, assessment.quality);
    }
    receipts?.push({
      kind: 'tool_calling',
      applied: true,
      reason: `extracted ${parsed.toolCalls.length} emulated tool call(s)`,
    });
    return this.attachToolCallQuality(
      {
        ...response,
        content: typeof parsed.cleanConversationalText === 'string' ? parsed.cleanConversationalText : content,
        toolCalls: parsed.toolCalls.map((invocation) => ({
          id: invocation.id,
          name: invocation.name,
          arguments: invocation.parameters,
        })),
        finishReason: 'tool_calls',
        metadata: {
          ...(response.metadata || {}),
          emulatedToolCalling: true,
          emulatedToolCount: parsed.toolCalls.length,
          emulatedDialect: parsed.dialects[0] ?? null,
          emulatedDroppedByGrounding: parsed.droppedByGrounding,
          emulatedCallReceipts: parsed.receipts,
        },
      },
      assessment.quality,
    );
  }

  /**
   * Attaches the reflection-quality entry only when the response carries
   * tool-call signal, keeping ordinary answers free of bookkeeping metadata.
   */
  protected attachToolCallQuality(response: LlmResponse, quality: ToolCallQualityEntry): LlmResponse {
    const hasSignal =
      quality.executable > 0 ||
      quality.droppedInvalidName > 0 ||
      quality.argumentsUnparsed > 0 ||
      quality.truncated;
    if (!hasSignal) {
      return response;
    }
    return {
      ...response,
      metadata: {
        ...(response.metadata || {}),
        toolCallQuality: quality,
      },
    };
  }

  protected async attemptRepairRetry(args: {
    processed: LlmResponse;
    finalMessages: ChatMessage[];
    tools: ToolDefinition[];
    options?: ProviderChatOptions;
    providerName: string;
    modelName: string | null;
    extraction?: ToolCallExtractionOptions;
    toolPlan?: ToolInteractionPlan;
  }): Promise<LlmResponse> {
    const toolNames = args.extraction?.offeredTools || args.tools.map((tool) => tool.name);
    const retryMessages: ChatMessage[] = [
      ...args.finalMessages,
      { role: 'assistant', content: args.processed.content || '' },
      {
        role: 'user',
        content: buildToolCallReflectionPrompt({
          format: args.toolPlan?.emulationFormat,
          toolNames,
        }),
      },
    ];

    try {
      const retryResponse = await this.inner.chat(retryMessages, args.tools, args.options);
      const processedRetry = this.processResponse(
        retryResponse,
        args.providerName,
        args.modelName,
        args.extraction,
      );
      if (processedRetry.toolCalls.length > 0) {
        return {
          ...processedRetry,
          metadata: {
            ...(processedRetry.metadata || {}),
            repairedViaPromptRerun: true,
          },
        };
      }
    } catch (err: unknown) {
      logger.warn('[UniversalCapabilityBroker] Repair retry failed; returning original response:', err);
    }

    return {
      ...args.processed,
      metadata: {
        ...(args.processed.metadata || {}),
        repairRetryAttempted: true,
      },
    };
  }

  protected async processStructuredOutput(
    response: LlmResponse,
    options?: ProviderChatOptions,
    messages?: ChatMessage[],
    receipts?: CapabilityCompensationReceipt[],
    identity?: { providerId?: string; modelId?: string | null },
  ): Promise<LlmResponse> {
    const isJsonRequested =
      (options as Record<string, unknown> | undefined)?.responseFormat &&
      typeof (options as Record<string, unknown>).responseFormat === 'object' &&
      ((options as Record<string, unknown>).responseFormat as { type?: string }).type === 'json_object';
    const schema = (options as Record<string, unknown> | undefined)?.responseSchema as
      | Record<string, unknown>
      | undefined;

    if (!isJsonRequested && !schema) {
      return response;
    }

    const rawContent = response.content || '';
    const responseFormat: ResponseFormat = {
      name: 'structured_output',
      jsonSchema: schema ?? {},
    };
    const validate = (content: string) =>
      this.structuredOutputBoundary.validate({
        content,
        responseFormat,
        providerId: identity?.providerId || this.runtime.providerType || this.name,
        modelId: identity?.modelId || '',
      });

    try {
      const validation = validate(rawContent);
      receipts?.push({
        kind: 'structured_output',
        applied: true,
        reason: 'successfully validated structured JSON output',
      });
      return {
        ...response,
        content: validation.normalizedText,
        metadata: {
          ...(response.metadata || {}),
          ...(validation.repaired ? { structuredOutputRepaired: true } : {}),
          structuredOutputValid: true,
        },
      };
    } catch (err: unknown) {
      const validationError = err instanceof Error ? err.message : 'Invalid JSON';
      // 1-turn repair retry for unparseable or schema-violating JSON
      if (this.runtime.repairRetry !== false && messages) {
        const retryMessages: ChatMessage[] = [
          ...messages,
          { role: 'assistant', content: rawContent },
          {
            role: 'user',
            content: `Your previous response failed structured-output validation (${validationError}). Return ONLY the valid JSON object matching the requested schema, without markdown or formatting.`,
          },
        ];
        try {
          const retryResp = await this.inner.chat(retryMessages, undefined, options);
          const retryValidation = validate(retryResp.content || '');
          receipts?.push({
            kind: 'structured_output',
            applied: true,
            reason: 'repaired invalid JSON output on 1-turn retry',
          });
          return {
            ...retryResp,
            content: retryValidation.normalizedText,
            metadata: {
              ...(retryResp.metadata || {}),
              structuredOutputRepaired: true,
              structuredOutputValid: true,
            },
          };
        } catch (error) { logger.debug('Fall back to original on failure', error); }
      }

      return {
        ...response,
        metadata: {
          ...(response.metadata || {}),
          structuredOutputValid: false,
          structuredOutputError: validationError,
        },
      };
    }
  }
}
