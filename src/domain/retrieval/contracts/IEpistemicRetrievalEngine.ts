export type ExtractionMode = 'auto' | 'fast_dom' | 'headless_cdp' | 'raw_markdown';

export type TransportKind = 'fast_dom' | 'headless_cdp' | 'searxng' | 'duckduckgo' | 'exa' | 'mock';

export interface SearchQuery {
  query: string;
  limit?: number;
  engine?: 'auto' | 'duckduckgo' | 'searxng' | 'exa';
  language?: string;
  safesearch?: 'strict' | 'moderate' | 'off';
}

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  sourceEngine: TransportKind;
  rank: number;
}

export interface SearchResult {
  query: string;
  items: SearchResultItem[];
  totalResults: number;
  durationMs: number;
  engineUsed: TransportKind;
  fromCache: boolean;
}

export interface ExtractRequest {
  url: string;
  mode?: ExtractionMode;
  maxContentTokens?: number;
  includeLinks?: boolean;
  includeImages?: boolean;
  timeoutMs?: number;
}

export interface ExtractedDocument {
  url: string;
  title: string;
  byline?: string;
  publishedTime?: string;
  rawHtmlByteLength: number;
  contentMarkdown: string;
  tokenCount: number;
  compressionRatio: number; // e.g. 0.94 = 94% tokens saved
  transportUsed: TransportKind;
  fromCache: boolean;
  durationMs: number;
}

export interface IEpistemicRetrievalEngine {
  search(query: SearchQuery): Promise<SearchResult>;
  extract(request: ExtractRequest): Promise<ExtractedDocument>;
  clearCache(): void;
  getCacheStats(): { searchEntries: number; extractEntries: number };
}
