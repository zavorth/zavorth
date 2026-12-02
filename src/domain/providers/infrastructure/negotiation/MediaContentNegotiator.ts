import type {
  ChatMessage,
  InlineData,
  ProviderChatOptions,
} from '../../domain/ports/ILanguageModelProvider.js';
import type { IUniversalDocumentExtractorPort } from '../../../surface/contracts/UniversalDocumentExtractorContract.js';
import { UniversalDocumentExtractionAdapter } from '../../../ecosystem/infrastructure/adapters/UniversalDocumentExtractionAdapter.js';
import {
  ImageDescriberService,
  getImageDescriber,
  isVisionDescriptionActive,
} from '../vision/ImageDescriberService.js';
import { buildImageNote, isImageInlineData } from '../vision/ImageInputRouter.js';
import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import { logger } from '../../../../logger.js';

export interface MediaNegotiationTarget {
  readonly providerId: string;
  readonly modelId: string;
  readonly protocol: string;
  readonly sessionId?: string;
  readonly modelSupportsVision?: boolean;
}

export interface MediaNegotiationResult {
  readonly messages: ChatMessage[];
  readonly convertedCount: number;
  readonly nativeCount: number;
  readonly fallbackRequired: boolean;
}

const fallbackSessionRegistry = new Set<string>();

function catalogModel(target: MediaNegotiationTarget) {
  // Attachment evidence is optional enrichment; a missing catalog cache must
  // fall through to protocol/provider heuristics.
  try {
    return DynamicModelCatalogService.getModel(target.modelId, target.providerId);
  } catch {
    return null;
  }
}

export function markMultimodalFallbackRequired(target: {
  sessionId?: string;
  providerId: string;
  modelId: string;
}): void {
  if (target.sessionId) {
    fallbackSessionRegistry.add(`session:${target.sessionId}`);
  }
  const providerKey = target.providerId.trim().toLowerCase();
  const modelKey = target.modelId.trim().toLowerCase();
  fallbackSessionRegistry.add(`target:${providerKey}:${modelKey}`);
}

export function isMultimodalFallbackRequired(target: {
  sessionId?: string;
  providerId: string;
  modelId: string;
}): boolean {
  if (target.sessionId && fallbackSessionRegistry.has(`session:${target.sessionId}`)) {
    return true;
  }
  const providerKey = target.providerId.trim().toLowerCase();
  const modelKey = target.modelId.trim().toLowerCase();
  return fallbackSessionRegistry.has(`target:${providerKey}:${modelKey}`);
}

export function clearMultimodalFallbackRegistryForTests(): void {
  fallbackSessionRegistry.clear();
}

export function isMultimodalRejectionError(error: unknown): boolean {
  if (!error) return false;
  const message = (
    typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message || '')
      : error instanceof Error
        ? error.message
        : String(error)
  ).toLowerCase();

  const status = typeof error === 'object' && error !== null
    ? ((error as { status?: number; statusCode?: number }).status ?? (error as { status?: number; statusCode?: number }).statusCode)
    : undefined;

  const isClientError = status === 400 || status === 415 || status === 422;

  const rejectionPatterns = [
    'invalid_request_error',
    'unsupported media type',
    'multimodal',
    'image input not supported',
    'images are not supported',
    'image_url',
    'inline_data',
    'inlinedata',
    'inline data',
    'document input not supported',
    'pdf input not supported',
    'unsupported file type',
    'expected text but got',
    'does not support vision',
    'cannot process image',
    'invalid content type',
    'unsupported parameter: inline',
  ];

  const matchesPattern = rejectionPatterns.some((pattern) => message.includes(pattern));

  if (isClientError) {
    if (matchesPattern) return true;
    if (
      message.includes('image') ||
      message.includes('pdf') ||
      message.includes('media') ||
      message.includes('attachment') ||
      message.includes('inline')
    ) {
      return true;
    }
  }

  return matchesPattern;
}

export function isMediaSupportedNatively(
  item: InlineData,
  target: MediaNegotiationTarget,
): boolean {
  if (isMultimodalFallbackRequired(target)) {
    return false;
  }

  const mime = item.mimeType.toLowerCase().trim();
  const protocol = target.protocol.toLowerCase().trim();
  const provider = target.providerId.toLowerCase().trim();

  // Images
  if (mime.startsWith('image/')) {
    if (target.modelSupportsVision) {
      return true;
    }
    const modelDef = catalogModel(target);
    if (modelDef?.attachment === true) {
      return true;
    }
    if (
      protocol === 'claude_native' ||
      protocol === 'gemini_native' ||
      protocol === 'openai_native' ||
      protocol === 'openai'
    ) {
      return true;
    }
    return false;
  }

  // PDFs
  if (mime === 'application/pdf') {
    if (protocol === 'gemini_native' || protocol === 'claude_native') {
      return true;
    }
    if (provider.includes('gemini') || provider.includes('anthropic') || provider.includes('claude')) {
      return true;
    }
    const modelDef = catalogModel(target);
    if (modelDef?.family?.includes('gemini') || modelDef?.family?.includes('claude')) {
      return true;
    }
    return false;
  }

  // Audio
  if (mime.startsWith('audio/')) {
    if (protocol === 'gemini_native' || provider.includes('gemini')) {
      return true;
    }
    return false;
  }

  // Office documents (DOCX, PPTX, XLSX, CSV, HTML) are extracted into structured text envelopes
  return false;
}

