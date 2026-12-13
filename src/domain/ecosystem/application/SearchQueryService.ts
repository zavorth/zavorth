import { asErrorLike } from '../../../utils/errorLike.js';
import { collapseWhitespace } from '../../../i18n/caseInsensitiveReplace.js';
import {
  DuckDuckGoSearchAdapter,
  SearchAdapterError,
} from '../../providers/infrastructure/adapters/DuckDuckGoSearchAdapter.js';
import {
  GroundingAdapterError,
} from '../../providers/infrastructure/adapters/GeminiGroundingSearchAdapter.js';
import { ProviderGroundingSearchAdapter } from '../../providers/infrastructure/adapters/ProviderGroundingSearchAdapter.js';
import { ProviderFactory } from '../../providers/infrastructure/adapters/ProviderFactory.js';
import { resolveOperationSelection } from '../../providers/application/services/ProviderOperationSelection.js';
import {
  SearchProviderLiveAdapter,
} from '../../execution/infrastructure/adapters/WebResearchLiveAdapters.js';
import { safeFetch } from '../../security/SafeFetchService.js';
import { PROVIDER_LABELS } from '../../providers/catalog/ProviderIdentifiers.js';
import { envEntry } from '@zavorth/config/processEnvironment.js';
/**
 * SearchQueryService - Zavorth-native unified web search orchestration service.
 *
 * This service is the core of the `search.query` capability. It unifies the surfaces
 * de busca que antes estavam dispersas entre WebSearchTool e DeepSearchService,
 * behind a canonical pipeline:
 *
    // 1. Validation.
 * 2. Evaluate network/content policy.
 * 3. Resolve effective evidence mode and domain.
 * 4. Selecionar e invocar o adapter correto.
 * 5. Normalize results with evidence scoring.
 * 6. Apply host diversification.
 * 7. Extract page content when requested.
 * 8. Montar quality gate e resultado final.
 *
 * The service NEVER:
 * - Retorna dados do provedor como autoridade.
 * - Accepts an endpoint as the canonical source.
 * - Bypasses network policy.
 *
 * Architectural references:
 * - docs/native-absorption-execution-plan.md
 * - src/contracts/SearchQueryContract.ts
 *
 * @module services/SearchQueryService
 * @since 2026-05-03
 * @author Zavorth Core Team
 */

import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import {
  inferEvidenceDomainFromText,
  getEvidenceDomainProfile,
  scoreEvidenceSource,
  normalizeHost,
  type EvidenceDomainProfile,
} from '../../execution/agents/EvidenceDomainProfiles.js';
import {
  NewsRssAdapter,
  NEWS_RSS_ADAPTER_ID,
} from '../../providers/infrastructure/adapters/NewsRssAdapter.js';
import {
  buildSeedSourceItems,
  resolveSeedSourceRedirects,
} from '../../providers/infrastructure/adapters/SeedSourceRegistry.js';
import { augmentSearchQuery } from '../../providers/infrastructure/adapters/SearchQueryAugmentor.js';
import type {
  SearchQueryRequest,
  SearchQueryResult,
  SearchQueryPolicyDecision,
  SearchResultItem,
  SearchQualityGate,
  SearchQueryError,
  SearchQueryMode,
  SearchEvidenceDomain,
  ISearchQueryAdapter,
  AdapterSearchOutput,
  AdapterSearchItem,
} from '../../../contracts/core/SearchQueryContract.js';
import type {
  ISemanticIntentClassifier,
  IRelevanceScorer,
  SemanticIntent,
  RelevanceScore,
} from '../../../contracts/search/SemanticIntentContract.js';
import type {
  ISearchAdapter,
} from '../../../contracts/search/SearchAdapterContract.js';
import type { IImageSearchAdapter, IVideoSearchAdapter } from '../../../contracts/search/ImageSearchAdapterContract.js';
import {
  MediaSearchRegistry,
  defaultMediaSearchRegistry,
} from './MediaSearchRegistry.js';
import { registerDefaultOpenWebMediaAdapters } from '../../providers/infrastructure/adapters/WebMediaSearchAdapters.js';
import { StructuralIntentClassifier } from '../search/search/StructuralIntentClassifier.js';
import { StructuralRelevanceScorer } from '../search/search/StructuralRelevanceScorer.js';


import { wrapUntrustedContent } from '../../security/UntrustedContent.js';

const MAX_RESULTS = 10;

const NEWS_INTENT_TOPICS: ReadonlyArray<SemanticIntent['topic']> = [
  'news',
  'public_policy',
];

export interface SearchQueryServiceOptions {
  readonly adapters?: ReadonlyArray<ISearchQueryAdapter | ISearchAdapter>;
  readonly imageSearchAdapters?: ReadonlyArray<IImageSearchAdapter>;
  readonly videoSearchAdapters?: ReadonlyArray<IVideoSearchAdapter>;
  readonly mediaRegistry?: MediaSearchRegistry;
  readonly intentClassifier?: ISemanticIntentClassifier;
  readonly relevanceScorer?: IRelevanceScorer;
  readonly relevanceMinScore?: number;
}

export class SearchQueryService {
  private readonly adapters: Map<string, ISearchQueryAdapter | ISearchAdapter>;
  private readonly explicitImageAdapters?: ReadonlyArray<IImageSearchAdapter>;
  private readonly explicitVideoAdapters?: ReadonlyArray<IVideoSearchAdapter>;
  private readonly mediaRegistry: MediaSearchRegistry;
  private readonly intentClassifier: ISemanticIntentClassifier;
  private readonly relevanceScorer: IRelevanceScorer;
  private readonly relevanceMinScore: number;
  private readonly explicitRelevanceMinScore: boolean;

