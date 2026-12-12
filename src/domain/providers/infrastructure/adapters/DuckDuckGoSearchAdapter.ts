import { asErrorLike } from '../../../../utils/errorLike.js';
import { logger } from '../../../../logger.js';
import { search, SafeSearchType } from 'duck-duck-scrape';
import { collapseWhitespace } from '../../../../i18n/caseInsensitiveReplace.js';
import type {
  ISearchAdapter,
  SearchAdapterCapability,
} from '../../../../contracts/search/SearchAdapterContract.js';
import type {
  SearchQueryMode,
  SearchQueryRequest,
  AdapterSearchOutput,
  AdapterSearchItem,
} from '../../../../contracts/core/SearchQueryContract.js';
import type { SemanticIntent } from '../../../../contracts/search/SemanticIntentContract.js';

let ddgQueue: Promise<void> = Promise.resolve();
let nextDdgAt = 0;

type DuckDuckGoResultItem = {
  title?: string | null;
  url?: string | null;
  description?: string | null;
};

type DuckDuckGoSearchResponse = {
  results?: DuckDuckGoResultItem[];
};

export type DuckDuckGoSearchAdapterOptions = {
  httpFetch?: typeof fetch;
};

const RETRYABLE_RATE_LIMIT_PATTERN = /too quickly|anomaly|rate|429/i;

export class DuckDuckGoSearchAdapter implements ISearchAdapter {
  public readonly adapterId = 'duckduckgo';
  public readonly displayName = 'DuckDuckGo web search';
  public readonly supportedModes: ReadonlyArray<SearchQueryMode> = ['quick', 'deep'];
  public readonly capabilities: ReadonlyArray<SearchAdapterCapability> = ['search'];
  private readonly httpFetchOverride: typeof fetch | null;

  constructor(options: DuckDuckGoSearchAdapterOptions = {}) {
    this.httpFetchOverride = options.httpFetch ?? null;
  }

  private get httpFetch(): typeof fetch {
    return this.httpFetchOverride ?? fetch;
  }

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async search(request: SearchQueryRequest, _intent: SemanticIntent): Promise<AdapterSearchOutput> {
    const query = request.query;
    const limit = Math.min(request.limit || 5, 10);

    logger.info(`[DuckDuckGoSearchAdapter] Searching: "${query}" (limit=${limit})`);

    try {
      const results = await this.searchWithBackoff(query);

      if (!results?.results?.length) {
        const fallbackItems = await this.searchBingFallback(query, limit);
        if (fallbackItems.length > 0) {
          return { items: fallbackItems, providerId: 'bing-fallback' };
        }
        return { items: [], providerId: this.adapterId };
      }

      const items: AdapterSearchItem[] = results.results
        .map((result: DuckDuckGoResultItem, index: number) => ({
          title: String(result.title || 'Untitled').trim(),
          url: String(result.url || '').trim(),
          description: String(result.description || '').trim(),
          originalRank: index + 1,
          sourceQuery: query,
        }));

      return { items, providerId: this.adapterId };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn(`[DuckDuckGoSearchAdapter] DuckDuckGo failed, trying Bing fallback: ${err instanceof Error ? err.message : String(err)}`);

      const bingItems = await this.searchBingFallback(query, limit);
      if (bingItems.length > 0) {
        return { items: bingItems, providerId: 'bing-fallback' };
      }

      throw new SearchAdapterError(this.adapterId, err instanceof Error ? err.message : String(err));
    }
  }

  private async searchWithBackoff(query: string): Promise<DuckDuckGoSearchResponse> {
    return this.enqueue(async () => {
      const runSearch = () => search(query, { safeSearch: SafeSearchType.MODERATE });

      try {
        return await runSearch() as DuckDuckGoSearchResponse;
      } catch (error: unknown) {
        const err = asErrorLike(error);
        const message = String(err?.message || err || '');
        if (!RETRYABLE_RATE_LIMIT_PATTERN.test(message)) {
          throw err;
        }
        await this.delay(2_500);
        return await runSearch() as DuckDuckGoSearchResponse;
      }
    });
  }

