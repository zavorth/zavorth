import type {
  ILlmProvider,
  ChatMessage,
  ToolDefinition,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  InlineData,
} from '../../domain/ports/ILanguageModelProvider.js';
import type {
  IUniversalDocumentExtractorPort,
} from '../../../surface/contracts/UniversalDocumentExtractorContract.js';
import { UniversalDocumentExtractionAdapter } from '../../../ecosystem/infrastructure/adapters/UniversalDocumentExtractionAdapter.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';

export interface ModelCapabilitySpec {
  readonly supportsVision: boolean;
}

export interface ContentNegotiationInterceptorOptions {
  readonly extractor?: IUniversalDocumentExtractorPort;
  readonly providerType?: string;
  readonly defaultModelName?: string;
  readonly modelCapabilityResolver?: (modelName: string, providerName?: string) => ModelCapabilitySpec | undefined;
  readonly dynamicModelRegistry?: Map<string, ModelCapabilitySpec>;
}

export function isMultimodalRejection(error: unknown, messages?: readonly ChatMessage[]): boolean {
  if (!error) return false;
  const err = asErrorLike(error);

  const status = typeof err.status === 'number'
    ? err.status
    : typeof err.statusCode === 'number'
      ? err.statusCode
      : typeof (err.response as Record<string, unknown> | undefined)?.status === 'number'
        ? ((err.response as Record<string, unknown>).status as number)
        : undefined;

  const code = String(err.code || '').toLowerCase();
  const msg = err.message.toLowerCase();

  const is400 = status === 400 || code === '400' || code === 'invalid_argument' || code === 'bad_request';

  const hasMultimodalKeywords =
    msg.includes('multimodal') ||
    msg.includes('vision') ||
    msg.includes('inlinedata') ||
    msg.includes('inline_data') ||
    msg.includes('image_url') ||
    msg.includes('unsupported image') ||
    msg.includes('image input') ||
    msg.includes('does not support image') ||
    msg.includes('model does not support') ||
    msg.includes('invalid image') ||
    msg.includes('expected text') ||
    msg.includes('unsupported media');

  if (is400) {
    if (hasMultimodalKeywords) return true;
    if (messages && messages.some((m) => m.inlineData && m.inlineData.length > 0)) {
      return true;
    }
  }

  return hasMultimodalKeywords;
}

/**
 * ContentNegotiationInterceptor — Canonical pipeline decorator that negotiates
 * between native multimodal payloads and pure text extraction with O(1) streaming.
 *
 * Implements optimistic rollback: if a native multimodal invocation rejects with
 * HTTP 400, the interceptor marks the session and seamlessly re-dispatches in the
 * same turn using extracted Markdown text.
 */
export class ContentNegotiationInterceptor implements ILlmProvider {
  private readonly downstream: ILlmProvider;
  private readonly extractor: IUniversalDocumentExtractorPort;
  private readonly dynamicModelRegistry = new Map<string, ModelCapabilitySpec>();
  private readonly sessionStore = new Map<string, { multimodalFallbackRequired: boolean }>();
  private readonly providerType?: string;
  private readonly defaultModelName?: string;
  private readonly modelCapabilityResolver?: (modelName: string, providerName?: string) => ModelCapabilitySpec | undefined;

  constructor(
    downstream: ILlmProvider,
    options: ContentNegotiationInterceptorOptions = {},
  ) {
    this.downstream = downstream;
    this.extractor = options.extractor || new UniversalDocumentExtractionAdapter();
    this.providerType = options.providerType;
    this.defaultModelName = options.defaultModelName;
    this.modelCapabilityResolver = options.modelCapabilityResolver;

    if (options.dynamicModelRegistry) {
      for (const [k, v] of options.dynamicModelRegistry.entries()) {
        this.dynamicModelRegistry.set(k.toLowerCase().trim(), v);
      }
    }
  }

  public get name(): string {
    return this.downstream.name;
  }

  public registerModelCapability(modelId: string, capabilities: ModelCapabilitySpec): void {
    this.dynamicModelRegistry.set(modelId.toLowerCase().trim(), capabilities);
  }