  constructor(options: SearchQueryServiceOptions = {}) {
    this.adapters = new Map();
    const adapterList = options.adapters || createDefaultSearchAdapters();
    for (const adapter of adapterList) {
      this.adapters.set(adapter.adapterId, adapter as ISearchQueryAdapter | ISearchAdapter);
    }
    this.mediaRegistry = options.mediaRegistry ?? defaultMediaSearchRegistry;
    if (
      !options.mediaRegistry &&
      !options.adapters &&
      !options.imageSearchAdapters &&
      this.mediaRegistry.listImageAdapters().length === 0
    ) {
      registerDefaultOpenWebMediaAdapters(this.mediaRegistry);
    }
    this.explicitImageAdapters =
      options.imageSearchAdapters ?? (options.adapters && !options.mediaRegistry ? [] : undefined);
    this.explicitVideoAdapters =
      options.videoSearchAdapters ?? (options.adapters && !options.mediaRegistry ? [] : undefined);
    this.intentClassifier = options.intentClassifier ?? new StructuralIntentClassifier();
    this.relevanceScorer = options.relevanceScorer ?? new StructuralRelevanceScorer();
    this.relevanceMinScore = options.relevanceMinScore ?? 0.35;
    this.explicitRelevanceMinScore = options.relevanceMinScore !== undefined;
  }

  /**
   * Executes web search end-to-end.
   *
   * Flow: request -> validate -> policy -> adapter -> normalize -> quality gate -> result
   */
  public async search(request: SearchQueryRequest): Promise<SearchQueryResult> {
    const processedAt = new Date().toISOString();

    // 1. Validation.
    const validationError = this.validateRequest(request);
    if (validationError) {
      return this.buildErrorResult(validationError, request, processedAt);
    }

    // 2. Policy.
    const policyDecision = this.evaluatePolicy(request);
    if (!policyDecision.allowed) {
      return this.buildPolicyBlockedResult(policyDecision, request, processedAt);
    }

    // 3. Resolve effective mode and domain.
    const mode = request.mode || 'deep';
    const evidenceDomain = this.resolveEvidenceDomain(request);
    const profile = getEvidenceDomainProfile(evidenceDomain);

    // 4. Select and invoke adapter.
    const effectiveQuery = policyDecision.queryModified && policyDecision.sanitizedQuery
      ? policyDecision.sanitizedQuery
      : request.query;

    const augmentation = mode === 'deep'
      ? augmentSearchQuery(effectiveQuery, request.evidenceDomain || 'auto')
      : { augmentationApplied: false, effectiveQuery };
    const augmentedRequest = augmentation.augmentationApplied
      ? { ...request, query: augmentation.effectiveQuery }
      : { ...request, query: effectiveQuery };

    const intent = await this.intentClassifier.classify({
      query: augmentedRequest.query,
      explicitDomain: evidenceDomain,
      mode,
      providerHints: augmentedRequest.providerHints,
    });

    let adapterOutput: AdapterSearchOutput;
    try {
      adapterOutput = await this.invokeAdapterWithFallback(augmentedRequest, mode, evidenceDomain, intent);
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Search Query] search failed', error);
      return this.buildAdapterErrorResult(err, request, policyDecision, processedAt);
    }

    const seedItems = mode === 'deep' ? buildSeedSourceItems(request, intent) : [];
    const resolvedSeedItems = seedItems.length > 0 ? await resolveSeedSourceRedirects(seedItems) : [];

    // 5. Normalize results with evidence scoring + relevance filtering.
    const limit = Math.min(request.limit || 5, MAX_RESULTS);
    const scoredItems = resolvedSeedItems.length > 0
      ? this.mergeAdapterOutputs(adapterOutput, resolvedSeedItems, evidenceDomain)
      : this.scoreAndNormalize(adapterOutput, evidenceDomain);
    const combinedItems = await this.applyRelevanceFilter(scoredItems, augmentedRequest.query, intent);

    // 6. Diversify hosts.
    const diversified = this.diversifyHosts(combinedItems, limit);

    // 7. Extract page content (if deep + extractPages, but skip for RSS/news items).
    const shouldExtract = request.extractPages !== false && mode === 'deep';
    const isRssResult = adapterOutput.providerId === NEWS_RSS_ADAPTER_ID;
    if (shouldExtract && !isRssResult) {
      await this.extractTopPages(diversified, 3);
    }

    // 8. Build quality gate & verified web media collection.
    const isNewsQuery = this.isNewsIntent(intent);
    const qualityGate = this.buildQualityGate(diversified, profile, isNewsQuery, limit);
    const media = this.mergeAdapterMedia(
      adapterOutput.media,
      this.collectVerifiedMedia(diversified),
    );
    const initialVideos = Array.isArray(adapterOutput.videos) ? [...adapterOutput.videos] : [];
    const imageAdapters = this.getImageAdapters();
    const videoAdapters = this.getVideoAdapters();
    const [extraVideos] = await Promise.all([
      !isRssResult && initialVideos.length === 0 && videoAdapters.length > 0
        ? this.collectVerifiedVideosWithAdapters(effectiveQuery, videoAdapters)
        : Promise.resolve([]),
      !isRssResult && media.length < 4 && imageAdapters.length > 0
        ? this.enrichVerifiedMediaWithImageAdapters(effectiveQuery, media, imageAdapters)
        : Promise.resolve(),
    ]);
    const videos = initialVideos.length > 0 ? initialVideos : extraVideos;