export class MediaContentNegotiator {
  private readonly extractor: IUniversalDocumentExtractorPort;
  private readonly describer: ImageDescriberService;

  constructor(deps: {
    extractor?: IUniversalDocumentExtractorPort;
    describer?: ImageDescriberService;
  } = {}) {
    this.extractor = deps.extractor || new UniversalDocumentExtractionAdapter();
    this.describer = deps.describer || getImageDescriber();
  }

  public async negotiate(
    messages: ChatMessage[],
    target: MediaNegotiationTarget,
    options?: ProviderChatOptions,
    forceTextFallback = false,
  ): Promise<MediaNegotiationResult> {
    if (isVisionDescriptionActive()) {
      return {
        messages,
        convertedCount: 0,
        nativeCount: 0,
        fallbackRequired: false,
      };
    }

    const fallbackRequired =
      forceTextFallback ||
      options?.multimodalFallbackRequired === true ||
      isMultimodalFallbackRequired(target);

    let convertedCount = 0;
    let nativeCount = 0;
    const finalMessages: ChatMessage[] = [];

    for (const message of messages) {
      const inlineItems = message.inlineData || [];
      if (inlineItems.length === 0) {
        finalMessages.push(message);
        continue;
      }

      const keptInline: InlineData[] = [];
      const extractedNotes: string[] = [];

      for (const item of inlineItems) {
        const canUseNative = !fallbackRequired && isMediaSupportedNatively(item, target);

        if (canUseNative) {
          keptInline.push(item);
          nativeCount += 1;
        } else {
          convertedCount += 1;
          if (isImageInlineData(item)) {
            const describerTarget = this.describer.resolveTarget();
            const label = `${describerTarget.providerId}/${describerTarget.modelId}`;
            const description = await this.describer.describeImage(item);
            extractedNotes.push(buildImageNote(description, label));
          } else {
            const textContent = await this.extractDocument(item);
            extractedNotes.push(textContent);
          }
        }
      }

      const baseContent = message.content?.trim() || '';
      const mergedContent = [...extractedNotes, baseContent].filter(Boolean).join('\n\n');

      finalMessages.push({
        ...message,
        content: mergedContent || null,
        inlineData: keptInline.length > 0 ? keptInline : undefined,
      });
    }

    if (convertedCount > 0) {
      logger.debug('[ContentNegotiation] Negotiated media payload.', {
        providerId: target.providerId,
        modelId: target.modelId,
        convertedCount,
        nativeCount,
        fallbackRequired,
      });
    }

    return {
      messages: finalMessages,
      convertedCount,
      nativeCount,
      fallbackRequired,
    };
  }

  private async extractDocument(item: InlineData): Promise<string> {
    const bytes = Buffer.from(item.data, 'base64');
    const fileName = item.fileName || deriveFileName(item.mimeType);
    const result = await this.extractor.extract({
      bytes,
      fileName,
      mimeType: item.mimeType,
    });

    const parts: string[] = [];
    parts.push(`[Attached Document Extracted: ${fileName} | Format: ${result.format}]`);
    if (result.structuredOutline && result.structuredOutline.length > 0 && !result.text.includes('Macro Outline')) {
      const outlineSummary = result.structuredOutline
        .slice(0, 20)
        .map((o) => `${'  '.repeat(Math.max(0, o.level - 1))}- ${o.title}`)
        .join('\n');
      parts.push(`[Document Macro Outline]\n${outlineSummary}`);
    }
    parts.push(result.text);

    return parts.join('\n\n');
  }
}

function deriveFileName(mimeType: string): string {
  const mime = mimeType.toLowerCase().trim();
  switch (mime) {
    case 'application/pdf':
      return 'document.pdf';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'document.docx';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return 'data.xlsx';
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return 'slides.pptx';
    case 'text/csv':
      return 'data.csv';
    case 'text/html':
      return 'document.html';
    case 'text/markdown':
      return 'document.md';
    case 'text/plain':
      return 'document.txt';
    default:
      if (mime.startsWith('image/')) {
        const ext = mime.split('/')[1] || 'png';
        return `image.${ext}`;
      }
      return 'attachment.bin';
  }
}

let sharedNegotiator: MediaContentNegotiator | null = null;

export function getMediaContentNegotiator(): MediaContentNegotiator {
  sharedNegotiator ??= new MediaContentNegotiator();
  return sharedNegotiator;
}

export function setMediaContentNegotiatorForTests(negotiator: MediaContentNegotiator | null): void {
  sharedNegotiator = negotiator;
}
