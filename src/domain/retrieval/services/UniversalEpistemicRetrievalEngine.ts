import type {
  IEpistemicRetrievalEngine,
  SearchQuery,
  SearchResult,
  ExtractRequest,
  ExtractedDocument,
} from '../contracts/IEpistemicRetrievalEngine.js';
import { EpistemicResultCache } from './EpistemicResultCache.js';
import { DuckDuckGoSearchTransport } from './transports/DuckDuckGoSearchTransport.js';
import { FastDomExtractionTransport } from './transports/FastDomExtractionTransport.js';
import { HeadlessCdpExtractionTransport } from './transports/HeadlessCdpExtractionTransport.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface RetrievalEngineOptions {
  searchCacheTtlMs?: number;
  extractCacheTtlMs?: number;
}

export class UniversalEpistemicRetrievalEngine implements IEpistemicRetrievalEngine {
  private readonly cache: EpistemicResultCache;

  public constructor(options: RetrievalEngineOptions = {}) {
    this.cache = new EpistemicResultCache({
      searchTtlMs: options.searchCacheTtlMs,
      extractTtlMs: options.extractCacheTtlMs,
    });
  }

  public async search(query: SearchQuery): Promise<SearchResult> {
    const cacheKey = `search:${query.query}:${query.limit ?? 5}:${query.engine ?? 'auto'}`;
    const cached = this.cache.getSearch(cacheKey);
    if (cached) {
      return cached;
    }

    logger.info(`[UniversalRetrieval] Dispatching search query: "${query.query}" (Engine: ${query.engine ?? 'auto'})`);
    const result = await DuckDuckGoSearchTransport.search(query);
    this.cache.setSearch(cacheKey, result);
    return result;
  }

  public async extract(request: ExtractRequest): Promise<ExtractedDocument> {
    // 1. SSRF Safety Gate
    const safety = EpistemicResultCache.isSafeUrl(request.url);
    if (!safety.safe) {
      throw new Error(`[Security Refusal] Unsafe target URL blocked by SSRF filter: ${safety.reason}`);
    }

    // 2. Cache Gate
    const cached = this.cache.getExtract(request.url);
    if (cached) {
      return cached;
    }

    const mode = request.mode ?? 'auto';

    // 3. Explicit Headless CDP dispatch
    if (mode === 'headless_cdp') {
      const doc = await HeadlessCdpExtractionTransport.extract(request);
      this.cache.setExtract(request.url, doc);
      return doc;
    }

    // 4. Fast DOM Extraction & Signature Inspection
    try {
      const { document, verdict } = await FastDomExtractionTransport.inspectAndExtract(request);

      // If anti-bot challenge detected
      if (verdict.isCloudflareChallenge) {
        logger.warn(`[UniversalRetrieval] Target threw anti-bot challenge: ${request.url}`);
        const challengeDoc: ExtractedDocument = {
          ...document,
          title: 'Target Blocked by Anti-Bot Challenge',
          contentMarkdown: `# Anti-Bot Challenge Notice: ${request.url}\n\n*The remote server responded with an HTTP 403/429 anti-bot challenge (Cloudflare/DDoS-Guard). Direct extraction is restricted. To access this site, configure a residential proxy or authorized API key.*`,
        };
        return challengeDoc;
      }

      // If empty SPA container and mode is 'auto', adaptively escalate to Headless CDP
      if (verdict.isSpaPlaceholder && mode === 'auto') {
        logger.info(`[UniversalRetrieval] Empty SPA container detected on ${request.url}. Adaptively routing to Headless CDP...`);
        const cdpDoc = await HeadlessCdpExtractionTransport.extract(request);
        this.cache.setExtract(request.url, cdpDoc);
        return cdpDoc;
      }

      // Normal static or server-rendered HTML
      this.cache.setExtract(request.url, document);
      return document;
    } catch (err) {
      logger.error(`[UniversalRetrieval] Extraction failed for ${request.url}: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
  }

  public clearCache(): void {
    this.cache.clear();
  }

  public getCacheStats(): { searchEntries: number; extractEntries: number } {
    return this.cache.getStats();
  }
}

let sharedRetrievalEngine: UniversalEpistemicRetrievalEngine | null = null;

export function getUniversalRetrievalEngine(): UniversalEpistemicRetrievalEngine {
  if (!sharedRetrievalEngine) {
    sharedRetrievalEngine = new UniversalEpistemicRetrievalEngine();
  }
  return sharedRetrievalEngine;
}
