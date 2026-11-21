import type {
  IEpistemicRetrievalEngine,
  SearchQuery,
  SearchResult,
  ExtractRequest,
  ExtractedDocument,
} from '../contracts/IEpistemicRetrievalEngine.js';
import { EpistemicResultCache } from './EpistemicResultCache.js';
import { DuckDuckGoSearchTransport } from './transports/DuckDuckGoSearchTransport.js';
import {
  FastDomExtractionTransport,
  type DomInspectionVerdict,
} from './transports/FastDomExtractionTransport.js';
import {
  HeadlessBrowserSecurityError,
  HeadlessCdpExtractionTransport,
} from './transports/HeadlessCdpExtractionTransport.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { assertPublicHttpTargetAllowed } from '../../../ai-gateway/lib/security/egressGuard.js';

type FastDomExtractionResult = {
  readonly document: ExtractedDocument;
  readonly verdict: DomInspectionVerdict;
};

type FastDomTransport = {
  inspectAndExtract(request: ExtractRequest): Promise<FastDomExtractionResult>;
};

type HeadlessExtractionTransport = {
  extract(request: ExtractRequest): Promise<ExtractedDocument>;
};

export interface RetrievalEngineOptions {
  searchCacheTtlMs?: number;
  extractCacheTtlMs?: number;
  headlessTransport?: HeadlessExtractionTransport;
  fastDomTransport?: FastDomTransport;
  validateUrl?: (url: string) => Promise<unknown>;
}

export class UniversalEpistemicRetrievalEngine implements IEpistemicRetrievalEngine {
  private readonly cache: EpistemicResultCache;
  private readonly headlessTransport: HeadlessExtractionTransport;
  private readonly fastDomTransport: FastDomTransport;
  private readonly validateUrl: (url: string) => Promise<unknown>;

  public constructor(options: RetrievalEngineOptions = {}) {
    this.cache = new EpistemicResultCache({
      searchTtlMs: options.searchCacheTtlMs,
      extractTtlMs: options.extractCacheTtlMs,
    });
    this.headlessTransport = options.headlessTransport ?? {
      extract: (request) => HeadlessCdpExtractionTransport.extract(request),
    };
    this.fastDomTransport = options.fastDomTransport ?? FastDomExtractionTransport;
    this.validateUrl = options.validateUrl
      ?? ((url: string) => assertPublicHttpTargetAllowed(url, {
        serviceName: 'Epistemic extraction',
      }));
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
    const mode = request.mode ?? 'auto';
    const safety = EpistemicResultCache.isSafeUrl(request.url);
    if (!safety.safe) {
      throw new Error(`[Security Refusal] Unsafe target URL blocked by SSRF filter: ${safety.reason}`);
    }
    try {
      await this.validateUrl(request.url);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`[Security Refusal] Unsafe target URL blocked by SSRF filter: ${detail}`);
    }

    const cached = this.cache.getExtract(request.url, mode);
    if (cached) {
      return cached;
    }

    if (mode === 'headless_cdp') {
      const document = await this.headlessTransport.extract(request);
      this.cache.setExtract(request.url, mode, document);
      return document;
    }

    try {
      const { document, verdict } = await this.fastDomTransport.inspectAndExtract(request);

      if (verdict.isCloudflareChallenge) {
        logger.warn(`[UniversalRetrieval] Target threw anti-bot challenge: ${request.url}`);
        const challengeDoc: ExtractedDocument = {
          ...document,
          title: 'Target Blocked by Anti-Bot Challenge',
          contentMarkdown: `# Anti-Bot Challenge Notice: ${request.url}\n\n*The remote server responded with an HTTP 403/429 anti-bot challenge (Cloudflare/DDoS-Guard). Direct extraction is restricted. To access this site, configure a residential proxy or authorized API key.*`,
        };
        return challengeDoc;
      }

      if (verdict.isSpaPlaceholder && mode === 'auto') {
        logger.info(`[UniversalRetrieval] Empty SPA container detected on ${request.url}. Adaptively routing to Headless CDP...`);
        try {
          const cdpDocument = await this.headlessTransport.extract(request);
          this.cache.setExtract(request.url, mode, cdpDocument);
          return cdpDocument;
        } catch (error: unknown) {
          if (error instanceof HeadlessBrowserSecurityError) {
            throw error;
          }
          logger.warn(
            `[UniversalRetrieval] Headless escalation unavailable for ${request.url}; returning the verified Fast DOM document.`,
            {
              error: error instanceof Error ? error.message : String(error),
            },
          );
        }
      }

      this.cache.setExtract(request.url, mode, document);
      return document;
    } catch (error: unknown) {
      logger.error(`[UniversalRetrieval] Extraction failed for ${request.url}: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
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