  public unregisterModelCapability(modelId: string): void {
    this.dynamicModelRegistry.delete(modelId.toLowerCase().trim());
  }

  public setSessionMultimodalFallback(sessionId: string, required: boolean): void {
    this.sessionStore.set(sessionId, { multimodalFallbackRequired: required });
  }

  public hasSessionMultimodalFallback(sessionId: string): boolean {
    return this.sessionStore.get(sessionId)?.multimodalFallbackRequired === true;
  }

  public clearSessionMultimodalFallback(sessionId: string): void {
    this.sessionStore.delete(sessionId);
  }

  public resolveModelSupportsVision(modelName?: string, options?: ProviderChatOptions): boolean {
    if (options?.multimodalFallbackRequired === true) {
      return false;
    }

    if (options?.sessionId && this.hasSessionMultimodalFallback(options.sessionId)) {
      return false;
    }

    const envMode = process.env.ZAVORTH_IMAGE_INPUT_MODE?.trim().toLowerCase();
    if (envMode === 'text') {
      return false;
    }
    if (envMode === 'native') {
      return true;
    }

    const normalizedModel = (modelName || this.defaultModelName || '').trim().toLowerCase();
    if (!normalizedModel) {
      return false;
    }

    const dynamicEntry = this.dynamicModelRegistry.get(normalizedModel);
    if (dynamicEntry !== undefined) {
      return dynamicEntry.supportsVision;
    }

    if (this.modelCapabilityResolver) {
      const resolved = this.modelCapabilityResolver(normalizedModel, this.providerType);
      if (resolved !== undefined) {
        return resolved.supportsVision;
      }
    }

    try {
      const catalogModel = DynamicModelCatalogService.getModel(normalizedModel, this.providerType || '');
      if (catalogModel) {
        if (catalogModel.modalities?.input?.includes('image')) return true;
        if (catalogModel.attachment === true) return true;
        if (catalogModel.supportsImageCompression === true) return true;
        if (catalogModel.visionBilling !== undefined) return true;
      }
    } catch (error) { logger.debug('Dynamic catalog lookup uninitialized or failed, proceed to heuristics', error); }

    const visionKeywords = [
      'vision',
      'gpt-4o',
      'gpt-4-turbo',
      'gemini',
      'claude-3',
      'claude-3-5',
      'claude-3-7',
      'llava',
      'qwen-vl',
      'pixtral',
      'omni',
    ];

    return visionKeywords.some((kw) => normalizedModel.includes(kw));
  }

