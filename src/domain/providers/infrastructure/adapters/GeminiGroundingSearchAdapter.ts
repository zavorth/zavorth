import { asErrorLike } from '../../../../utils/errorLike.js';
/**
 * GeminiGroundingSearchAdapter - Zavorth-native adapter for Gemini Grounding search.
 *
 * Uses Google Search Grounding through Gemini to return synthesized answers with citations.
 *
 * Used when mode='grounded' in SearchQueryRequest.
 *
 * Architecture references:
 * - docs/native-absorption-execution-plan.md
 * - src/contracts/SearchQueryContract.ts
 *
 * @module adapters/search/GeminiGroundingSearchAdapter
 * @since 2026-05-03
 * @author Zavorth Core Team
 */

import { GoogleGenerativeAI, type Tool as GeminiTool } from '@google/generative-ai';
import { config, getModelForProvider } from '../../../../shared/config/index.js';
import { RotatingKeyClient } from '../transports/RotatingKeyClient.js';
import { logger } from '../../../../logger.js';
import type {
  SearchQueryMode,
  SearchQueryRequest,
  AdapterSearchOutput,
  SearchGroundedSynthesis,
  SearchCitation,
} from '../../../../contracts/core/SearchQueryContract.js';
import type {
  ISearchAdapter,
  SearchAdapterCapability,
} from '../../../../contracts/search/SearchAdapterContract.js';
import type { SemanticIntent } from '../../../../contracts/search/SemanticIntentContract.js';

export class GeminiGroundingSearchAdapter implements ISearchAdapter {
  public readonly adapterId = 'gemini-grounding';
  public readonly displayName = 'Gemini grounded search';
  public readonly supportedModes: ReadonlyArray<SearchQueryMode> = ['grounded'];
  public readonly capabilities: ReadonlyArray<SearchAdapterCapability> = ['search'];

  private keyRotation: RotatingKeyClient<string> | null = null;
  private keyRotationKeys: string[] | null = null;

  public async isAvailable(): Promise<boolean> {
    return this.resolveGeminiKeys().length > 0;
  }

  private resolveGeminiKeys(): string[] {
    const settings = config.getProviderSettings('gemini');
    if (settings.keyPool && settings.keyPool.length > 0) {
      return settings.keyPool;
    }
    const apiKey = String(settings.apiKey || '').trim();
    return apiKey ? [apiKey] : [];
  }

  public async search(request: SearchQueryRequest, _intent: SemanticIntent): Promise<AdapterSearchOutput> {
    const query = request.query;
    logger.info(`[GeminiGroundingSearchAdapter] Grounded search: "${query}"`);

    const keys = this.resolveGeminiKeys();

    if (keys.length === 0) {
      throw new GroundingAdapterError(this.adapterId, 'No Gemini key is configured for grounding search.');
    }

    const rotation = this.resolveKeyRotation(keys);

    return rotation.run(
      (apiKey) => this.executeGroundedSearch(apiKey, query),
      {
        onKeyFailure: (_keyNumber, _totalKeys, error) => {
          const err = asErrorLike(error);
          logger.warn(`[GeminiGroundingSearchAdapter] Key failed: ${err instanceof Error ? err.message : String(err)}`);
        },
        exhaustionError: (lastError) => {
          const err = asErrorLike(lastError);
          logger.warn(`[GeminiGroundingSearchAdapter] All keys exhausted: ${err instanceof Error ? err.message : String(err)}`);
          return new GroundingAdapterError(this.adapterId, 'All Gemini keys failed during grounding search.');
        },
      },
    );
  }

  private resolveKeyRotation(keys: string[]): RotatingKeyClient<string> {
    const cached = this.keyRotationKeys;
    const unchanged = !!cached
      && cached.length === keys.length
      && keys.every((key, index) => cached[index] === key);
    if (!this.keyRotation || !unchanged) {
      this.keyRotation = new RotatingKeyClient<string>(keys);
      this.keyRotationKeys = [...keys];
    }
    return this.keyRotation;
  }

  // Execution with a specific key

  private async executeGroundedSearch(apiKey: string, query: string): Promise<AdapterSearchOutput> {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: config.geminiModel || getModelForProvider('gemini'),
      tools: [{ googleSearch: {} } as GeminiTool],
    });

    const result = await model.generateContent({
      contents: [{
        role: 'user',
        parts: [{
          text: [
            `Search and answer completely and in detail about: "${query}"`,
            '',
            'Instructions:',
            '- Use current information from the web',
            '- Cite sources whenever possible',
            '- Be analytical and neutral',
            '- Format with Markdown bullets',
            '- If data conflicts, point out the divergence',
          ].join('\n'),
        }],
      }],
    });

    const response = result.response;
    const text = response.text();

    // Extract citations from grounding metadata.
    const groundingMetadata = (response.candidates?.[0] as { groundingMetadata?: unknown } | undefined)?.groundingMetadata;
    const citations = this.extractCitations(groundingMetadata);

    const synthesis: SearchGroundedSynthesis = {
      synthesizedText: text,
      citations,
      modelId: config.geminiModel || getModelForProvider('gemini'),
    };

    return {
      items: citations.map((citation, index) => ({
        title: citation.title,
        url: citation.url,
        description: '',
        originalRank: index + 1,
        sourceQuery: query,
      })),
      groundedSynthesis: synthesis,
      providerId: this.adapterId,
    };
  }

  private extractCitations(metadata: unknown): SearchCitation[] {
    if (!metadata || typeof metadata !== 'object' || !('groundingChunks' in metadata)) {
      return [];
    }

    const chunks = (metadata as { groundingChunks?: unknown[] }).groundingChunks;
    if (!Array.isArray(chunks)) {
      return [];
    }

    return chunks
      .filter((chunk): chunk is { web?: { uri?: string; title?: string } } => {
        return !!chunk && typeof chunk === 'object' && 'web' in chunk && !!chunk.web && typeof chunk.web === 'object' && 'uri' in chunk.web && typeof chunk.web.uri === 'string';
      })
      .slice(0, 8)
      .map((chunk) => ({
        title: chunk.web?.title || chunk.web?.uri || '',
        url: chunk.web?.uri || '',
      }));
  }
}

export class GroundingAdapterError extends Error {
  public readonly adapterId: string;

  constructor(adapterId: string, detail: string) {
    super(`[${adapterId}] Grounding error: ${detail}`);
    this.name = 'GroundingAdapterError';
    this.adapterId = adapterId;
  }
}
