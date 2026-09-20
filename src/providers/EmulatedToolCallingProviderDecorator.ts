import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from './ILlmProvider.js';
import {
  ZavorthUniversalToolCallingAdapterService,
  hasLikelyToolIntent,
  type ExtractionOptions,
} from '../services/llm/emulation/ZavorthUniversalToolCallingAdapterService.js';
import { ModelToolCallingCapabilityTracker } from '../services/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../services/llm/emulation/DialectLearningService.js';
import { ContextImageCompressor } from '../services/llm/compression/ContextImageCompressor.js';
import { logger } from '../logger.js';

import { DynamicModelCatalogService, type ModelDefinition } from '../services/providers/catalog/DynamicModelCatalogService.js';

export const ZAVORTH_TOOL_SPEC_IMMUNE_MARKER = '<!-- zavorth:immune-tool-spec -->';
const EMULATION_FORMAT_HINT = '__zavorth_emulated_tools__';

function buildMinimalHint(tools: ToolDefinition[]): string {
  const toolNames = tools.map((tool) => tool.name).join(', ');
  return [
    EMULATION_FORMAT_HINT,
    `Available tools: ${toolNames}`,
    'To invoke a tool, output: {"tool": "tool_name", "arguments": {...}}',
    'You may call several tools in sequence.',
  ].join('\n');
}

/**
 * Transparent provider decorator that keeps native tool calling untouched and
 * only synthesizes emulated tool calls when the model returned no native
 * tool_calls but wrote invocations into its text output. It learns each
 * model's capability dynamically from observed behavior — no hardcoded map.
 */
export class EmulatedToolCallingProviderDecorator implements ILlmProvider {
  public readonly name: string;
  private readonly emulationAdapter = new ZavorthUniversalToolCallingAdapterService();
  private readonly tracker: ModelToolCallingCapabilityTracker;
  private readonly compressor = new ContextImageCompressor();
  private readonly dialectLearner: DialectLearningService;

  constructor(
    private readonly inner: ILlmProvider,
    private readonly runtime: {
      providerType?: string;
      injectEmulationPrompt?: boolean;
      injectMinimalHint?: boolean;
      compressContext?: boolean;
      modelResolver?: (modelName?: string) => ModelDefinition | null;
      /** When false, the one-turn self-repair retry is disabled (default: true). */
      repairRetry?: boolean;
      /** When false, unparseable tool intent is not recorded for dialect learning (default: true). */
      dialectLearning?: boolean;
    } = {},
  ) {
    this.name = inner.name;
    this.tracker = ModelToolCallingCapabilityTracker.getInstance();
    this.dialectLearner = DialectLearningService.getInstance();
  }

  /**
   * Extraction grounding + typed coercion inputs for one turn: the tool
   * names gate which extracted candidates survive; the parameter schemas
   * drive type coercion and receipt-level schema violation reporting.
   */
  private buildExtractionOptions(tools?: ToolDefinition[]): ExtractionOptions | undefined {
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
    const providerName = this.name;
    const modelName = options?.modelName || null;
    const extraction = this.buildExtractionOptions(tools);
    const injectedMessages = this.maybeInjectEmulationPrompt(messages, tools, providerName, modelName);
    const finalMessages = await this.maybeCompressContext(injectedMessages, options);
    const response = await this.inner.chat(finalMessages, tools, options);
    const processed = this.processResponse(response, providerName, modelName, extraction);

    if (
      processed.toolCalls.length === 0
      && tools && tools.length > 0
      && this.runtime.repairRetry !== false
      && hasLikelyToolIntent(processed.content || response.content || '', extraction?.offeredTools)
    ) {
      return this.attemptRepairRetry({
        processed,
        finalMessages,
        tools,
        options,
        providerName,
        modelName,
        extraction,
      });
    }
    return processed;
  }

