/**
 * ProviderGroundingSearchAdapter — universal grounded search through the
 * central provider system. Receives an ILlmProvider injected by the
 * composition root; any provider that can answer with citations plugs in
 * behind the same interface.
 *
 * The adapter sends a search-grounded prompt and parses the response into
 * the canonical search output with citations. No vendor SDK is imported.
 */

import type { ILlmProvider, ChatMessage } from '../../domain/ports/ILanguageModelProvider.js';
import type {
  ISearchAdapter,
  SearchAdapterCapability,
} from '../../../../contracts/search/SearchAdapterContract.js';
import type { SemanticIntent } from '../../../../contracts/search/SemanticIntentContract.js';
import type {
  SearchQueryMode,
  SearchQueryRequest,
  AdapterSearchOutput,
  SearchGroundedSynthesis,
  SearchCitation,
} from '../../../../contracts/core/SearchQueryContract.js';

export interface ProviderGroundingSearchAdapterOptions {
  readonly provider: ILlmProvider;
  readonly adapterId?: string;
  readonly defaultInstructions?: string;
}

export class ProviderGroundingSearchAdapter implements ISearchAdapter {
  public readonly adapterId: string;
  public readonly displayName: string;
  public readonly capabilities: ReadonlyArray<SearchAdapterCapability> = ['search'];
  public readonly supportedModes: ReadonlyArray<SearchQueryMode> = [
    'grounded',
    'deep',
    'quick',
  ];

  private readonly provider: ILlmProvider;
  private readonly defaultInstructions: string;

  public constructor(options: ProviderGroundingSearchAdapterOptions) {
    this.provider = options.provider;
    this.adapterId = options.adapterId ?? `provider-grounding:${options.provider.name}`;
    this.displayName = `Provider grounding (${options.provider.name})`;
    this.defaultInstructions =
      options.defaultInstructions ??
      'Answer the user question using grounded search knowledge. ' +
        'Cite references with full URLs wherever applicable.';
  }

  public async isAvailable(): Promise<boolean> {
    return Boolean(this.provider);
  }

  public async search(request: SearchQueryRequest, _intent?: SemanticIntent): Promise<AdapterSearchOutput> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: this.defaultInstructions,
      },
      {
        role: 'user',
        content: `Search Query: ${request.query}`,
      },
    ];

    const response = await this.provider.chat(messages, undefined, {
      maxTokens: 4096,
      temperature: 0.2,
    });

    const text = response.content ?? '';
    const citations = parseCitationsFromText(text);

    return {
      items: [],
      groundedSynthesis: {
        synthesizedText: text,
        citations,
        modelId: this.provider.name,
      },
      providerId: this.provider.name,
    };
  }
}

function parseCitationsFromText(text: string): SearchCitation[] {
  const citations: SearchCitation[] = [];
  const urlPattern = /https?:\/\/[^\s)\]]+/g;
  const matches = text.match(urlPattern) || [];
  for (const url of matches.slice(0, 20)) {
    citations.push({
      url,
      title: url,
    });
  }
  return citations;
}
