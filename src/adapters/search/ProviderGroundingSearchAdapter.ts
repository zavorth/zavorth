/**
 * ProviderGroundingSearchAdapter — universal grounded search through the
 * central provider system. Receives an ILlmProvider injected by the
 * composition root; any provider that can answer with citations plugs in
 * behind the same interface.
 *
 * The adapter sends a search-grounded prompt and parses the response into
 * the canonical search output with citations. No vendor SDK is imported.
 */

import type { ILlmProvider, ChatMessage } from '../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import type {
  ISearchAdapter,
  SearchAdapterCapability,
} from '../../contracts/search/SearchAdapterContract.js';
import type {
  SearchQueryMode,
  SearchQueryRequest,
  AdapterSearchOutput,
  SearchGroundedSynthesis,
  SearchCitation,
} from '../../contracts/core/SearchQueryContract.js';

export interface ProviderGroundingSearchAdapterOptions {
  readonly provider: ILlmProvider;
  readonly adapterId?: string;
  readonly displayName?: string;
}

export class ProviderGroundingSearchAdapter implements ISearchAdapter {
  public readonly adapterId: string;
  public readonly displayName: string;
  public readonly supportedModes: ReadonlyArray<SearchQueryMode> = ['grounded'];
  public readonly capabilities: ReadonlyArray<SearchAdapterCapability> = ['search'];

  private readonly provider: ILlmProvider;

  constructor(options: ProviderGroundingSearchAdapterOptions) {
    this.provider = options.provider;
    this.adapterId = options.adapterId ?? `provider-grounding:${this.provider.name}`;
    this.displayName = options.displayName ?? `${this.provider.name} grounded search`;
  }

  public async isAvailable(): Promise<boolean> {
    try {
      const response = await this.provider.chat(
        [{ role: 'user', content: 'ping' }],
        undefined,
        { maxTokens: 1 },
      );
      return response !== null && response !== undefined;
    } catch {
      return false;
    }
  }

  public async search(request: SearchQueryRequest): Promise<AdapterSearchOutput> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: 'Answer the user query with well-sourced information. Include numbered citations for every claim.',
      },
      { role: 'user', content: request.query },
    ];

    const response = await this.provider.chat(messages, undefined, {
      maxTokens: 4096,
      temperature: 0.2,
    });

    const text = response.content ?? '';
    const citations = parseCitationsFromText(text);

    return {
      ok: text.length > 0,
      query: request.query,
      mode: 'grounded',
      synthesis: {
        answer: text,
        citations,
      } satisfies SearchGroundedSynthesis,
      providerEvidence: {
        providerId: this.provider.name,
        adapterId: this.adapterId,
        latencyMs: null,
      },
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
      title: '',
      snippet: '',
    });
  }
  return citations;
}
