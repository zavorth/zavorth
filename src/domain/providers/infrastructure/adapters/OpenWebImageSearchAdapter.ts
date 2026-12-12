import { safeFetch } from '../../../security/SafeFetchService.js';
import type {
  IImageSearchAdapter,
  ImageSearchRequest,
  ImageSearchResultItem,
} from '../../../../contracts/search/ImageSearchAdapterContract.js';

const WIKIMEDIA_COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const WIKIMEDIA_FAVICON = 'https://commons.wikimedia.org/favicon.ico';
const OPENVERSE_IMAGES_API = 'https://api.openverse.org/v1/images/';
const OPENVERSE_FAVICON = 'https://openverse.org/favicon.ico';
const DEFAULT_MIN_WIDTH = 220;
const DEFAULT_LIMIT = 8;
const DEFAULT_TIMEOUT_MS = 4500;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const REJECTED_TITLE_OR_URL_PATTERNS = [
  /\b(?:icon|favicon|sprite|spacer|placeholder|blank|badge|button|arrow|watermark)\b/i,
  /(?:shutterstock|gettyimages|istockphoto|alamy|depositphotos|123rf|dreamstime)/i,
  /\.svg(?:\?|$)/i,
];

interface WikimediaImageInfo {
  readonly url?: string;
  readonly thumburl?: string;
  readonly descriptionurl?: string;
  readonly width?: number;
  readonly height?: number;
  readonly thumbwidth?: number;
  readonly thumbheight?: number;
  readonly mime?: string;
}

interface WikimediaPageEntry {
  readonly title?: string;
  readonly index?: number;
  readonly imageinfo?: readonly WikimediaImageInfo[];
}

interface WikimediaQueryPayload {
  readonly query?: {
    readonly pages?: Record<string, WikimediaPageEntry>;
  };
}

interface OpenverseImageEntry {
  readonly title?: string;
  readonly url?: string;
  readonly thumbnail?: string;
  readonly foreign_landing_url?: string;
  readonly width?: number;
  readonly height?: number;
  readonly filetype?: string;
}

interface OpenverseQueryPayload {
  readonly results?: readonly OpenverseImageEntry[];
}

export type ImageSearchFetchFn = (
  url: string,
  init?: RequestInit,
) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

export interface OpenWebImageSearchAdapterOptions {
  readonly fetchFn?: ImageSearchFetchFn;
}

