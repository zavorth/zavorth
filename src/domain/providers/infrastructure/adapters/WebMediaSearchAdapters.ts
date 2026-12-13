import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { safeFetch } from '../../../security/SafeFetchService.js';
import type {
  IImageSearchAdapter,
  IVideoSearchAdapter,
  ImageSearchRequest,
  ImageSearchResultItem,
  VideoSearchRequest,
  VideoSearchResultItem,
} from '../../../../contracts/search/ImageSearchAdapterContract.js';
import type { MediaSearchRegistry } from '../../../ecosystem/application/MediaSearchRegistry.js';
import { OpenWebImageSearchAdapter } from './OpenWebImageSearchAdapter.js';

const DUCKDUCKGO_BASE = 'https://duckduckgo.com';
const BING_IMAGES_BASE = 'https://www.bing.com/images/search';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DEFAULT_MIN_WIDTH = 220;
const DEFAULT_LIMIT = 8;
const DEFAULT_TIMEOUT_MS = 4500;

const REJECTED_MEDIA_PATTERNS = [
  /\b(?:icon|favicon|sprite|spacer|placeholder|blank|badge|button|arrow|watermark)\b/i,
  /(?:shutterstock|gettyimages|istockphoto|alamy|depositphotos|123rf|dreamstime)/i,
  /\.svg(?:\?|$)/i,
];

interface DuckDuckGoImageEntry {
  readonly title?: string;
  readonly image?: string;
  readonly thumbnail?: string;
  readonly url?: string;
  readonly width?: number;
  readonly height?: number;
}

interface DuckDuckGoVideoEntry {
  readonly title?: string;
  readonly content?: string;
  readonly duration?: string;
  readonly images?: { readonly medium?: string; readonly large?: string; readonly small?: string };
}

function isAllowedHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isRejectedAsset(title: string, url: string): boolean {
  return REJECTED_MEDIA_PATTERNS.some((pattern) => pattern.test(title) || pattern.test(url));
}

function extractHost(url: string, fallback: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || fallback;
  } catch {
    return fallback;
  }
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  headers: Record<string, string>,
  serviceName: string,
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await safeFetch(url, { method: 'GET', headers, signal: controller.signal }, { serviceName });
  } catch (error: unknown) {
    logger.debug(`[WebMediaSearch] ${serviceName} request failed`, error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDuckDuckGoToken(query: string, timeoutMs: number): Promise<string | null> {
  const response = await fetchWithTimeout(
    `${DUCKDUCKGO_BASE}/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
    timeoutMs,
    { 'User-Agent': BROWSER_USER_AGENT },
    'duckduckgo token',
  );
  if (!response?.ok) return null;
  const html = await response.text().catch((error: unknown) => {
    logger.debug('[WebMediaSearch] failed to read duckduckgo html', error);
    return '';
  });
  const match = html.match(/vqd=["']?([^"'&]+)["']?/i) || html.match(/vqd=([0-9-]+)/i);
  return match?.[1] ?? null;
}

/**
 * Pluggable open-web image and video adapter backed by DuckDuckGo endpoints.
 */
export class DuckDuckGoMediaSearchAdapter implements IImageSearchAdapter, IVideoSearchAdapter {
  public readonly adapterId = 'open_web_duckduckgo_media';

  public async searchImages(request: ImageSearchRequest): Promise<readonly ImageSearchResultItem[]> {
    const query = String(request.query ?? '').trim();
    if (!query) return [];

    const limit = Math.max(1, Math.min(request.limit ?? DEFAULT_LIMIT, 12));
    const minWidth = Math.max(120, request.minWidth ?? DEFAULT_MIN_WIDTH);
    const timeoutMs = Math.max(1000, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    const vqd = await fetchDuckDuckGoToken(query, timeoutMs);
    if (!vqd) return [];

    const params = new URLSearchParams({ l: 'us-en', o: 'json', q: query, vqd, f: ',,,', p: '1' });
    const response = await fetchWithTimeout(
      `${DUCKDUCKGO_BASE}/i.js?${params.toString()}`,
      timeoutMs,
      { Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT, Referer: `${DUCKDUCKGO_BASE}/` },
      'duckduckgo image search',
    );
    if (!response?.ok) return [];

    const payload = (await response.json().catch((error: unknown) => {
      logger.debug('[WebMediaSearch] invalid duckduckgo image json', error);
      return null;
    })) as { results?: readonly DuckDuckGoImageEntry[] } | null;

    return this.normalizeImages(payload?.results ?? [], query, limit, minWidth);
  }

  public async searchVideos(request: VideoSearchRequest): Promise<readonly VideoSearchResultItem[]> {
    const query = String(request.query ?? '').trim();
    if (!query) return [];

    const limit = Math.max(1, Math.min(request.limit ?? 4, 8));
    const timeoutMs = Math.max(1000, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    const vqd = await fetchDuckDuckGoToken(query, timeoutMs);
    if (!vqd) return [];

    const params = new URLSearchParams({ l: 'us-en', o: 'json', q: query, vqd, f: ',,,' });
    const response = await fetchWithTimeout(
      `${DUCKDUCKGO_BASE}/v.js?${params.toString()}`,
      timeoutMs,
      { Accept: 'application/json', 'User-Agent': BROWSER_USER_AGENT, Referer: `${DUCKDUCKGO_BASE}/` },
      'duckduckgo video search',
    );
    if (!response?.ok) return [];

    const payload = (await response.json().catch((error: unknown) => {
      logger.debug('[WebMediaSearch] invalid duckduckgo video json', error);
      return null;
    })) as { results?: readonly DuckDuckGoVideoEntry[] } | null;

    return this.normalizeVideos(payload?.results ?? [], query, limit);
  }

  private normalizeImages(
    entries: readonly DuckDuckGoImageEntry[],
    query: string,
    limit: number,
    minWidth: number,
  ): ImageSearchResultItem[] {
    const seen = new Set<string>();
    const results: ImageSearchResultItem[] = [];
    for (const entry of entries) {
      const imageUrl = String(entry.image || entry.thumbnail || '').trim();
      const sourceUrl = String(entry.url || imageUrl).trim();
      if (!imageUrl || !sourceUrl || !isAllowedHttpUrl(imageUrl) || !isAllowedHttpUrl(sourceUrl) || seen.has(imageUrl)) {
        continue;
      }
      const width = entry.width ?? 0;
      const height = entry.height ?? 0;
      if ((width > 0 && width < minWidth) || (height > 0 && height < 140)) continue;

      const title = String(entry.title ?? '').trim() || query;
      if (isRejectedAsset(title, imageUrl)) continue;

      const sourceHost = extractHost(sourceUrl, 'duckduckgo.com');
      seen.add(imageUrl);
      results.push({
        imageUrl,
        sourceUrl,
        sourceHost,
        title,
        faviconUrl: `https://${sourceHost}/favicon.ico`,
        width: width || undefined,
        height: height || undefined,
        providerId: this.adapterId,
      });
      if (results.length >= limit) break;
    }
    return results;
  }

  private normalizeVideos(
    entries: readonly DuckDuckGoVideoEntry[],
    query: string,
    limit: number,
  ): VideoSearchResultItem[] {
    const seen = new Set<string>();
    const videos: VideoSearchResultItem[] = [];
    for (const entry of entries) {
      const videoUrl = String(entry.content ?? '').trim();
      const title = String(entry.title ?? '').trim() || query;
      if (!videoUrl || !isAllowedHttpUrl(videoUrl) || seen.has(videoUrl)) continue;
      seen.add(videoUrl);

      const thumb = entry.images?.large || entry.images?.medium || entry.images?.small || null;
      videos.push({
        videoUrl,
        title,
        sourceHost: extractHost(videoUrl, 'web'),
        thumbnailUrl: thumb && isAllowedHttpUrl(thumb) ? thumb : null,
        duration: entry.duration ? String(entry.duration) : null,
        providerId: this.adapterId,
      });
      if (videos.length >= limit) break;
    }
    return videos;
  }
}