    // 9. Final result.
    return {
      ok: true,
      mode,
      evidenceDomain,
      items: diversified,
      ...(media.length > 0 ? { media } : {}),
      ...(videos.length > 0 ? { videos } : {}),
      groundedSynthesis: adapterOutput.groundedSynthesis || null,
      policyDecision,
      qualityGate,
      summary: `${diversified.length} result(s) found for "${effectiveQuery}" (mode: ${mode}, domain: ${evidenceDomain}).`,
      processedAt,
    };
  }

  private isNewsIntent(intent: SemanticIntent): boolean {
    return NEWS_INTENT_TOPICS.includes(intent.topic);
  }

  private async applyRelevanceFilter(
    items: SearchResultItem[],
    query: string,
    intent: SemanticIntent,
  ): Promise<SearchResultItem[]> {
    if (items.length === 0) return items;
    if (this.isNewsIntent(intent)) {
      return items;
    }
    const minScore = this.relevanceMinScore;
    const scored = await Promise.all(
      items.map(async (item) => {
        const result: RelevanceScore = await this.relevanceScorer.score({
          itemTitle: item.title,
          itemSnippet: item.snippet,
          itemUrl: item.url,
          query,
          intent,
        });
        return { item, result };
      }),
    );
    const filtered = scored
      .filter((entry) => entry.result.score >= minScore)
      .map((entry) => entry.item);
    return filtered.length > 0 || this.explicitRelevanceMinScore ? filtered : items;
  }

  private validateRequest(request: SearchQueryRequest): SearchQueryError | null {
    if (!request.query || typeof request.query !== 'string' || request.query.trim().length === 0) {
      return {
        code: 'INVALID_REQUEST',
        message: 'The query field is required and must be a non-empty string.',
      };
    }
    return null;
  }

  private evaluatePolicy(request: SearchQueryRequest): SearchQueryPolicyDecision {
    // Sanitize the query (fix common name transcription errors).
    const sanitized = this.sanitizeQuery(request.query);
    const modified = sanitized !== request.query;

    return {
      allowed: true,
      reason: 'Search allowed by network policy.',
      policySource: 'network-scope',
      queryModified: modified,
      sanitizedQuery: modified ? sanitized : null,
    };
  }

  private sanitizeQuery(query: string): string {
    return collapseWhitespace(String(query || '')
      .replace(/\bopen\s+eye\b/gi, PROVIDER_LABELS.openai)
      .replace(/\bopeneye\b/gi, PROVIDER_LABELS.openai)
      .replace(/\banttropic\b/gi, PROVIDER_LABELS.anthropic)
      .replace(/\banthropi[ck]\b/gi, PROVIDER_LABELS.anthropic)
      .replace(/\bmeta\s+al\b/gi, 'Meta AI')
      .replace(/\bgoogle\s+deep\s+mind\b/gi, 'Google DeepMind'))
      .trim();
  }

  private resolveEvidenceDomain(request: SearchQueryRequest): SearchEvidenceDomain {
    if (request.evidenceDomain && request.evidenceDomain !== 'auto') {
      return request.evidenceDomain;
    }
    return inferEvidenceDomainFromText(request.query) as SearchEvidenceDomain;
  }

  private async invokeAdapterWithFallback(
    request: SearchQueryRequest,
    mode: SearchQueryMode,
    evidenceDomain: SearchEvidenceDomain,
    intent: SemanticIntent,
  ): Promise<AdapterSearchOutput> {
    const requestedProvider = this.requestedProviderId(request);
    if (requestedProvider && mode !== 'grounded' && !this.findAdapterForMode(mode, requestedProvider)) {
      const groundingAdapter = this.findAdapterForMode('grounded', requestedProvider)
        || this.findAdapterForMode('grounded');
      if (groundingAdapter) {
        return this.invokeAdapter(groundingAdapter, request, intent);
      }
    }

    const useRssFirst = this.isNewsIntent(intent);
    let rssAlreadyCalled = false;
    if (useRssFirst) {
      const rssAdapter = this.adapters.get(NEWS_RSS_ADAPTER_ID);
      if (rssAdapter) {
        try {
          const rssOutput = await this.invokeAdapter(rssAdapter, request, intent);
          rssAlreadyCalled = true;
          if (rssOutput.items.length > 0) {
            return rssOutput;
          }
        } catch (error: unknown) {
          logger.warn('[SearchQueryService] RSS adapter failed, falling back', error);
          rssAlreadyCalled = true;
        }
      }
    }

    if (mode === 'grounded') {
      const groundingAdapter = (requestedProvider ? this.findAdapterForMode('grounded', requestedProvider) : null)
        || this.findAdapterForMode('grounded');
      if (groundingAdapter) {
        try {
          const result = await this.invokeAdapter(groundingAdapter, request, intent);
          if (
            result.items.length > 0
            || (
              result.groundedSynthesis?.synthesizedText
              && result.groundedSynthesis.synthesizedText.length > 50
              && (result.groundedSynthesis.citations?.length ?? 0) > 0
            )
          ) {
            return result;
          }
        } catch (error: unknown) {
          const err = asErrorLike(error);
          logger.warn(`[SearchQueryService] Grounding failed, falling back to DDG: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    const ddgAdapter = (mode === 'grounded' ? null : this.findAdapterForMode(mode, requestedProvider))
      || this.findAdapterForMode('quick', requestedProvider)
      || this.findAdapterForMode('deep', requestedProvider)
      || this.findAdapterForMode('quick')
      || this.findAdapterForMode('deep');

    let ddgOutput: AdapterSearchOutput | null = null;
    if (ddgAdapter) {
      try {
        ddgOutput = await this.invokeAdapter(ddgAdapter, request, intent);
        if (ddgOutput.items.length > 0) {
          return ddgOutput;
        }
      } catch (error: unknown) {
        logger.warn('[SearchQueryService] DDG failed, attempting Bing fallback', error);
      }
    }

    const needsBingFallback = evidenceDomain === 'general' || useRssFirst;
    if (needsBingFallback && !rssAlreadyCalled) {
      const rssAdapter = this.adapters.get(NEWS_RSS_ADAPTER_ID);
      if (rssAdapter) {
        try {
          const rssOutput = await this.invokeAdapter(rssAdapter, request, intent);
          if (rssOutput.items.length > 0) {
            return rssOutput;
          }
        } catch (error: unknown) {
          logger.warn('[SearchQueryService] Bing-style RSS fallback failed', error);
        }
      }
    }

    if (ddgOutput) {
      return ddgOutput;
    }

    if (!ddgAdapter) {
      throw new Error('No search adapter available.');
    }

    return this.invokeAdapter(ddgAdapter, request, intent);
  }

  private async invokeAdapter(
    adapter: ISearchQueryAdapter | ISearchAdapter,
    request: SearchQueryRequest,
    intent: SemanticIntent,
  ): Promise<AdapterSearchOutput> {
    const candidate = adapter as unknown as { search: (req: SearchQueryRequest, intent?: SemanticIntent) => Promise<AdapterSearchOutput> };
    return adapter.adapterId === NEWS_RSS_ADAPTER_ID
      ? candidate.search(request, intent)
      : candidate.search(request);
  }

  private mergeAdapterOutputs(
    primary: AdapterSearchOutput,
    seedItems: AdapterSearchItem[],
    evidenceDomain: SearchEvidenceDomain,
  ): SearchResultItem[] {
    const allItems: AdapterSearchItem[] = [
      ...seedItems.map((item) => ({ ...item, originalRank: item.originalRank - 1000 })),
      ...primary.items,
    ];

    const scored = allItems.map((item) => {
      const score = scoreEvidenceSource(
        { title: item.title, url: item.url, description: item.description },
        evidenceDomain,
      );
      return {
        title: item.title,
        url: item.url,
        snippet: this.wrapUntrustedWebEvidence(item.description, item.url, 'search_snippet'),
        host: normalizeHost(item.url) || 'unknown',
        evidenceScore: score.score,
        highSignal: score.highSignal,
        scoreReasons: score.reasons,
        providerEvidence: {
          providerId: item.metadata?.sourceType === 'seed-source' ? 'seed-sources' : primary.providerId,
          effectiveQuery: item.sourceQuery,
          originalRank: item.originalRank,
          metadata: item.metadata,
        },
      } as SearchResultItem;
    });

    return scored.sort((a, b) => {
      const byScore = b.evidenceScore - a.evidenceScore;
      if (byScore !== 0) return byScore;
      return a.providerEvidence.originalRank - b.providerEvidence.originalRank;
    });
  }

  private findAdapterForMode(mode: SearchQueryMode, providerId: string | null = null): ISearchQueryAdapter | ISearchAdapter | null {
    if (providerId) {
      const normalized = providerId.toLowerCase().trim();
      const direct = this.adapters.get(providerId);
      if (direct?.adapterId !== NEWS_RSS_ADAPTER_ID && direct?.supportedModes.includes(mode)) {
        return direct;
      }
      for (const adapter of this.adapters.values()) {
        if (adapter.adapterId === NEWS_RSS_ADAPTER_ID) continue;
        const aid = adapter.adapterId.toLowerCase();
        const matches = aid === normalized
          || aid.startsWith(normalized)
          || aid.includes(normalized);
        if (matches && adapter.supportedModes.includes(mode)) {
          return adapter;
        }
      }
      return null;
    }
    for (const adapter of this.adapters.values()) {
      if (adapter.adapterId === NEWS_RSS_ADAPTER_ID) continue;
      if (adapter.supportedModes.includes(mode)) {
        return adapter;
      }
    }
    return null;
  }

  private requestedProviderId(request: SearchQueryRequest): string | null {
    const hints = request.providerHints || {};
    const value = hints.providerId
      || hints.searchProvider
      || hints.preferredProvider
      || envEntry('ZAVORTH_SEARCH_PROVIDER');
    const normalized = String(value || '').trim();
    return normalized
      && normalized !== 'local'
      && normalized !== 'skip'
      && normalized !== 'ollama-web'
      ? normalized
      : null;
  }

  private scoreAndNormalize(
    output: AdapterSearchOutput,
    evidenceDomain: SearchEvidenceDomain,
  ): SearchResultItem[] {
    return output.items.filter((item) => !this.isPrivateUrl(item.url)).map((item) => {
      const score = scoreEvidenceSource(
        { title: item.title, url: item.url, description: item.description },
        evidenceDomain,
      );

      return {
        title: item.title,
        url: item.url,
        snippet: this.wrapUntrustedWebEvidence(item.description, item.url, 'search_snippet'),
        host: normalizeHost(item.url) || 'unknown',
        evidenceScore: score.score,
        highSignal: score.highSignal,
        scoreReasons: score.reasons,
        providerEvidence: {
          providerId: output.providerId,
          effectiveQuery: item.sourceQuery,
          originalRank: item.originalRank,
          metadata: item.metadata,
        },
      };
    }).sort((a, b) => {
      const byScore = b.evidenceScore - a.evidenceScore;
      if (byScore !== 0) return byScore;
      return a.providerEvidence.originalRank - b.providerEvidence.originalRank;
    });
  }

  private isPrivateUrl(url: string): boolean {
    return typeof url === 'string' && /^(https?:\/\/)?(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|::1|localhost)/i.test(url);
  }

  private diversifyHosts(items: SearchResultItem[], limit: number): SearchResultItem[] {
    const seenHosts = new Set<string>();
    const selected: SearchResultItem[] = [];
    const remaining: SearchResultItem[] = [];

    for (const item of items) {
      if (!seenHosts.has(item.host) && selected.length < limit) {
        selected.push(item);
        seenHosts.add(item.host);
      } else {
        remaining.push(item);
      }
    }

    const hostCounts = new Map<string, number>();
    for (const item of selected) {
      hostCounts.set(item.host, (hostCounts.get(item.host) || 0) + 1);
    }

    for (const item of remaining) {
      if (selected.length >= limit) break;
      const count = hostCounts.get(item.host) || 0;
      const maxPerHost = item.highSignal ? 2 : 1;
      if (count < maxPerHost) {
        selected.push(item);
        hostCounts.set(item.host, count + 1);
      }
    }

    return selected.slice(0, limit);
  }

  private async extractTopPages(items: SearchResultItem[], maxExtract: number): Promise<void> {
    const targets = items.slice(0, maxExtract);

    await Promise.all(targets.map(async (item) => {
      try {
        item.extractedContent = await this.extractPageExcerpt(item.url);
      } catch (error: unknown) {item.extractedContent = { error: 'extraction_failed' };
      }
    }));
  }

  private async extractPageExcerpt(url: string): Promise<SearchResultItem['extractedContent']> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6_000);
    if (typeof (timeout as unknown as { unref?: () => void }).unref === 'function') {
      (timeout as unknown as { unref: () => void }).unref();
    }

    const isPrivateUrl = typeof url === 'string' && /^(https?:\/\/)?(127\.|10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|0\.0\.0\.0|::1|localhost)/i.test(url);
    if (isPrivateUrl) {
      clearTimeout(timeout);
      return { error: 'Page extraction: unavailable (private or loopback)' };
    }

    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'user-agent': 'Zavorth/1.0 (+local assistant; evidence extraction)',
          'accept': 'text/html,text/plain,application/xhtml+xml;q=0.9,*/*;q=0.2',
        },
      });

      if (!response.ok) {
        return { error: `HTTP ${response.status}` };
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (Number.isFinite(contentLength) && contentLength > 1_500_000) {
        return { error: 'page too large' };
      }

      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (contentType && !/(text\/html|text\/plain|application\/xhtml\+xml)/.test(contentType)) {
        return { error: `unsupported content-type ${contentType}` };
      }

      const raw = await response.text();
      const title = this.extractHtmlTitle(raw);
      const publishedAt = this.extractPublishedDate(raw);
      const imageUrls = this.extractHtmlImages(raw, url, 3);
      const imageUrl = imageUrls[0] ?? null;
      const faviconUrl = this.extractHtmlFaviconUrl(raw, url);
      const excerpt = this.htmlToText(raw).slice(0, 1400).trim();

      if (!excerpt) {
        return { title, publishedAt, imageUrl, imageUrls, faviconUrl, error: 'empty extracted text' };
      }

      return {
        title,
        excerpt: this.wrapUntrustedWebEvidence(excerpt, url, 'page_excerpt'),
        publishedAt,
        imageUrl,
        imageUrls,
        faviconUrl,
      };
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Search Query] operation failed', error);
    const rawMessage = err?.name === 'AbortError' ? 'timeout' : (err?.message || String(err));
      const isPrivate = typeof rawMessage === 'string' && /private or loopback/i.test(rawMessage);
      return { error: isPrivate ? 'Page extraction: unavailable (private or loopback)' : rawMessage };
  } finally {
      clearTimeout(timeout);
    }
  }

  private extractHtmlTitle(raw: string): string {
    const match = raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    return match?.[1] ? this.stripHtml(match[1]).slice(0, 180) : '';
  }

  private extractPublishedDate(raw: string): string {
    const timeMatch = raw.match(/<time\b[^>]*datetime=["']([^"']+)["']/i);
    if (timeMatch?.[1]) return timeMatch[1].slice(0, 80);

    const metaMatch = raw.match(
      /<meta\b[^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished|date|pubdate|publishdate)["'][^>]*content=["']([^"']+)["'][^>]*>/i,
    );
    return metaMatch?.[1] ? metaMatch[1].slice(0, 80) : '';
  }

  private resolveSafeMediaAssetUrl(candidate: string | undefined, pageUrl: string): string | null {
    const trimmed = String(candidate || '').trim();
    if (!trimmed) return null;
    try {
      const resolved = new URL(trimmed, pageUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
        return null;
      }
      const href = resolved.toString();
      if (this.isPrivateUrl(href)) {
        return null;
      }
      return href;
    } catch {
      return null;
    }
  }

  private extractMetaTagContent(raw: string, attrValue: string): string | undefined {
    const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(`<meta\\b[^>]*(?:property|name|itemprop)=["']${escaped}["'][^>]*content=["']([^"']+)["'][^>]*>`, 'i'),
      new RegExp(`<meta\\b[^>]*content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["']${escaped}["'][^>]*>`, 'i'),
    ];
    for (const pattern of patterns) {
      const match = raw.match(pattern);
      if (match?.[1]) return match[1].trim();
    }
    return undefined;
  }

  private extractHtmlImages(raw: string, pageUrl: string, maxImages = 3): string[] {
    const scoredCandidates: Array<{ url: string; score: number }> = [];
    const seen = new Set<string>();

    const pushCandidate = (candidate: string | undefined, baseScore: number) => {
      const safe = this.resolveSafeMediaAssetUrl(candidate, pageUrl);
      if (!safe || seen.has(safe)) return;
      if (/1x1|spacer|tracking[_-]?pixel|\.svg(?:\?|$)/i.test(safe)) return;
      if (/(?:logo|icon|avatar|sprite|badge|favicon|emoji|blank|spinner|loader|author|profile)/i.test(safe)) {
        return;
      }
      seen.add(safe);
      let score = baseScore;
      if (/(?:stock|pixabay|istock|shutterstock|getty|dreamstime|123rf|placeholder)/i.test(safe)) {
        score -= 25;
      }
      scoredCandidates.push({ url: safe, score });
    };

    pushCandidate(this.extractMetaTagContent(raw, 'og:image:secure_url'), 40);
    pushCandidate(this.extractMetaTagContent(raw, 'og:image'), 38);
    pushCandidate(this.extractMetaTagContent(raw, 'twitter:image:src'), 34);
    pushCandidate(this.extractMetaTagContent(raw, 'twitter:image'), 32);
    pushCandidate(this.extractMetaTagContent(raw, 'image'), 28);

    const linkImageMatch =
      raw.match(/<link\b[^>]*rel=["'][^"']*\bimage_src\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i) ||
      raw.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*\bimage_src\b[^"']*["'][^>]*>/i);
    if (linkImageMatch?.[1]) {
      pushCandidate(linkImageMatch[1], 30);
    }

    const jsonLdMatches = raw.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    );
    for (const block of jsonLdMatches) {
      const body = block[1] || '';
      const imageFieldMatch = body.match(/"image"\s*:\s*(?:\[\s*)?"(https?:\/\/[^"]+)"/i);
      if (imageFieldMatch?.[1]) {
        pushCandidate(imageFieldMatch[1], 30);
      }
    }

    const imgMatches = raw.matchAll(/<img\b([^>]*)>/gi);
    let imgChecked = 0;
    for (const imgMatch of imgMatches) {
      if (imgChecked >= 30) break;
      imgChecked += 1;
      const attrs = imgMatch[1] || '';
      const srcMatch = attrs.match(/\b(?:src|data-src)=["']([^"']+)["']/i);
      const src = srcMatch?.[1]?.trim();
      if (!src || src.startsWith('data:')) continue;
      if (!/\.(?:jpe?g|png|webp)(?:\?|$)/i.test(src)) continue;
      const widthMatch = attrs.match(/\bwidth=["']?(\d+)/i);
      const width = widthMatch ? Number(widthMatch[1]) : 0;
      if (width > 0 && width < 180) continue;
      const altMatch = attrs.match(/\balt=["']([^"']*)["']/i);
      const bonus = altMatch?.[1] && altMatch[1].trim().length >= 8 ? 6 : 0;
      pushCandidate(src, 20 + bonus);
    }

    scoredCandidates.sort((a, b) => b.score - a.score);
    return scoredCandidates.slice(0, maxImages).map((c) => c.url);
  }

  private extractHtmlFaviconUrl(raw: string, pageUrl: string): string | null {
    const linkMatch = raw.match(
      /<link\b[^>]*rel=["'][^"']*\b(?:icon|shortcut icon|apple-touch-icon)\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/i,
    ) || raw.match(
      /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*\b(?:icon|shortcut icon|apple-touch-icon)\b[^"']*["'][^>]*>/i,
    );
    const resolved = this.resolveSafeMediaAssetUrl(linkMatch?.[1], pageUrl);
    if (resolved) return resolved;
    try {
      const origin = new URL(pageUrl).origin;
      return this.resolveSafeMediaAssetUrl('/favicon.ico', origin);
    } catch {
      return null;
    }
  }

  private collectVerifiedMedia(items: SearchResultItem[]): Array<{
    imageUrl: string;
    sourceUrl: string;
    sourceHost: string;
    title?: string;
    faviconUrl?: string | null;
  }> {
    const seenImages = new Set<string>();
    const media: Array<{
      imageUrl: string;
      sourceUrl: string;
      sourceHost: string;
      title?: string;
      faviconUrl?: string | null;
    }> = [];
    for (const item of items) {
      const candidates =
        item.extractedContent?.imageUrls && item.extractedContent.imageUrls.length > 0
          ? item.extractedContent.imageUrls
          : item.extractedContent?.imageUrl
          ? [item.extractedContent.imageUrl]
          : [];
      for (const imageUrl of candidates) {
        if (!imageUrl || seenImages.has(imageUrl)) continue;
        seenImages.add(imageUrl);
        media.push({
          imageUrl,
          sourceUrl: item.url,
          sourceHost: item.host,
          title: item.extractedContent?.title || item.title,
          faviconUrl: item.extractedContent?.faviconUrl ?? null,
        });
        if (media.length >= 12) {
          return media;
        }
      }
    }
    return media;
  }

  private getImageAdapters(): ReadonlyArray<IImageSearchAdapter> {
    return this.explicitImageAdapters ?? this.mediaRegistry.listImageAdapters();
  }

  private getVideoAdapters(): ReadonlyArray<IVideoSearchAdapter> {
    return this.explicitVideoAdapters ?? this.mediaRegistry.listVideoAdapters();
  }

  private mergeAdapterMedia(
    providerMedia: AdapterSearchOutput['media'],
    extractedMedia: Array<{
      imageUrl: string;
      sourceUrl: string;
      sourceHost: string;
      title?: string;
      faviconUrl?: string | null;
    }>,
  ): Array<{
    imageUrl: string;
    sourceUrl: string;
    sourceHost: string;
    title?: string;
    faviconUrl?: string | null;
  }> {
    const merged: Array<{
      imageUrl: string;
      sourceUrl: string;
      sourceHost: string;
      title?: string;
      faviconUrl?: string | null;
    }> = [];
    const seen = new Set<string>();
    for (const item of [...(providerMedia ?? []), ...extractedMedia]) {
      if (!item.imageUrl || seen.has(item.imageUrl)) continue;
      seen.add(item.imageUrl);
      merged.push({ ...item });
      if (merged.length >= 12) break;
    }
    return merged;
  }

  private async enrichVerifiedMediaWithImageAdapters(
    query: string,
    media: Array<{
      imageUrl: string;
      sourceUrl: string;
      sourceHost: string;
      title?: string;
      faviconUrl?: string | null;
    }>,
    adapters: ReadonlyArray<IImageSearchAdapter>,
  ): Promise<void> {
    const seen = new Set(media.map((entry) => entry.imageUrl));
    const maxTotal = 12;
    for (const adapter of adapters) {
      const remaining = maxTotal - media.length;
      if (remaining <= 0) break;
      try {
        const found = await adapter.searchImages({
          query,
          limit: remaining,
          minWidth: 220,
          timeoutMs: 4000,
        });
        for (const img of found) {
          if (!img.imageUrl || seen.has(img.imageUrl)) continue;
          seen.add(img.imageUrl);
          media.push({
            imageUrl: img.imageUrl,
            sourceUrl: img.sourceUrl,
            sourceHost: img.sourceHost,
            title: img.title,
            faviconUrl: img.faviconUrl ?? null,
          });
          if (media.length >= maxTotal) return;
        }
      } catch (err) {
        logger.debug(`[Search Query] image adapter ${adapter.adapterId} skipped`, err);
      }
    }
  }

  private async collectVerifiedVideosWithAdapters(
    query: string,
    adapters: ReadonlyArray<IVideoSearchAdapter>,
  ): Promise<Array<{
    videoUrl: string;
    title: string;
    sourceHost: string;
    thumbnailUrl?: string | null;
    duration?: string | null;
  }>> {
    const videos: Array<{
      videoUrl: string;
      title: string;
      sourceHost: string;
      thumbnailUrl?: string | null;
      duration?: string | null;
    }> = [];
    const seen = new Set<string>();
    for (const adapter of adapters) {
      try {
        const found = await adapter.searchVideos({ query, limit: 4, timeoutMs: 4000 });
        for (const vid of found) {
          if (!vid.videoUrl || seen.has(vid.videoUrl)) continue;
          seen.add(vid.videoUrl);
          videos.push({
            videoUrl: vid.videoUrl,
            title: vid.title,
            sourceHost: vid.sourceHost,
            thumbnailUrl: vid.thumbnailUrl ?? null,
            duration: vid.duration ?? null,
          });
          if (videos.length >= 4) return videos;
        }
      } catch (err) {
        logger.debug(`[Search Query] video adapter ${adapter.adapterId} skipped`, err);
      }
    }
    return videos;
  }

  private htmlToText(raw: string): string {
    return this.stripHtml(
      raw
        .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
        .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
        .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|li|h1|h2|h3|section|article|div)>/gi, '\n'),
    )
      .replace(/\s+\n/g, '\n')
      .replace(/\n\s+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  private stripHtml(text: string): string {
    return collapseWhitespace(String(text || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' '))
      .trim();
  }

  private wrapUntrustedWebEvidence(content: string, sourceUrl: string, kind: string): string {
    return wrapUntrustedContent('untrusted_web_evidence', content, {
      source_url: sourceUrl,
      kind,
    });
  }

  private buildQualityGate(items: SearchResultItem[], profile: EvidenceDomainProfile, isNewsQuery: boolean = false, requestedLimit: number = 0): SearchQualityGate {
    const highSignalCount = items.filter((item) => item.highSignal).length;
    const hostDiversity = new Set(items.map((item) => item.host)).size;
    const highSignalRequired = profile.minHighSignalResults || 0;

    let status: SearchQualityGate['status'];
    if (items.length === 0) {
      status = 'insufficient_results';
    } else if (highSignalCount >= highSignalRequired) {
      status = 'evidence_sources_ranked';
    } else {
      status = 'weak_domain_sources';
    }

    const isNewsDomain = profile.domain === 'public_policy' || profile.domain === 'ai_news' || isNewsQuery;
    if (isNewsDomain) {
      const minNewsResults = Math.max(2, Math.min(requestedLimit || 3, 5));
      const minHostDiversity = Math.min(items.length, 3);
      if (items.length < minNewsResults) {
        status = 'insufficient_news_results';
      } else if (status === 'weak_domain_sources' && hostDiversity < minHostDiversity) {
        status = 'insufficient_news_results';
      } else if (status === 'weak_domain_sources' && hostDiversity >= minHostDiversity) {
        status = 'fresh_news_results_ok';
      } else if (status === 'evidence_sources_ranked' && hostDiversity >= minHostDiversity) {
        status = 'fresh_news_results_ok';
      }
    }

    return {
      status,
      highSignalCount,
      highSignalRequired,
      hostDiversity,
      guidance: profile.guidance || '',
      requestedLimit,
    };
  }

  private buildErrorResult(
    error: SearchQueryError,
    request: SearchQueryRequest,
    processedAt: string,
  ): SearchQueryResult {
    return {
      ok: false,
      mode: request.mode || 'deep',
      evidenceDomain: 'general',
      items: [],
      policyDecision: {
        allowed: true,
        reason: 'Search unavailable after adapter failure.',
        policySource: 'network-scope',
        queryModified: false,
      },
      error,
      qualityGate: { status: 'search_unavailable', highSignalCount: 0, highSignalRequired: 0, hostDiversity: 0, guidance: '' },
      summary: error.message,
      processedAt,
    };
  }

  private buildPolicyBlockedResult(
    policyDecision: SearchQueryPolicyDecision,
    request: SearchQueryRequest,
    processedAt: string,
  ): SearchQueryResult {
    return {
      ok: false,
      mode: request.mode || 'deep',
      evidenceDomain: 'general',
      items: [],
      policyDecision,
      error: { code: 'POLICY_BLOCKED', message: policyDecision.reason },
      qualityGate: { status: 'search_unavailable', highSignalCount: 0, highSignalRequired: 0, hostDiversity: 0, guidance: '' },
      summary: policyDecision.reason,
      processedAt,
    };
  }

  private buildAdapterErrorResult(
    err: unknown,
    request: SearchQueryRequest,
    policyDecision: SearchQueryPolicyDecision,
    processedAt: string,
  ): SearchQueryResult {
    const code = (err instanceof SearchAdapterError || err instanceof GroundingAdapterError)
      ? 'ALL_PROVIDERS_FAILED' as const
      : 'UNKNOWN_ERROR' as const;
    const message = err instanceof Error ? err.message : String(err);

    return {
      ok: false,
      mode: request.mode || 'deep',
      evidenceDomain: 'general',
      items: [],
      policyDecision,
      error: { code, message, providerDetail: message },
      qualityGate: { status: 'search_unavailable', highSignalCount: 0, highSignalRequired: 0, hostDiversity: 0, guidance: '' },
      summary: 'Search unavailable.',
      processedAt,
    };
  }
}

/**
 * Creates the default grounding search adapter through the central provider
 * system. Resolves whichever provider is configured for the 'search'
 * operation — never hardcodes a vendor.
 */
function createDefaultGroundingSearchAdapter(): ISearchAdapter | null {
  try {
    const selection = resolveOperationSelection('search');
    const provider = ProviderFactory.create(selection.providerId);
    return new ProviderGroundingSearchAdapter({ provider });
  } catch {
    // No provider configured yet: grounding search stays unavailable until
    // one is connected. Never a constructor failure, never a vendor default.
    return null;
  }
}

function createDefaultSearchAdapters(): Array<ISearchQueryAdapter | ISearchAdapter> {
  const groundingAdapter = createDefaultGroundingSearchAdapter();
  const adapters: Array<ISearchQueryAdapter | ISearchAdapter> = [
    new DuckDuckGoSearchAdapter(),
    ...(groundingAdapter ? [groundingAdapter] : []),
    new NewsRssAdapter(),
  ];

  const braveKey = envValue('BRAVE_SEARCH_API_KEY');
  if (braveKey) {
    adapters.push(new SearchProviderLiveAdapter({
      adapterId: 'brave',
      providerId: 'brave',
      searchUrl: envValue('BRAVE_SEARCH_URL') || 'https://api.search.brave.com/res/v1/web/search',
      apiKey: braveKey,
      requestStyle: 'brave',
      authHeaderName: 'X-Subscription-Token',
      authScheme: null,
    }));
  }

  const exaKey = envValue('EXA_API_KEY');
  if (exaKey) {
    adapters.push(new SearchProviderLiveAdapter({
      adapterId: 'exa',
      providerId: 'exa',
      searchUrl: envValue('EXA_SEARCH_URL') || 'https://api.exa.ai/search',
      apiKey: exaKey,
      requestStyle: 'exa',
    }));
  }

  const searxngUrl = envValue('SEARXNG_BASE_URL');
  if (searxngUrl) {
    adapters.push(new SearchProviderLiveAdapter({
      adapterId: 'searxng',
      providerId: 'searxng',
      searchUrl: searxngUrl,
      apiKey: envValue('SEARXNG_API_KEY'),
      requestStyle: 'searxng',
      authScheme: envValue('SEARXNG_API_KEY') ? 'Bearer' : null,
    }));
  }

  const tavilyKey = envValue('TAVILY_API_KEY');
  if (tavilyKey) {
    adapters.push(new SearchProviderLiveAdapter({
      adapterId: 'tavily',
      providerId: 'tavily',
      searchUrl: envValue('TAVILY_SEARCH_URL') || 'https://api.tavily.com/search',
      apiKey: tavilyKey,
      requestStyle: 'tavily',
    }));
  }

  const perplexityKey = envValue('PERPLEXITY_API_KEY');
  if (perplexityKey) {
    adapters.push(new ChatCompletionsSearchAdapter({
      adapterId: 'perplexity',
      providerId: 'perplexity',
      apiKey: perplexityKey,
      url: envValue('PERPLEXITY_SEARCH_URL') || 'https://api.perplexity.ai/chat/completions',
      model: envValue('PERPLEXITY_SEARCH_MODEL') || 'sonar',
    }));
  }

  const xaiKey = envValue('XAI_API_KEY');
  if (xaiKey) {
    adapters.push(new ChatCompletionsSearchAdapter({
      adapterId: 'grok',
      providerId: 'grok',
      apiKey: xaiKey,
      url: envValue('XAI_SEARCH_URL') || 'https://api.x.ai/v1/chat/completions',
      model: envValue('XAI_SEARCH_MODEL') || 'grok-4-1-fast',
      extraBody: {
        search_parameters: { mode: 'auto' },
      },
    }));
  }

  const kimiKey = envValue('KIMI_API_KEY') || envValue('MOONSHOT_API_KEY');
  if (kimiKey) {
    adapters.push(new ChatCompletionsSearchAdapter({
      adapterId: 'kimi',
      providerId: 'kimi',
      apiKey: kimiKey,
      url: envValue('KIMI_SEARCH_URL') || envValue('MOONSHOT_SEARCH_URL') || 'https://api.moonshot.ai/v1/chat/completions',
      model: envValue('KIMI_SEARCH_MODEL') || 'kimi-k2.5',
      extraBody: {
        tools: [{
          type: 'builtin_function',
          function: { name: '$web_search' },
        }],
      },
    }));
  }

  const minimaxKey = envValue('MINIMAX_CODE_PLAN_KEY')
    || envValue('MINIMAX_CODING_API_KEY')
    || envValue('MINIMAX_API_KEY');
  if (minimaxKey) {
    const baseUrl = envValue('MINIMAX_BASE_URL');
    adapters.push(new ChatCompletionsSearchAdapter({
      adapterId: 'minimax',
      providerId: 'minimax',
      apiKey: minimaxKey,
      url: envValue('MINIMAX_SEARCH_URL') || (baseUrl ? `${baseUrl.replace(/\/$/, '')}/chat/completions` : 'https://api.minimax.io/v1/chat/completions'),
      model: envValue('MINIMAX_SEARCH_MODEL') || envValue('MINIMAX_MODEL') || 'MiniMax-M2.7',
    }));
  }

  return adapters;
}

type ChatCompletionsSearchAdapterConfig = {
  adapterId: string;
  providerId: string;
  apiKey: string;
  url: string;
  model: string;
  extraBody?: Record<string, unknown>;
};

class ChatCompletionsSearchAdapter implements ISearchQueryAdapter {
  public readonly supportedModes: SearchQueryMode[] = ['quick', 'deep'];
  public readonly adapterId: string;
  private readonly config: ChatCompletionsSearchAdapterConfig;

  constructor(config: ChatCompletionsSearchAdapterConfig) {
    this.adapterId = config.adapterId;
    this.config = config;
  }

  public async search(request: SearchQueryRequest): Promise<AdapterSearchOutput> {
    const response = await safeFetch(this.config.url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages: [
          {
            role: 'system',
            content: 'Return a concise web search answer with source URLs. Do not invent citations.',
          },
          {
            role: 'user',
            content: request.query,
          },
        ],
        temperature: 0,
        ...this.config.extraBody,
      }),
    }, { serviceName: `${this.config.providerId} search adapter` });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(`${this.adapterId} search failed: ${readProviderError(payload, response.status)}`);
    }
    const text = String(readPath(payload, 'choices.0.message.content') || '').trim();
    const citations = collectCitationUrls(payload, text).slice(0, Math.min(request.limit || 5, 10));
    if (citations.length === 0) {
      throw new Error(`${this.adapterId} did not return verifiable web citations.`);
    }
    return {
      providerId: this.config.providerId,
      groundedSynthesis: {
        synthesizedText: text || `Search completed by ${this.config.providerId}.`,
        citations: citations.map((url) => ({
          title: titleFromUrl(url),
          url,
        })),
        modelId: this.config.model,
      },
      items: citations.map((url, index) => ({
        title: titleFromUrl(url),
        url,
        description: text.slice(0, 300) || `${this.config.providerId} citation ${index + 1}`,
        originalRank: index + 1,
        sourceQuery: request.query,
        metadata: {
          providerId: this.config.providerId,
          model: this.config.model,
        },
      })),
    };
  }
}

function envValue(name: string): string {
  return String(envEntry(name) || '').trim();
}

function collectCitationUrls(payload: unknown, text: string): string[] {
  const urls = new Set<string>();
  for (const value of [
    readPath(payload, 'citations'),
    readPath(payload, 'search_results'),
    readPath(payload, 'choices.0.message.citations'),
    readPath(payload, 'choices.0.message.search_results'),
    readPath(payload, 'choices.0.message.context.search_results'),
  ]) {
    for (const url of extractUrls(value)) {
      urls.add(url);
    }
  }
  for (const match of text.matchAll(/https?:\/\/[^\s)\]}>"']+/g)) {
    urls.add(match[0]);
  }
  return Array.from(urls);
}

function extractUrls(value: unknown): string[] {
  if (!value) {
    return [];
  }
  if (typeof value === 'string') {
    return Array.from(value.matchAll(/https?:\/\/[^\s)\]}>"']+/g)).map((match) => match[0]);
  }
  if (Array.isArray(value)) {
    return value.flatMap(extractUrls);
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return [
      ...extractUrls(record.url),
      ...extractUrls(record.link),
      ...extractUrls(record.href),
      ...extractUrls(record.source_url),
    ];
  }
  return [];
}

function titleFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch (error: unknown) {logger.warn('[Search Query] parsing failed', error); return url; }
}

function readProviderError(payload: unknown, status: number): string {
  return String(readPath(payload, 'error.message') || readPath(payload, 'message') || `HTTP ${status}`);
}

function readPath(payload: unknown, pathExpression: string): unknown {
  return pathExpression.split('.').reduce((current: unknown, key) => {
    if (current === null || current === undefined) {
      return undefined;
    }
    if (Array.isArray(current) && /^\d+$/.test(key)) {
      return current[Number(key)];
    }
    if (typeof current === 'object') {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, payload);
}