  /**
   * Audio is a first-class provider input, not a document to extract. Gemini
   * (and the few other audio-capable chat models) must receive the bytes
   * inline; text-only routes keep the document-extraction fallback.
   */
  public resolveModelSupportsAudio(modelName?: string, options?: ProviderChatOptions): boolean {
    if (options?.multimodalFallbackRequired === true) {
      return false;
    }
    const normalizedModel = (modelName || this.defaultModelName || '').trim().toLowerCase();
    if (!normalizedModel) {
      return false;
    }
    try {
      const catalogModel = DynamicModelCatalogService.getModel(normalizedModel, this.providerType || '');
      if (catalogModel?.modalities?.input?.includes('audio')) {
        return true;
      }
    } catch (error) { logger.debug('Dynamic catalog lookup uninitialized or failed; use known model families.', error); }
    const audioKeywords = [
      'gemini',
      'gpt-4o-audio',
      'gpt-4o-realtime',
      'omni',
      'qwen-audio',
      'qwen2-audio',
      'native-audio',
      'audio-preview',
    ];
    return audioKeywords.some((keyword) => normalizedModel.includes(keyword));
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const modelName = options?.modelName || this.defaultModelName;
    const hasAttachments = messages.some((m) => m.inlineData && m.inlineData.length > 0);

    if (!hasAttachments) {
      return this.downstream.chat(messages, tools, options);
    }

    const sessionId = options?.sessionId;
    const isMultimodalFallbackActive =
      options?.multimodalFallbackRequired === true ||
      (sessionId ? this.hasSessionMultimodalFallback(sessionId) : false);

    const supportsVision = !isMultimodalFallbackActive && this.resolveModelSupportsVision(modelName, options);
    const supportsAudio = !isMultimodalFallbackActive && this.resolveModelSupportsAudio(modelName, options);

    if (!supportsVision && !supportsAudio) {
      const textMessages = await this.negotiateToTextMessages(messages);
      return this.downstream.chat(textMessages, tools, options);
    }

    const nativeMessages = await this.negotiateToNativeMessages(messages, supportsAudio, supportsVision);

    try {
      return await this.downstream.chat(nativeMessages, tools, options);
    } catch (error: unknown) {
      // An audio-capable route must surface the provider's real rejection.
      // Silently extracting binary audio as text would hide the failure.
      if (supportsAudio && hasAudioAttachments(messages)) {
        throw error;
      }
      if (isMultimodalRejection(error, messages)) {
        logger.warn(
          `[ContentNegotiationInterceptor] Multimodal dispatch rejected by provider for model "${modelName}". Initiating optimistic rollback to pure text mode.`,
          { error: asErrorLike(error).message },
        );

        if (sessionId) {
          this.setSessionMultimodalFallback(sessionId, true);
        }

        const textMessages = await this.negotiateToTextMessages(messages);
        const fallbackOptions: ProviderChatOptions = {
          ...options,
          multimodalFallbackRequired: true,
        };

        return await this.downstream.chat(textMessages, tools, fallbackOptions);
      }

      throw error;
    }
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    if (!this.downstream.streamChat) {
      const response = await this.chat(messages, tools, options);
      yield {
        type: 'done',
        delta: response.content || '',
        accumulated: response.content || '',
        response,
      };
      return;
    }

    const modelName = options?.modelName || this.defaultModelName;
    const hasAttachments = messages.some((m) => m.inlineData && m.inlineData.length > 0);

    if (!hasAttachments) {
      yield* this.downstream.streamChat(messages, tools, options);
      return;
    }

    const sessionId = options?.sessionId;
    const isMultimodalFallbackActive =
      options?.multimodalFallbackRequired === true ||
      (sessionId ? this.hasSessionMultimodalFallback(sessionId) : false);

    const supportsVision = !isMultimodalFallbackActive && this.resolveModelSupportsVision(modelName, options);
    const supportsAudio = !isMultimodalFallbackActive && this.resolveModelSupportsAudio(modelName, options);

    if (!supportsVision && !supportsAudio) {
      const textMessages = await this.negotiateToTextMessages(messages);
      yield* this.downstream.streamChat(textMessages, tools, options);
      return;
    }

    const nativeMessages = await this.negotiateToNativeMessages(messages, supportsAudio, supportsVision);

    try {
      const stream = this.downstream.streamChat(nativeMessages, tools, options);
      const iterator = stream[Symbol.asyncIterator]();
      const first = await iterator.next();
      if (!first.done) {
        yield first.value;
      }
      while (true) {
        const next = await iterator.next();
        if (next.done) break;
        yield next.value;
      }
    } catch (error: unknown) {
      if (supportsAudio && hasAudioAttachments(messages)) {
        throw error;
      }
      if (isMultimodalRejection(error, messages)) {
        logger.warn(
          `[ContentNegotiationInterceptor] Multimodal stream rejected for model "${modelName}". Initiating optimistic rollback to text stream.`,
          { error: asErrorLike(error).message },
        );

        if (sessionId) {
          this.setSessionMultimodalFallback(sessionId, true);
        }

        const textMessages = await this.negotiateToTextMessages(messages);
        const fallbackOptions: ProviderChatOptions = {
          ...options,
          multimodalFallbackRequired: true,
        };

        yield* this.downstream.streamChat(textMessages, tools, fallbackOptions);
        return;
      }

      throw error;
    }
  }