function cleanCommonsFileTitle(rawTitle: string | undefined): string {
  if (!rawTitle) return '';
  return rawTitle
    .replace(/^File:/i, '')
    .replace(/\.(?:jpe?g|png|webp|gif|svg)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAllowedImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isRejectedAsset(title: string, url: string): boolean {
  return REJECTED_TITLE_OR_URL_PATTERNS.some((pattern) => pattern.test(title) || pattern.test(url));
}

/**
 * Zero-key default image search adapter backed by Wikimedia Commons public API.
 * Strictly filters MIME type, minimum dimensions, and icon/watermark artifacts,
 * and degrades gracefully to an empty list on network errors.
 */
export class OpenWebImageSearchAdapter implements IImageSearchAdapter {
  public readonly adapterId = 'open_web_wikimedia';
  private readonly fetchFn?: ImageSearchFetchFn;

  constructor(options: OpenWebImageSearchAdapterOptions = {}) {
    this.fetchFn = options.fetchFn;
  }

  public async searchImages(request: ImageSearchRequest): Promise<readonly ImageSearchResultItem[]> {
    const query = String(request.query ?? '').trim();
    if (!query) return [];

    const limit = Math.max(1, Math.min(request.limit ?? DEFAULT_LIMIT, 12));
    const minWidth = Math.max(120, request.minWidth ?? DEFAULT_MIN_WIDTH);
    const timeoutMs = Math.max(1000, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    const seenUrls = new Set<string>();
    const results: ImageSearchResultItem[] = [];

    await this.appendWikimediaCommonsResults(query, limit, minWidth, timeoutMs, seenUrls, results);

    if (results.length < limit && !this.fetchFn) {
      await this.appendOpenverseResults(query, limit, minWidth, timeoutMs, seenUrls, results);
    }

    return results;
  }

  private async appendWikimediaCommonsResults(
    query: string,
    limit: number,
    minWidth: number,
    timeoutMs: number,
    seenUrls: Set<string>,
    results: ImageSearchResultItem[],
  ): Promise<void> {
    const params = new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: query,
      gsrlimit: String(Math.min(limit * 3, 24)),
      prop: 'imageinfo',
      iiprop: 'url|size|mime',
      iiurlwidth: '960',
      format: 'json',
      origin: '*',
    });

    const endpoint = `${WIKIMEDIA_COMMONS_API}?${params.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = this.fetchFn
        ? await this.fetchFn(endpoint, {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              'User-Agent': 'ZavorthDesktop/1.0 (OpenWebImageSearch)',
            },
            signal: controller.signal,
          })
        : await safeFetch(
            endpoint,
            {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                'User-Agent': 'ZavorthDesktop/1.0 (OpenWebImageSearch)',
              },
              signal: controller.signal,
            },
            { serviceName: 'open web image search' },
          );

      if (!response.ok) return;
      const payload = (await response.json().catch(() => null)) as WikimediaQueryPayload | null;
      const pages = payload?.query?.pages;
      if (!pages || typeof pages !== 'object') return;

      const orderedPages = Object.values(pages).sort(
        (a, b) => (a.index ?? Number.MAX_SAFE_INTEGER) - (b.index ?? Number.MAX_SAFE_INTEGER),
      );

      for (const page of orderedPages) {
        const info = page.imageinfo?.[0];
        if (!info) continue;

        const mimeType = String(info.mime ?? '').toLowerCase();
        if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) continue;

        const width = info.thumbwidth ?? info.width ?? 0;
        const height = info.thumbheight ?? info.height ?? 0;
        if (width < minWidth || (height > 0 && height < 140)) continue;

        const imageUrl = (info.thumburl || info.url || '').trim();
        const sourceUrl = (info.descriptionurl || info.url || '').trim();
        if (!imageUrl || !sourceUrl || !isAllowedImageUrl(imageUrl) || !isAllowedImageUrl(sourceUrl)) {
          continue;
        }
        if (seenUrls.has(imageUrl)) continue;

        const cleanTitle = cleanCommonsFileTitle(page.title);
        if (isRejectedAsset(cleanTitle, imageUrl)) continue;

        seenUrls.add(imageUrl);
        results.push({
          imageUrl,
          sourceUrl,
          sourceHost: 'commons.wikimedia.org',
          title: cleanTitle || query,
          faviconUrl: WIKIMEDIA_FAVICON,
          width,
          height: height || undefined,
          mimeType,
          providerId: this.adapterId,
        });

        if (results.length >= limit) break;
      }
    } catch {
      return;
    } finally {
      clearTimeout(timer);
    }
  }

  private async appendOpenverseResults(
    query: string,
    limit: number,
    minWidth: number,
    timeoutMs: number,
    seenUrls: Set<string>,
    results: ImageSearchResultItem[],
  ): Promise<void> {
    const remaining = limit - results.length;
    if (remaining <= 0) return;

    const params = new URLSearchParams({
      q: query,
      page_size: String(Math.min(remaining * 2, 16)),
    });
    const endpoint = `${OPENVERSE_IMAGES_API}?${params.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await safeFetch(
        endpoint,
        {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'ZavorthDesktop/1.0 (OpenWebImageSearch)',
          },
          signal: controller.signal,
        },
        { serviceName: 'openverse image search' },
      );

      if (!response.ok) return;
      const payload = (await response.json().catch(() => null)) as OpenverseQueryPayload | null;
      const items = payload?.results;
      if (!Array.isArray(items)) return;

      const seenTitles = new Set(results.map((r) => (r.title ?? '').toLowerCase()));

      for (const entry of items) {
        const imageUrl = (entry.thumbnail || entry.url || '').trim();
        const sourceUrl = (entry.foreign_landing_url || entry.url || '').trim();
        if (!imageUrl || !sourceUrl || !isAllowedImageUrl(imageUrl) || !isAllowedImageUrl(sourceUrl)) {
          continue;
        }
        if (seenUrls.has(imageUrl)) continue;

        const width = entry.width ?? 0;
        const height = entry.height ?? 0;
        if (width > 0 && width < minWidth) continue;
        if (height > 0 && height < 140) continue;

        const title = String(entry.title ?? '').trim() || query;
        if (seenTitles.has(title.toLowerCase())) continue;
        if (isRejectedAsset(title, imageUrl)) continue;

        let sourceHost = 'openverse.org';
        try {
          sourceHost = new URL(sourceUrl).hostname.replace(/^www\./, '') || 'openverse.org';
        } catch {
          sourceHost = 'openverse.org';
        }

        seenUrls.add(imageUrl);
        seenTitles.add(title.toLowerCase());
        results.push({
          imageUrl,
          sourceUrl,
          sourceHost,
          title,
          faviconUrl: OPENVERSE_FAVICON,
          width: width || undefined,
          height: height || undefined,
          providerId: 'open_web_openverse',
        });

        if (results.length >= limit) break;
      }
    } catch {
      return;
    } finally {
      clearTimeout(timer);
    }
  }
}