/**
 * Pluggable open-web image adapter backed by Bing Image Search.
 */
export class BingImageSearchAdapter implements IImageSearchAdapter {
  public readonly adapterId = 'open_web_bing_images';

  public async searchImages(request: ImageSearchRequest): Promise<readonly ImageSearchResultItem[]> {
    const query = String(request.query ?? '').trim();
    if (!query) return [];

    const limit = Math.max(1, Math.min(request.limit ?? DEFAULT_LIMIT, 12));
    const timeoutMs = Math.max(1000, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    const response = await fetchWithTimeout(
      `${BING_IMAGES_BASE}?q=${encodeURIComponent(query)}&form=HDRSC3`,
      timeoutMs,
      { 'User-Agent': BROWSER_USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' },
      'bing image search',
    );
    if (!response?.ok) return [];

    const html = await response.text().catch((error: unknown) => {
      logger.debug('[WebMediaSearch] failed to read bing image html', error);
      return '';
    });
    const seen = new Set<string>();
    const results: ImageSearchResultItem[] = [];
    for (const match of html.matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g)) {
      const imageUrl = String(match[1] ?? '').trim();
      if (!imageUrl || !isAllowedHttpUrl(imageUrl) || seen.has(imageUrl)) continue;
      if (isRejectedAsset(query, imageUrl)) continue;

      const sourceHost = extractHost(imageUrl, 'bing.com');
      seen.add(imageUrl);
      results.push({
        imageUrl,
        sourceUrl: imageUrl,
        sourceHost,
        title: query,
        faviconUrl: `https://${sourceHost}/favicon.ico`,
        providerId: this.adapterId,
      });
      if (results.length >= limit) break;
    }
    return results;
  }
}

/**
 * Registers the zero-key open-web media adapters into a MediaSearchRegistry.
 */
export function registerDefaultOpenWebMediaAdapters(registry: MediaSearchRegistry): void {
  const duckDuckGoMedia = new DuckDuckGoMediaSearchAdapter();
  registry.registerImageAdapter(duckDuckGoMedia);
  registry.registerImageAdapter(new BingImageSearchAdapter());
  registry.registerImageAdapter(new OpenWebImageSearchAdapter());
  registry.registerVideoAdapter(duckDuckGoMedia);
}
