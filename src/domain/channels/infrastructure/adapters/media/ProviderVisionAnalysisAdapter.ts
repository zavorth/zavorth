/**
 * ProviderVisionAnalysisAdapter — universal media analysis through the
 * central provider system. Receives an ILlmProvider injected by the
 * composition root (never instantiates a vendor SDK); any vision-capable
 * provider plugs in behind the same interface.
 *
 * The adapter sends media as inline multimodal data through ChatMessage,
 * which the provider runtime routes to whatever model is configured for
 * the 'image' operation. No vendor name is hardcoded.
 */

import type {
  IMediaUnderstandingAdapter,
  MediaUnderstandingModality,
  AdapterAnalysisInput,
  AdapterAnalysisOutput,
  MediaAnalysisProviderEvidence,
} from '../../../../../contracts/core/MediaUnderstandingContract.js';
import type { ILlmProvider, ChatMessage } from '../../../../providers/domain/ports/ILanguageModelProvider.js';

const ANALYSIS_PROMPTS: Record<string, string> = {
  describe: 'Describe this media in detail. Include what you see, the setting, colors, mood, and any notable elements.',
  extract: 'Extract ALL visible text from this media. Return only the extracted text, preserving layout where possible.',
  classify: 'Classify this media. Identify the subject, category, style, and any notable labels or categories.',
  qa: 'Answer the user question about this media based on what you observe.',
};

export interface ProviderVisionAnalysisAdapterOptions {
  readonly provider: ILlmProvider;
  readonly adapterId?: string;
}

/**
 * Raised by media analysis adapters when no provider backend can serve the
 * request, so callers can classify the outcome as provider-unavailable
 * instead of a generic provider failure.
 */
export class VisionAdapterError extends Error {
  public readonly adapterId: string;

  constructor(adapterId: string, detail: string) {
    super(`[${adapterId}] Vision analysis error: ${detail}`);
    this.name = 'VisionAdapterError';
    this.adapterId = adapterId;
  }
}

export class ProviderVisionAnalysisAdapter implements IMediaUnderstandingAdapter {
  public readonly adapterId: string;
  public readonly supportedModalities: MediaUnderstandingModality[] = ['image', 'audio', 'video'];

  private readonly provider: ILlmProvider;

  constructor(options: ProviderVisionAnalysisAdapterOptions) {
    this.provider = options.provider;
    this.adapterId = options.adapterId ?? `provider-vision:${this.provider.name}`;
  }

  public async analyze(input: AdapterAnalysisInput): Promise<AdapterAnalysisOutput> {
    const systemPrompt = ANALYSIS_PROMPTS[input.analysisType] ?? ANALYSIS_PROMPTS.describe;
    const userPrompt = input.prompt?.trim() || systemPrompt;

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: userPrompt,
        inlineData: [
          {
            mimeType: normalizeMimeType(input.contentType),
            data: input.data.toString('base64'),
          },
        ],
      },
    ];

    const response = await this.provider.chat(messages, undefined, {
      maxTokens: 4096,
      temperature: 0.1,
    });

    const text = response.content ?? '';
    return {
      text,
      hasVisibleText: text.length > 0,
      hasFaces: text.toLowerCase().includes('face') || text.toLowerCase().includes('person'),
      sensitiveContent: false,
      sensitiveContentReason: null,
      tokensUsed: response.tokens?.output ?? null,
      providerEvidence: {
        providerId: this.provider.name,
        adapterId: this.adapterId,
        latencyMs: null,
        rawPreview: text.slice(0, 200),
        ...(response.tokens ? { tokens: response.tokens } : {}),
      } satisfies MediaAnalysisProviderEvidence,
    };
  }
}

function normalizeMimeType(contentType: string): string {
  const clean = contentType.trim().toLowerCase();
  if (clean.startsWith('image/')) return clean;
  if (clean.startsWith('audio/')) return clean;
  if (clean.startsWith('video/')) return clean;
  return `image/${clean.replace('/', '.')}`;
}