  /**
   * One-turn self-repair: when the model intended a tool call but used an
   * unsupported dialect, ask the inner model to re-emit the call in the
   * canonical emulation format. Exactly one attempt; failure degrades to
   * the original parsed response, never to a phantom call.
   */
  private async attemptRepairRetry(args: {
    processed: LlmResponse;
    finalMessages: ChatMessage[];
    tools: ToolDefinition[];
    options?: ProviderChatOptions;
    providerName: string;
    modelName: string | null;
    extraction?: ExtractionOptions;
  }): Promise<LlmResponse> {
    const toolNames = (args.extraction?.offeredTools || args.tools.map((tool) => tool.name)).join(', ');
    const retryMessages: ChatMessage[] = [
      ...args.finalMessages,
      { role: 'assistant', content: args.processed.content || '' },
      {
        role: 'user',
        content: [
          'Your previous reply intended to call a tool but the format was not recognized.',
          'Re-emit ONLY the tool call in this exact format: {"tool": "tool_name", "arguments": {...}}',
          `Available tools: ${toolNames}`,
        ].join('\n'),
      },
    ];

    try {
      const retryResponse = await this.inner.chat(retryMessages, args.tools, args.options);
      const processedRetry = this.processResponse(retryResponse, args.providerName, args.modelName, args.extraction);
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
      logger.warn('[EmulatedToolCallingProviderDecorator] Repair retry failed; returning original response:', err);
    }

    return {
      ...args.processed,
      metadata: {
        ...(args.processed.metadata || {}),
        repairRetryAttempted: true,
      },
    };
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    const providerName = this.name;
    const modelName = options?.modelName || null;
    const extraction = this.buildExtractionOptions(tools);
    const injectedMessages = this.maybeInjectEmulationPrompt(messages, tools, providerName, modelName);
    const finalMessages = await this.maybeCompressContext(injectedMessages, options);
    if (!this.inner.streamChat) {
      // The wrapped provider only supports request/response chat. Emulating an
      // empty stream here would surface as a silent empty model answer, so the
      // non-streaming call is projected into the terminal stream events.
      const innerResponse = await this.inner.chat(finalMessages, tools, options);
      const response: LlmResponse = {
        ...innerResponse,
        metadata: {
          ...(innerResponse.metadata || {}),
          emulatedToolCallingStreamFallback: true,
        },
      };
      yield {
        type: 'done',
        done: true,
        response: this.processResponse(response, providerName, modelName, extraction),
      };
      return;
    }
    const stream = this.inner.streamChat(finalMessages, tools, options);
    let terminalDoneEmitted = false;
    let fallbackResponse: LlmResponse | null = null;
    for await (const event of stream) {
      if (event.type === 'done' && event.response) {
        terminalDoneEmitted = true;
        yield { ...event, response: this.processResponse(event.response, providerName, modelName, extraction) };
        continue;
      }
      if (event.response) {
        fallbackResponse = event.response;
      }
      yield event;
    }
    if (!terminalDoneEmitted && fallbackResponse) {
      yield {
        type: 'done',
        done: true,
        response: this.processResponse(fallbackResponse, providerName, modelName, extraction),
      };
    }
  }

  private maybeInjectEmulationPrompt(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    providerName?: string,
    modelName?: string | null,
  ): ChatMessage[] {
    if (!tools || tools.length === 0) {
      return messages;
    }
    const track = this.tracker.getTrack(providerName || this.name, modelName);
    const injectFull = this.runtime.injectEmulationPrompt === true || track === 'emulated';
    const injectMinimal = this.runtime.injectMinimalHint === true || track === 'unknown';
    if (!injectFull && !injectMinimal) {
      return messages;
    }
    const rawSpec = injectFull
      ? this.emulationAdapter.buildPromptToolSpecifications(tools, 'XML_TAGS')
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

  private async maybeCompressContext(
    messages: ChatMessage[],
    options?: ProviderChatOptions,
  ): Promise<ChatMessage[]> {
    if (!this.runtime.compressContext) {
      return messages;
    }
    const modelName = options?.modelName;
    const providerId = this.runtime.providerType || this.name;
    const modelDef = this.runtime.modelResolver
      ? this.runtime.modelResolver(modelName)
      : DynamicModelCatalogService.getModel(modelName || '', providerId);
    if (!modelDef?.supportsImageCompression) {
      return messages;
    }
    try {
      const result = await this.compressor.compress(messages, {
        modelName,
        providerId: modelDef.providerId || providerId,
      });
      return result.totalBlocksCompressed > 0 ? result.compressedMessages : messages;
    } catch {
      return messages;
    }
  }

  private processResponse(
    response: LlmResponse,
    providerName: string,
    modelName: string | null,
    extraction?: ExtractionOptions,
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
    this.tracker.record({
      providerName,
      modelName,
      hadNativeToolCalls: false,
      hadEmulatedToolCalls: hadEmulated,
      dialect: parsed.dialects[0] ?? null,
    });
    if (!hadEmulated) {
      if (offeredNames && hasLikelyToolIntent(content, offeredNames)) {
        // Unrecognized dialect evidence: signature only (keys, never values).
        if (this.runtime.dialectLearning !== false) {
          try {
            this.dialectLearner.recordObservation({ providerName, modelName, rawText: content });
          } catch (err: unknown) {
            logger.warn('[EmulatedToolCallingProviderDecorator] Failed to record dialect observation:', err);
          }
        }
        return {
          ...response,
          metadata: {
            ...(response.metadata || {}),
            toolIntentUnparsed: true,
            toolIntentDroppedByGrounding: parsed.droppedByGrounding,
          },
        };
      }
      return response;
    }
    return {
      ...response,
      content: parsed.cleanConversationalText || content,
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
    };
  }
}