  private async enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const previous = ddgQueue;
    let release: () => void = () => undefined;
    ddgQueue = new Promise<void>((resolve) => { release = resolve; });

    await previous.catch(() => undefined);
    try {
      const now = Date.now();
      const waitMs = Math.max(0, nextDdgAt - now);
      if (waitMs > 0) {
        await this.delay(waitMs);
      }
      nextDdgAt = Date.now() + 1_500;
      return await operation();
    } finally {
      release();
    }
  }

  private async searchBingFallback(query: string, limit: number): Promise<AdapterSearchItem[]> {
    try {
      const ddgHtmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      const ddgRes = await this.httpFetch(ddgHtmlUrl, {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'accept-language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (ddgRes.ok) {
        const ddgHtml = await ddgRes.text();
        const ddgParsed = this.parseDuckDuckGoHtmlResults(ddgHtml, query).slice(0, limit);
        if (ddgParsed.length > 0) {
          return ddgParsed;
        }
      }
    } catch (error) { logger.debug('Fall through to Bing HTML search', error); }

    try {
      const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=en-US&count=10`;
      const response = await this.httpFetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'accept-language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(10_000),
      });

      if (response.ok) {
        const html = await response.text();
        const bingItems = this.parseBingResults(html, query).slice(0, limit);
        if (bingItems.length > 0) {
          return bingItems;
        }
      }
    } catch (error) {
      logger.debug('Fall through to open knowledge API search', error);
    }

    return this.searchOpenKnowledgeFallback(query, limit);
  }

  private async searchOpenKnowledgeFallback(query: string, limit: number): Promise<AdapterSearchItem[]> {
    const collected: AdapterSearchItem[] = [];
    const seenUrls = new Set<string>();
    const addItem = (title: string, url: string, description: string) => {
      const cleanUrl = String(url || '').trim();
      const cleanTitle = this.stripHtml(title);
      if (!/^https?:\/\//i.test(cleanUrl) || !cleanTitle || seenUrls.has(cleanUrl)) return;
      seenUrls.add(cleanUrl);
      collected.push({
        title: cleanTitle,
        url: cleanUrl,
        description: this.stripHtml(description) || 'Summary unavailable.',
        originalRank: collected.length + 1,
        sourceQuery: query,
      });
    };

    try {
      const ddgApiUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
      const ddgRes = await this.httpFetch(ddgApiUrl, {
        headers: { accept: 'application/json', 'user-agent': 'ZavorthSearch/1.0' },
        signal: AbortSignal.timeout(8_000),
      });
      if (ddgRes.ok) {
        const ddgData = (await ddgRes.json()) as {
          Heading?: string;
          AbstractText?: string;
          AbstractURL?: string;
          RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
        };
        if (ddgData.AbstractURL && ddgData.AbstractText) {
          addItem(ddgData.Heading || query, ddgData.AbstractURL, ddgData.AbstractText);
        }
        for (const topic of ddgData.RelatedTopics || []) {
          if (collected.length >= limit) break;
          if (topic.FirstURL && topic.Text) {
            addItem(topic.Text.split(' - ')[0] || query, topic.FirstURL, topic.Text);
          }
        }
      }
    } catch (error) { logger.debug('DuckDuckGo API search failed; continue to Wikipedia MediaWiki search API', error); }

    if (collected.length < limit) {
      try {
        const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${Math.max(limit, 5)}&utf8=&format=json`;
        const wikiRes = await this.httpFetch(wikiUrl, {
          headers: { accept: 'application/json', 'user-agent': 'ZavorthSearch/1.0' },
          signal: AbortSignal.timeout(8_000),
        });
        if (wikiRes.ok) {
          const wikiData = (await wikiRes.json()) as {
            query?: { search?: Array<{ title?: string; snippet?: string }> };
          };
          for (const hit of wikiData.query?.search || []) {
            if (collected.length >= limit) break;
            if (!hit.title) continue;
            const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`;
            addItem(hit.title, pageUrl, hit.snippet || hit.title);
          }
        }
      } catch (error) { logger.debug('Wikipedia search failed; return whatever was collected', error); }
    }

    return collected.slice(0, limit);
  }

  private parseDuckDuckGoHtmlResults(html: string, sourceQuery: string): AdapterSearchItem[] {
    const source = String(html || '');
    const matches = Array.from(
      source.matchAll(
        /<a\b[^>]*class=["'][^"']*result__a[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      ),
    );
    return matches
      .map((match, index) => {
        const startIdx = (match.index ?? 0) + match[0].length;
        const nextIdx = matches[index + 1]?.index ?? source.length;
        const tailSegment = source.slice(startIdx, nextIdx);
        const snippetMatch = tailSegment.match(
          /<(?:a|div|span)\b[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i,
        );
        const rawHref = this.stripHtml(match[1] || '');
        const normalizedUrl = this.normalizeDdgRedirectUrl(rawHref);
        const title = this.stripHtml(match[2] || '');
        const description = snippetMatch?.[1] ? this.stripHtml(snippetMatch[1]) : 'Snippet unavailable.';
        return { title, url: normalizedUrl, description, originalRank: index + 1, sourceQuery };
      })
      .filter((item) => /^https?:\/\//i.test(item.url) && item.title.length > 0);
  }

  private normalizeDdgRedirectUrl(url: string): string {
    const raw = String(url || '').trim();
    if (raw.startsWith('//')) {
      try {
        const parsed = new URL(`https:${raw}`);
        const uddg = parsed.searchParams.get('uddg');
        if (uddg && /^https?:\/\//i.test(uddg)) return uddg;
      } catch {
        return `https:${raw}`;
      }
      return `https:${raw}`;
    }
    try {
      const parsed = new URL(raw);
      const uddg = parsed.searchParams.get('uddg');
      if (uddg && /^https?:\/\//i.test(uddg)) return uddg;
    } catch {
      return raw;
    }
    return raw;
  }

  private parseBingResults(html: string, sourceQuery: string): AdapterSearchItem[] {
    return Array.from(String(html || '').matchAll(/<li\b[^>]*class=["'][^"']*\bb_algo\b[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi))
      .map((match, index) => {
        const block = match[1] || '';
        const linkMatch = block.match(/<h2\b[^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/h2>/i);
        if (!linkMatch?.[1] || !linkMatch?.[2]) {
          return null;
        }
        const descMatch = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
        return {
          title: this.stripHtml(linkMatch[2]),
          url: this.normalizeBingUrl(this.stripHtml(linkMatch[1])),
          description: descMatch?.[1] ? this.stripHtml(descMatch[1]) : 'Snippet unavailable.',
          originalRank: index + 1,
          sourceQuery,
        };
      })
      .filter((item): item is AdapterSearchItem => Boolean(item?.url && item.title))
      .filter((item, idx, arr) => arr.findIndex((c) => c.url === item.url) === idx)
      .slice(0, 8);
  }

  private normalizeBingUrl(url: string): string {
    const raw = String(url || '').trim();
    try {
      const parsed = new URL(raw);
      if (!parsed.hostname.endsWith('bing.com')) {
        return raw;
      }
      const encoded = parsed.searchParams.get('u');
      if (!encoded) {
        return raw;
      }
      const base64 = encoded.startsWith('a1') ? encoded.slice(2) : encoded;
      const decoded = Buffer.from(base64.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf8');
      return /^https?:\/\//i.test(decoded) ? decoded : raw;
    } catch (error: unknown) {
      return raw;
    }
  }

  private stripHtml(text: string): string {
    return collapseWhitespace(String(text || '')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
      .replace(/&nbsp;/g, ' ')).trim();
  }

  private async delay(ms: number): Promise<void> {
    await new Promise<void>((resolve) => setTimeout(resolve, ms));
  }
}

export class SearchAdapterError extends Error {
  public readonly adapterId: string;

  constructor(adapterId: string, detail: string) {
    super(`[${adapterId}] Search adapter error: ${detail}`);
    this.name = 'SearchAdapterError';
    this.adapterId = adapterId;
  }
}