  private async negotiateToNativeMessages(
    messages: readonly ChatMessage[],
    supportsAudio: boolean,
    supportsVision: boolean,
  ): Promise<ChatMessage[]> {
    const result: ChatMessage[] = [];

    for (const msg of messages) {
      if (!msg.inlineData || msg.inlineData.length === 0) {
        result.push({ ...msg });
        continue;
      }

      const nativeAttachments: InlineData[] = [];
      const extractedDocumentBlocks: string[] = [];

      for (const item of msg.inlineData) {
        const mime = item.mimeType.toLowerCase();
        const fileName = item.fileName || 'attachment';
        const isImage = mime.startsWith('image/');
        const isVisual = supportsVision && (isImage || mime === 'application/pdf');
        const isNativeAudio = supportsAudio && mime.startsWith('audio/');

        if (isVisual || isNativeAudio) {
          nativeAttachments.push(item);
        } else if (mime.startsWith('audio/')) {
          // Never dump raw audio bytes into the prompt as a fake document.
          extractedDocumentBlocks.push(unsupportedAudioMarker(fileName, item.mimeType));
        } else if (isImage) {
          // A model without vision must not receive binary image bytes as text.
          extractedDocumentBlocks.push(unsupportedImageMarker(fileName, item.mimeType));
        } else {
          const rawBuffer = Buffer.from(item.data, 'base64');
          try {
            const extracted = await this.extractor.extract({
              bytes: rawBuffer,
              fileName,
              mimeType: item.mimeType,
            });
            extractedDocumentBlocks.push(`[Attached Document: ${fileName} (${item.mimeType})]\n${extracted.text}`);
          } catch (extractErr: unknown) {
            extractedDocumentBlocks.push(
              `[Attached Document: ${fileName} (${item.mimeType}) - Raw content preview]\n${rawBuffer.toString('utf8').slice(0, 4000)}`,
            );
          }
        }
      }

      let content = msg.content;
      if (extractedDocumentBlocks.length > 0) {
        const combinedExtracted = extractedDocumentBlocks.join('\n\n');
        content = content ? `${content}\n\n${combinedExtracted}` : combinedExtracted;
      }

      result.push({
        ...msg,
        content,
        inlineData: nativeAttachments.length > 0 ? nativeAttachments : undefined,
      });
    }

    return result;
  }

  private async negotiateToTextMessages(messages: readonly ChatMessage[]): Promise<ChatMessage[]> {
    const result: ChatMessage[] = [];

    for (const msg of messages) {
      if (!msg.inlineData || msg.inlineData.length === 0) {
        result.push({ ...msg });
        continue;
      }

      const extractedDocumentBlocks: string[] = [];

      for (const item of msg.inlineData) {
        const rawBuffer = Buffer.from(item.data, 'base64');
        const fileName = item.fileName || 'attachment';
        if (item.mimeType.toLowerCase().startsWith('audio/')) {
          extractedDocumentBlocks.push(unsupportedAudioMarker(fileName, item.mimeType));
          continue;
        }
        try {
          const extracted = await this.extractor.extract({
            bytes: rawBuffer,
            fileName,
            mimeType: item.mimeType,
          });
          extractedDocumentBlocks.push(`[Attached Document: ${fileName} (${item.mimeType})]\n${extracted.text}`);
        } catch (extractErr: unknown) {
          extractedDocumentBlocks.push(
            `[Attached Document: ${fileName} (${item.mimeType}) - Raw content preview]\n${rawBuffer.toString('utf8').slice(0, 4000)}`,
          );
        }
      }

      let content = msg.content;
      if (extractedDocumentBlocks.length > 0) {
        const combinedExtracted = extractedDocumentBlocks.join('\n\n');
        content = content ? `${content}\n\n${combinedExtracted}` : combinedExtracted;
      }

      result.push({
        ...msg,
        content,
        inlineData: undefined,
      });
    }

    return result;
  }
}

function hasAudioAttachments(messages: readonly ChatMessage[]): boolean {
  return messages.some(
    (message) => message.inlineData?.some((item) => /^audio\//i.test(item.mimeType)) ?? false,
  );
}

function unsupportedAudioMarker(fileName: string, mimeType: string): string {
  return `[Audio attachment: ${fileName} (${mimeType}) was not sent because the active model/provider does not accept audio input.]`;
}

function unsupportedImageMarker(fileName: string, mimeType: string): string {
  return `[Image attachment: ${fileName} (${mimeType}) was not sent because the active model/provider does not accept image input.]`;
}
