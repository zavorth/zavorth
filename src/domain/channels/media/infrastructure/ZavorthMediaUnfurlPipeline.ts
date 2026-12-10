import dns from 'node:dns/promises';
import net from 'node:net';
import DatabaseLib, { Database as SQLiteDatabase } from 'better-sqlite3';
import { logger } from '../../../../ai-gateway/shared/utils/logger.js';
import { safeFetch } from '../../../security/SafeFetchService.js';

export interface MediaUnfurlResult {
  url: string;
  contentType: 'article' | 'image' | 'video' | 'audio' | 'pdf' | 'rich' | 'generic';
  title?: string;
  description?: string;
  siteName?: string;
  author?: string;
  publishedTime?: string;
  imageUrl?: string;
  faviconUrl?: string;
  canonicalUrl?: string;
  textContent?: string;
  outline?: Array<{ title: string; items?: Array<{ title: string }> }>;
  markdownContent?: string;
  uiCardData?: {
    title: string;
    description: string;
    thumbnail?: string;
    badge: string;
  };
  fetchedAt: number;
  cached: boolean;
}

export interface IMediaUnfurlPipeline {
  unfurl(
    url: string,
    options?: { forceRefresh?: boolean; timeoutMs?: number; allowLocalFetch?: boolean }
  ): Promise<MediaUnfurlResult>;
  clearCache(): void;
  close(): void;
}

export interface MediaUnfurlPipelineOptions {
  cacheDbPath?: string;
  maxCacheEntries?: number;
  cacheTtlMs?: number;
  defaultTimeoutMs?: number;
  maxDownloadBytes?: number;
  allowLocalFetch?: boolean;
  userAgent?: string;
}

interface CacheRecord {
  result: MediaUnfurlResult;
  expiresAt: number;
}

type JSDOMConstructor = new (html: string, options?: Record<string, unknown>) => {
  window: {
    document: unknown;
  };
};

type ReadabilityConstructor = new (doc: unknown) => {
  parse(): null | {
    title?: string | null;
    textContent?: string | null;
    content?: string | null;
    excerpt?: string | null;
    byline?: string | null;
    siteName?: string | null;
  };
};

let cachedJSDOM: JSDOMConstructor | null = null;
let cachedReadability: ReadabilityConstructor | null = null;
let jsdomLoadAttempted = false;

function loadHtmlParsers(): { JSDOM: JSDOMConstructor; Readability: ReadabilityConstructor } | null {
  if (jsdomLoadAttempted) {
    if (cachedJSDOM && cachedReadability) {
      return { JSDOM: cachedJSDOM, Readability: cachedReadability };
    }
    return null;
  }
  jsdomLoadAttempted = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const jsdomMod = require('jsdom') as { JSDOM?: JSDOMConstructor };
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const readabilityMod = require('@mozilla/readability') as { Readability?: ReadabilityConstructor };
    if (jsdomMod?.JSDOM && readabilityMod?.Readability) {
      cachedJSDOM = jsdomMod.JSDOM;
      cachedReadability = readabilityMod.Readability;
      return { JSDOM: cachedJSDOM, Readability: cachedReadability };
    }
  } catch (error) { logger.debug('Fall back to high-fidelity regex DOM parser', error); }
  return null;
}

/**
 * SSRF Security Validator for host and IP address range enforcement.
 */
export class SsrfSecurityValidator {
  public static isIpBlocked(ipStr: string): boolean {
    const cleanIp = ipStr.trim().replace(/^\[|\]$/g, '');
    const ipVersion = net.isIP(cleanIp);
    if (ipVersion === 4) {
      return SsrfSecurityValidator.isIpv4Blocked(cleanIp);
    }
    if (ipVersion === 6) {
      return SsrfSecurityValidator.isIpv6Blocked(cleanIp);
    }
    return false;
  }

  public static isIpv4Blocked(ip: string): boolean {
    const parts = ip.split('.').map((p) => parseInt(p, 10));
    if (parts.length !== 4 || parts.some(isNaN)) {
      return true;
    }
    const [a, b, c, d] = parts;

    // 0.0.0.0/8 (Current network)
    if (a === 0) return true;
    // 10.0.0.0/8 (Private network)
    if (a === 10) return true;
    // 127.0.0.0/8 (Loopback)
    if (a === 127) return true;
    // 169.254.0.0/16 (Link-local / Cloud metadata including 169.254.169.254)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12 (Private network: 172.16.0.0 - 172.31.255.255)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.168.0.0/16 (Private network)
    if (a === 192 && b === 168) return true;
    // 100.64.0.0/10 (Carrier-grade NAT)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 198.18.0.0/15 (Benchmarking)
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
    if (a >= 224) return true;
    // 255.255.255.255/32 (Broadcast)
    if (a === 255 && b === 255 && c === 255 && d === 255) return true;

    return false;
  }

  public static isIpv6Blocked(ip: string): boolean {
    const normalized = ip.toLowerCase();

    // Loopback
    if (normalized === '::1' || normalized === '0:0:0:0:0:0:0:1') return true;
    // Unspecified
    if (normalized === '::' || normalized === '0:0:0:0:0:0:0:0') return true;

    // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1 or ::ffff:10.0.0.1)
    if (normalized.startsWith('::ffff:')) {
      const v4Part = normalized.slice(7);
      if (net.isIPv4(v4Part)) {
        return SsrfSecurityValidator.isIpv4Blocked(v4Part);
      }
    }

    // Unique Local Addresses (fc00::/7 -> fc00 to fdff)
    if (/^f[cd][0-9a-f]{2}:/i.test(normalized) || normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true;
    }

    // Link-Local Unicast (fe80::/10 -> fe80 to febf)
    if (
      /^fe[89ab][0-9a-f]:/i.test(normalized) ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }

    // Multicast (ff00::/8)
    if (normalized.startsWith('ff')) {
      return true;
    }

    return false;
  }

  public static isHostnameBlocked(hostname: string): boolean {
    const lower = hostname.toLowerCase();

    if (
      lower === 'localhost' ||
      lower.endsWith('.localhost') ||
      lower.endsWith('.local') ||
      lower.endsWith('.internal') ||
      lower.endsWith('.lan') ||
      lower.endsWith('.home') ||
      lower.endsWith('.arpa') ||
      lower.endsWith('.corp') ||
      lower === 'metadata.google.internal' ||
      lower === 'instance-data'
    ) {
      return true;
    }

    // Check integer/decimal IP representations (e.g. 2130706433 -> 127.0.0.1)
    if (/^\d+$/.test(lower)) {
      const num = parseInt(lower, 10);
      if (num >= 0 && num <= 4294967295) {
        const ip = [
          (num >>> 24) & 255,
          (num >>> 16) & 255,
          (num >>> 8) & 255,
          num & 255,
        ].join('.');
        return SsrfSecurityValidator.isIpv4Blocked(ip);
      }
    }

    // Check hexadecimal IP representations (e.g. 0x7f000001 -> 127.0.0.1)
    if (/^0x[0-9a-f]+$/i.test(lower)) {
      const num = parseInt(lower, 16);
      if (num >= 0 && num <= 4294967295) {
        const ip = [
          (num >>> 24) & 255,
          (num >>> 16) & 255,
          (num >>> 8) & 255,
          num & 255,
        ].join('.');
        return SsrfSecurityValidator.isIpv4Blocked(ip);
      }
    }

    return false;
  }

  public static async validateUrl(urlString: string, allowLocalFetch = false): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(urlString);
    } catch {
      throw new Error(`Invalid URL format: "${urlString}"`);
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`Blocked URL scheme: "${parsed.protocol}". Only HTTP and HTTPS are permitted.`);
    }

    if (allowLocalFetch) {
      return parsed;
    }

    const host = parsed.hostname;
    if (SsrfSecurityValidator.isHostnameBlocked(host)) {
      throw new Error(`Blocked hostname: "${host}" is forbidden by SSRF security policy.`);
    }

    if (SsrfSecurityValidator.isIpBlocked(host)) {
      throw new Error(`Blocked IP address: "${host}" is in a private or restricted network range.`);
    }

    try {
      const addresses = await dns.lookup(host, { all: true });
      for (const addr of addresses) {
        if (SsrfSecurityValidator.isIpBlocked(addr.address)) {
          throw new Error(
            `Blocked resolved IP address: "${addr.address}" for host "${host}" is in a private or restricted range.`
          );
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message.startsWith('Blocked')) {
        throw err;
      }
      throw new Error(
        `DNS lookup failed for host "${host}": ${err instanceof Error ? err.message : String(err)}`
      );
    }

    return parsed;
  }
}

/**
 * Universal Media & Link Unfurl Pipeline.
 */
export class ZavorthMediaUnfurlPipeline implements IMediaUnfurlPipeline {
  private memoryCache = new Map<string, CacheRecord>();
  private sqliteDb: SQLiteDatabase | null = null;
  private readonly maxCacheEntries: number;
  private readonly cacheTtlMs: number;
  private readonly defaultTimeoutMs: number;
  private readonly maxDownloadBytes: number;
  private readonly allowLocalFetch: boolean;
  private readonly userAgent: string;

  constructor(options?: MediaUnfurlPipelineOptions) {
    this.maxCacheEntries = options?.maxCacheEntries ?? 500;
    this.cacheTtlMs = options?.cacheTtlMs ?? 3600000; // 1 hour
    this.defaultTimeoutMs = options?.defaultTimeoutMs ?? 10000;
    this.maxDownloadBytes = options?.maxDownloadBytes ?? 10 * 1024 * 1024; // 10 MB
    this.allowLocalFetch = options?.allowLocalFetch ?? false;
    this.userAgent = options?.userAgent ?? 'ZavorthMediaUnfurl/2.0 (+https://github.com/zavorth/zavorth)';

    if (options?.cacheDbPath) {
      this.initSqliteCache(options.cacheDbPath);
    }
  }

  public async unfurl(
    url: string,
    options?: { forceRefresh?: boolean; timeoutMs?: number; allowLocalFetch?: boolean }
  ): Promise<MediaUnfurlResult> {
    const effectiveAllowLocal = options?.allowLocalFetch ?? this.allowLocalFetch;
    const effectiveTimeout = options?.timeoutMs ?? this.defaultTimeoutMs;

    const validatedUrl = await SsrfSecurityValidator.validateUrl(url, effectiveAllowLocal);
    const normalizedUrl = validatedUrl.href;

    if (!options?.forceRefresh) {
      const cached = this.getCache(normalizedUrl);
      if (cached) {
        return {
          ...cached,
          cached: true,
        };
      }
    }

    const fetchedResult = await this.fetchAndProcess(validatedUrl, effectiveTimeout, effectiveAllowLocal);
    this.setCache(normalizedUrl, fetchedResult);

    return fetchedResult;
  }

  public clearCache(): void {
    this.memoryCache.clear();
    if (this.sqliteDb) {
      try {
        this.sqliteDb.prepare('DELETE FROM unfurl_cache').run();
      } catch (error: unknown) {
        logger.warn(`[ZavorthMediaUnfurlPipeline] Failed to clear SQLite cache: ${error}`);
      }
    }
  }

  public close(): void {
    this.sqliteDb?.close();
    this.sqliteDb = null;
  }

  public extractUrls(text: string): string[] {
    if (!text || typeof text !== 'string') return [];
    const urlPattern = /(?:https?:\/\/|www\.)[^\s<>"'{}|\\^`[\]]+/gi;
    const matches = text.match(urlPattern) || [];
    const normalizedList: string[] = [];

    for (const match of matches) {
      let cleaned = match.replace(/[.,;:!?)]+$/, '');
      if (cleaned.startsWith('www.')) {
        cleaned = `https://${cleaned}`;
      }
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          if (!normalizedList.includes(parsed.href)) {
            normalizedList.push(parsed.href);
          }
        }
      } catch (error) { logger.debug('Skip malformed candidate', error); }
    }

    return normalizedList;
  }

  public async unfurlBatch(
    urls: string[],
    options?: { forceRefresh?: boolean; timeoutMs?: number; allowLocalFetch?: boolean; concurrency?: number }
  ): Promise<Map<string, MediaUnfurlResult>> {
    const results = new Map<string, MediaUnfurlResult>();
    const concurrency = Math.max(1, options?.concurrency ?? 5);

    for (let i = 0; i < urls.length; i += concurrency) {
      const batch = urls.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (u) => {
          try {
            const res = await this.unfurl(u, options);
            results.set(u, res);
          } catch (err: unknown) {
            logger.warn(`[ZavorthMediaUnfurlPipeline] Failed to unfurl batch item "${u}": ${err}`);
          }
        })
      );
    }

    return results;
  }

  public async processMessage(
    text: string,
    options?: { forceRefresh?: boolean; timeoutMs?: number; allowLocalFetch?: boolean; maxUrls?: number }
  ): Promise<{
    originalText: string;
    urls: string[];
    results: MediaUnfurlResult[];
    augmentedMarkdown: string;
  }> {
    const extracted = this.extractUrls(text);
    const limit = options?.maxUrls ?? 5;
    const targetUrls = extracted.slice(0, limit);
    const results: MediaUnfurlResult[] = [];

    for (const u of targetUrls) {
      try {
        const unfurled = await this.unfurl(u, options);
        results.push(unfurled);
      } catch (err: unknown) {
        logger.warn(`[ZavorthMediaUnfurlPipeline] Unfurl error for "${u}": ${err}`);
      }
    }

    let augmentedMarkdown = text;
    if (results.length > 0) {
      const cards = results
        .map((r) => r.markdownContent)
        .filter((md): md is string => Boolean(md))
        .join('\n\n---\n\n');
      if (cards) {
        augmentedMarkdown = `${text.trim()}\n\n---\n**Attached Link Previews:**\n\n${cards}`;
      }
    }

    return {
      originalText: text,
      urls: extracted,
      results,
      augmentedMarkdown,
    };
  }

  private initSqliteCache(dbPath: string): void {
    try {
      this.sqliteDb = new DatabaseLib(dbPath);
      this.sqliteDb.exec(`
        CREATE TABLE IF NOT EXISTS unfurl_cache (
          url TEXT PRIMARY KEY,
          result_json TEXT NOT NULL,
          content_type TEXT NOT NULL,
          fetched_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_unfurl_expires ON unfurl_cache (expires_at);
      `);
    } catch (error: unknown) {
      logger.warn(`[ZavorthMediaUnfurlPipeline] Failed to initialize SQLite cache database: ${error}`);
      this.sqliteDb = null;
    }
  }

  private getCache(url: string): MediaUnfurlResult | null {
    const now = Date.now();
    const mem = this.memoryCache.get(url);
    if (mem) {
      if (now < mem.expiresAt) {
        return mem.result;
      }
      this.memoryCache.delete(url);
    }

    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare('SELECT result_json, expires_at FROM unfurl_cache WHERE url = ?');
        const row = stmt.get(url) as { result_json: string; expires_at: number } | undefined;
        if (row) {
          if (now < row.expires_at) {
            const parsed = JSON.parse(row.result_json) as MediaUnfurlResult;
            this.memoryCache.set(url, { result: parsed, expiresAt: row.expires_at });
            return parsed;
          }
          this.sqliteDb.prepare('DELETE FROM unfurl_cache WHERE url = ?').run(url);
        }
      } catch (error: unknown) {
        logger.warn(`[ZavorthMediaUnfurlPipeline] SQLite cache read error: ${error}`);
      }
    }

    return null;
  }

  private setCache(url: string, result: MediaUnfurlResult): void {
    const now = Date.now();
    const expiresAt = now + this.cacheTtlMs;

    if (this.memoryCache.size >= this.maxCacheEntries) {
      const firstKey = this.memoryCache.keys().next().value;
      if (firstKey) {
        this.memoryCache.delete(firstKey);
      }
    }

    this.memoryCache.set(url, { result, expiresAt });

    if (this.sqliteDb) {
      try {
        const stmt = this.sqliteDb.prepare(`
          INSERT INTO unfurl_cache (url, result_json, content_type, fetched_at, expires_at)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(url) DO UPDATE SET
            result_json = excluded.result_json,
            content_type = excluded.content_type,
            fetched_at = excluded.fetched_at,
            expires_at = excluded.expires_at
        `);
        stmt.run(url, JSON.stringify(result), result.contentType, result.fetchedAt, expiresAt);
      } catch (error: unknown) {
        logger.warn(`[ZavorthMediaUnfurlPipeline] SQLite cache write error: ${error}`);
      }
    }
  }

  private async fetchAndProcess(targetUrl: URL, timeoutMs: number, allowLocalFetch = false): Promise<MediaUnfurlResult> {
    const normalizedTimeout = Number.isFinite(timeoutMs) ? Math.min(Math.max(timeoutMs, 1000), 30000) : this.defaultTimeoutMs;
    const deadline = Date.now() + normalizedTimeout;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), normalizedTimeout);

    try {
      const response = await safeFetch(
        targetUrl.href,
        {
          signal: controller.signal,
          headers: {
            'User-Agent': this.userAgent,
            Accept: 'text/html,application/xhtml+xml,application/pdf,image/*,audio/*,video/*;q=0.9,*/*;q=0.8',
          },
        },
        {
          serviceName: 'Media unfurl fetch',
          allowLoopback: allowLocalFetch,
        },
      );

      if (!response.ok) {
        throw new Error(`HTTP fetch failed with status ${response.status} ${response.statusText}`);
      }

      const contentTypeHeader = (response.headers.get('content-type') || '').toLowerCase();
      const rawContentType = this.classifyMime(contentTypeHeader, targetUrl.pathname);

      if (rawContentType === 'image' || rawContentType === 'video' || rawContentType === 'audio') {
        return this.processDirectMedia(targetUrl.href, rawContentType, contentTypeHeader);
      }

      if (rawContentType === 'pdf') {
        const buffer = await this.readResponseBytes(response, deadline);
        return await this.processPdf(targetUrl.href, buffer);
      }

      const htmlText = new TextDecoder().decode(await this.readResponseBytes(response, deadline));
      return this.processHtml(targetUrl.href, htmlText, allowLocalFetch);
    } finally {
      clearTimeout(timer);
    }
  }

  private async readResponseBytes(response: Response, deadline: number): Promise<Buffer> {
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength > this.maxDownloadBytes) {
      throw new Error(`Media download exceeds the ${this.maxDownloadBytes}-byte limit.`);
    }
    if (!response.body) {
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.byteLength > this.maxDownloadBytes) throw new Error(`Media download exceeds the ${this.maxDownloadBytes}-byte limit.`);
      return bytes;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        if (Date.now() > deadline) throw new Error('Media download timed out.');
        const next = await reader.read();
        if (next.done) break;
        if (next.value) {
          total += next.value.byteLength;
          if (total > this.maxDownloadBytes) {
            await reader.cancel();
            throw new Error(`Media download exceeds the ${this.maxDownloadBytes}-byte limit.`);
          }
          chunks.push(next.value);
        }
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
  }

  private classifyMime(
    mimeType: string,
    pathname: string
  ): 'article' | 'image' | 'video' | 'audio' | 'pdf' | 'rich' | 'generic' {
    if (mimeType.includes('pdf') || pathname.toLowerCase().endsWith('.pdf')) {
      return 'pdf';
    }
    if (
      mimeType.startsWith('image/') ||
      /\.(jpe?g|png|gif|webp|svg|bmp|ico)$/i.test(pathname)
    ) {
      return 'image';
    }
    if (
      mimeType.startsWith('video/') ||
      /\.(mp4|webm|mkv|mov|avi|flv)$/i.test(pathname)
    ) {
      return 'video';
    }
    if (
      mimeType.startsWith('audio/') ||
      /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(pathname)
    ) {
      return 'audio';
    }
    if (
      mimeType.includes('html') ||
      mimeType.includes('xhtml') ||
      /\.(html?)$/i.test(pathname)
    ) {
      return 'article';
    }

    return 'generic';
  }

  private processDirectMedia(
    url: string,
    kind: 'image' | 'video' | 'audio',
    mime: string
  ): MediaUnfurlResult {
    let filename = '';
    try {
      const u = new URL(url);
      filename = u.pathname.split('/').filter(Boolean).pop() || '';
    } catch {
      filename = '';
    }

    const title = filename ? decodeURIComponent(filename) : `${kind.toUpperCase()} Resource`;
    const description = `Direct ${kind} stream (${mime || 'unknown mime'})`;
    const fetchedAt = Date.now();

    const baseResult: Omit<MediaUnfurlResult, 'markdownContent' | 'uiCardData'> = {
      url,
      contentType: kind,
      title,
      description,
      siteName: this.getHostname(url),
      imageUrl: kind === 'image' ? url : undefined,
      fetchedAt,
      cached: false,
    };

    return {
      ...baseResult,
      markdownContent: this.generateMarkdown(baseResult),
      uiCardData: this.generateUiCard(baseResult),
    };
  }

  private async processPdf(url: string, buffer: Buffer): Promise<MediaUnfurlResult> {
    const fetchedAt = Date.now();
    let docTitle: string | undefined;
    let docAuthor: string | undefined;
    let pageCount = 1;
    let extractedText = '';
    let outline: Array<{ title: string; items?: Array<{ title: string }> }> | undefined;

    try {
      // Try pdfjs-dist
      const pdfjsLib = await import('pdfjs-dist').catch(() => null);
      if (pdfjsLib && typeof pdfjsLib.getDocument === 'function') {
        const uint8Array = new Uint8Array(buffer);
        const loadingTask = pdfjsLib.getDocument({
          data: uint8Array,
          useSystemFonts: true,
          disableFontFace: true,
        });

        const pdfDoc = await loadingTask.promise;
        pageCount = pdfDoc.numPages;
        const rawOutline = await pdfDoc.getOutline?.();
        if (Array.isArray(rawOutline)) {
          outline = rawOutline
            .filter((item: { title?: unknown }) => typeof item.title === 'string' && item.title.trim())
            .map((item: { title: string; items?: Array<{ title?: unknown }> }) => ({
              title: item.title.trim(),
              items: Array.isArray(item.items)
                ? item.items.filter((child) => typeof child.title === 'string' && child.title.trim()).map((child) => ({ title: String(child.title).trim() }))
                : undefined,
            }));
        }

        let pagesTextAccumulator = '';
        for (let i = 1; i <= pageCount; i++) {
          const page = await pdfDoc.getPage(i);
          const textContent = await page.getTextContent();
          const pageText = textContent.items
            .map((item: Record<string, unknown>) => (typeof item.str === 'string' ? item.str : ''))
            .filter(Boolean)
            .join(' ');
          if (pageText.trim()) {
            pagesTextAccumulator += `--- Page ${i} ---\n${pageText.trim()}\n\n`;
          }
        }
        extractedText = pagesTextAccumulator.trim();

        try {
          const meta = await pdfDoc.getMetadata();
          const info = meta?.info as Record<string, unknown> | undefined;
          if (info) {
            if (typeof info.Title === 'string' && info.Title.trim()) {
              docTitle = info.Title.trim();
            }
            if (typeof info.Author === 'string' && info.Author.trim()) {
              docAuthor = info.Author.trim();
            }
          }
        } catch (error) { logger.debug('Metadata read failed', error); }
      }
    } catch (error) { logger.debug('Fall through to deterministic binary extractor', error); }

    if (!extractedText) {
      const raw = buffer.toString('latin1');
      const objectStrings = [...raw.matchAll(/\((?:\\.|[^\\)]){1,500}\)/g)]
        .map((m) =>
          m[0]
            .slice(1, -1)
            .replace(/\\n/g, '\n')
            .replace(/\\r/g, '\r')
            .replace(/\\t/g, '\t')
            .replace(/\\\(/g, '(')
            .replace(/\\\)/g, ')')
            .replace(/\\\\/g, '\\')
        )
        .map((s) => s.trim())
        .filter((s) => /[a-z0-9]/i.test(s));

      const pageMatches = raw.match(/\/Type\s*\/Page\b/g);
      if (pageMatches && pageMatches.length > 0) {
        pageCount = pageMatches.length;
      }

      if (objectStrings.length > 0) {
        extractedText = objectStrings.join(' ');
      }
    }

    if (!docTitle) {
      try {
        const pathname = new URL(url).pathname;
        const fname = pathname.split('/').filter(Boolean).pop();
        if (fname) docTitle = decodeURIComponent(fname);
      } catch {
        docTitle = 'PDF Document';
      }
    }

    const title = docTitle || 'PDF Document';
    const description = `PDF Document (${pageCount} page${pageCount > 1 ? 's' : ''})`;

    const baseResult: Omit<MediaUnfurlResult, 'markdownContent' | 'uiCardData'> = {
      url,
      contentType: 'pdf',
      title,
      description,
      siteName: this.getHostname(url),
      author: docAuthor,
      textContent: extractedText || undefined,
      outline,
      fetchedAt,
      cached: false,
    };

    return {
      ...baseResult,
      markdownContent: this.generateMarkdown(baseResult),
      uiCardData: this.generateUiCard(baseResult),
    };
  }

  private processHtml(url: string, html: string, allowLocalFetch = false): MediaUnfurlResult {
    const fetchedAt = Date.now();
    const parsers = loadHtmlParsers();

    let title: string | undefined;
    let description: string | undefined;
    let siteName: string | undefined;
    let author: string | undefined;
    let publishedTime: string | undefined;
    let imageUrl: string | undefined;
    let faviconUrl: string | undefined;
    let canonicalUrl: string | undefined;
    let ogType = '';
    let articleText: string | undefined;

    if (parsers) {
      try {
        const dom = new parsers.JSDOM(html, { url });
        const doc = dom.window.document as {
          querySelector(selector: string): {
            getAttribute(name: string): string | null;
            textContent?: string | null;
          } | null;
        };

        const queryMeta = (attributes: Array<{ name: string; value: string }>): string | undefined => {
          for (const attr of attributes) {
            const el = doc.querySelector(`meta[${attr.name}="${attr.value}"]`);
            if (el) {
              const content = el.getAttribute('content');
              if (content && content.trim()) return content.trim();
            }
          }
          return undefined;
        };

        title =
          queryMeta([
            { name: 'property', value: 'og:title' },
            { name: 'name', value: 'twitter:title' },
          ]) ||
          doc.querySelector('title')?.textContent?.trim() ||
          doc.querySelector('h1')?.textContent?.trim() ||
          undefined;

        description = queryMeta([
          { name: 'property', value: 'og:description' },
          { name: 'name', value: 'twitter:description' },
          { name: 'name', value: 'description' },
        ]);

        siteName = queryMeta([
          { name: 'property', value: 'og:site_name' },
          { name: 'name', value: 'application-name' },
        ]);

        author = queryMeta([
          { name: 'name', value: 'author' },
          { name: 'property', value: 'article:author' },
          { name: 'name', value: 'twitter:creator' },
        ]);

        publishedTime =
          queryMeta([
            { name: 'property', value: 'article:published_time' },
            { name: 'name', value: 'date' },
            { name: 'name', value: 'pubdate' },
          ]) || doc.querySelector('time')?.getAttribute('datetime')?.trim() || undefined;

        imageUrl = this.safeMetadataUrl(url, queryMeta([
          { name: 'property', value: 'og:image' },
          { name: 'property', value: 'og:image:url' },
          { name: 'name', value: 'twitter:image' },
          { name: 'name', value: 'twitter:image:src' },
        ]), allowLocalFetch);

        const faviconEl = doc.querySelector(
          'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
        );
        if (faviconEl) {
          const href = faviconEl.getAttribute('href');
          if (href) {
            try {
              faviconUrl = this.safeMetadataUrl(url, href, allowLocalFetch);
            } catch {
              faviconUrl = undefined;
            }
          }
        }

        canonicalUrl =
          this.safeMetadataUrl(url, doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ||
          queryMeta([{ name: 'property', value: 'og:url' }]), allowLocalFetch);

        ogType = queryMeta([{ name: 'property', value: 'og:type' }])?.toLowerCase() || '';

        try {
          const reader = new parsers.Readability(doc);
          const parsedArticle = reader.parse();
          if (parsedArticle) {
            articleText = parsedArticle.textContent?.trim() || undefined;
            if (!author && parsedArticle.byline) {
              author = parsedArticle.byline.trim();
            }
          }
        } catch (error) { logger.debug('Readability parse error', error); }
      } catch (error) { logger.debug('DOM parse failed, proceed to fallback', error); }
    }

    // High-fidelity fallback regex extractor
    if (!title) {
      title =
        this.extractMetaContent(html, 'property', 'og:title') ||
        this.extractMetaContent(html, 'name', 'twitter:title') ||
        this.extractTagText(html, 'title') ||
        this.extractTagText(html, 'h1') ||
        url;
    }

    if (!description) {
      description =
        this.extractMetaContent(html, 'property', 'og:description') ||
        this.extractMetaContent(html, 'name', 'twitter:description') ||
        this.extractMetaContent(html, 'name', 'description') ||
        undefined;
    }

    if (!siteName) {
      siteName =
        this.extractMetaContent(html, 'property', 'og:site_name') ||
        this.extractMetaContent(html, 'name', 'application-name') ||
        this.getHostname(url);
    }

    if (!author) {
      author =
        this.extractMetaContent(html, 'name', 'author') ||
        this.extractMetaContent(html, 'property', 'article:author') ||
        this.extractMetaContent(html, 'name', 'twitter:creator') ||
        undefined;
    }

    if (!publishedTime) {
      publishedTime =
        this.extractMetaContent(html, 'property', 'article:published_time') ||
        this.extractMetaContent(html, 'name', 'date') ||
        this.extractMetaContent(html, 'name', 'pubdate') ||
        this.extractTagAttr(html, 'time', 'datetime') ||
        undefined;
    }

    if (!imageUrl) {
      imageUrl =
        this.extractMetaContent(html, 'property', 'og:image') ||
        this.extractMetaContent(html, 'property', 'og:image:url') ||
        this.extractMetaContent(html, 'name', 'twitter:image') ||
        this.extractMetaContent(html, 'name', 'twitter:image:src') ||
        undefined;
    }

    if (imageUrl) {
      try {
        imageUrl = this.safeMetadataUrl(url, imageUrl, allowLocalFetch);
      } catch {
        imageUrl = undefined;
      }
    }

    if (!faviconUrl) {
      const relIcon =
        this.extractTagAttr(html, 'link', 'href', 'rel', 'icon') ||
        this.extractTagAttr(html, 'link', 'href', 'rel', 'shortcut icon') ||
        this.extractTagAttr(html, 'link', 'href', 'rel', 'apple-touch-icon');
      if (relIcon) {
        try {
            faviconUrl = this.safeMetadataUrl(url, relIcon, allowLocalFetch);
        } catch {
          faviconUrl = undefined;
        }
      }
    }
    if (!faviconUrl) {
      try {
        faviconUrl = this.safeMetadataUrl(url, '/favicon.ico', allowLocalFetch);
      } catch {
        faviconUrl = undefined;
      }
    }

    if (!canonicalUrl) {
      const canonical =
        this.extractTagAttr(html, 'link', 'href', 'rel', 'canonical') ||
        this.extractMetaContent(html, 'property', 'og:url');
      if (canonical) {
        try {
            canonicalUrl = this.safeMetadataUrl(url, canonical, allowLocalFetch);
        } catch {
          canonicalUrl = undefined;
        }
      }
    }

    if (!ogType) {
      ogType = this.extractMetaContent(html, 'property', 'og:type')?.toLowerCase() || '';
    }

    if (!articleText) {
      articleText = this.extractCleanBodyText(html);
    }

    let contentType: MediaUnfurlResult['contentType'] = 'generic';
    if (ogType.startsWith('video')) {
      contentType = 'video';
    } else if (ogType.startsWith('music') || ogType.startsWith('audio')) {
      contentType = 'audio';
    } else if (ogType === 'article' || (articleText && articleText.length > 200)) {
      contentType = 'article';
    } else if (ogType) {
      contentType = 'rich';
    }

    const baseResult: Omit<MediaUnfurlResult, 'markdownContent' | 'uiCardData'> = {
      url,
      contentType,
      title: title || url,
      description,
      siteName: siteName || this.getHostname(url),
      author,
      publishedTime,
      imageUrl,
      faviconUrl,
      canonicalUrl,
      textContent: articleText || undefined,
      fetchedAt,
      cached: false,
    };

    return {
      ...baseResult,
      markdownContent: this.generateMarkdown(baseResult),
      uiCardData: this.generateUiCard(baseResult),
    };
  }

  private extractMetaContent(html: string, attrName: string, attrVal: string): string | undefined {
    const escapedVal = attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex1 = new RegExp(`<meta\\b[^>]*\\b${attrName}=["']${escapedVal}["'][^>]*\\bcontent=["']([^"']*)["']`, 'i');
    const regex2 = new RegExp(`<meta\\b[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${escapedVal}["']`, 'i');
    const match = html.match(regex1) || html.match(regex2);
    return match?.[1]?.trim() || undefined;
  }

  private safeMetadataUrl(baseUrl: string, candidate: string | null | undefined, allowLocalFetch = false): string | undefined {
    if (!candidate) return undefined;
    try {
      const parsed = new URL(candidate, baseUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined;
      const base = new URL(baseUrl);
      const explicitLocalFixture = allowLocalFetch
        && (SsrfSecurityValidator.isHostnameBlocked(base.hostname) || SsrfSecurityValidator.isIpBlocked(base.hostname))
        && parsed.hostname === base.hostname;
      if (!explicitLocalFixture && (SsrfSecurityValidator.isHostnameBlocked(parsed.hostname) || SsrfSecurityValidator.isIpBlocked(parsed.hostname))) return undefined;
      return parsed.href;
    } catch {
      return undefined;
    }
  }

  private extractTagText(html: string, tagName: string): string | undefined {
    const regex = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
    const match = html.match(regex);
    if (!match?.[1]) return undefined;
    return match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || undefined;
  }

  private extractTagAttr(
    html: string,
    tagName: string,
    targetAttr: string,
    filterAttr?: string,
    filterVal?: string
  ): string | undefined {
    const regex = new RegExp(`<${tagName}\\b([^>]*)>`, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(html)) !== null) {
      const attrs = match[1];
      if (filterAttr && filterVal) {
        const filterRegex = new RegExp(`\\b${filterAttr}=["']${filterVal}["']`, 'i');
        if (!filterRegex.test(attrs)) continue;
      }
      const targetRegex = new RegExp(`\\b${targetAttr}=["']([^"']*)["']`, 'i');
      const targetMatch = attrs.match(targetRegex);
      if (targetMatch?.[1]) {
        return targetMatch[1].trim();
      }
    }
    return undefined;
  }

  private extractCleanBodyText(html: string): string | undefined {
    const withoutScripts = html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ');

    const articleMatch =
      withoutScripts.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) ||
      withoutScripts.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) ||
      withoutScripts.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);

    const source = articleMatch ? articleMatch[1] : withoutScripts;
    const text = source
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n+/g, '\n\n')
      .trim();

    return text || undefined;
  }

  private generateMarkdown(result: Omit<MediaUnfurlResult, 'markdownContent' | 'uiCardData'>): string {
    const parts: string[] = [];
    const titleDisplay = result.title || result.url;
    parts.push(`### [${titleDisplay}](${result.url})`);

    const metaItems: string[] = [];
    if (result.siteName) metaItems.push(`**Source:** ${result.siteName}`);
    if (result.contentType) metaItems.push(`**Type:** ${result.contentType}`);
    if (result.author) metaItems.push(`**Author:** ${result.author}`);
    if (result.publishedTime) metaItems.push(`**Date:** ${result.publishedTime}`);

    if (metaItems.length > 0) {
      parts.push(metaItems.join(' | '));
    }

    if (result.description) {
      parts.push(`> ${result.description}`);
    }

    if (result.textContent) {
      const maxBudget = 15000;
      const cleanContent =
        result.textContent.length > maxBudget
          ? `${result.textContent.slice(0, maxBudget)}...\n\n*(Truncated for context budget)*`
          : result.textContent;
      parts.push(`\n${cleanContent}`);
    }

    return parts.join('\n\n');
  }

  private generateUiCard(
    result: Omit<MediaUnfurlResult, 'markdownContent' | 'uiCardData'>
  ): {
    title: string;
    description: string;
    thumbnail?: string;
    badge: string;
  } {
    let badge = 'Web Link';
    switch (result.contentType) {
      case 'article':
        badge = 'Article';
        break;
      case 'pdf':
        badge = 'PDF';
        break;
      case 'video':
        badge = 'Video';
        break;
      case 'audio':
        badge = 'Audio';
        break;
      case 'image':
        badge = 'Image';
        break;
      case 'rich':
        badge = 'Rich Media';
        break;
      default:
        badge = 'Generic';
    }

    return {
      title: result.title || result.url,
      description: result.description || (result.textContent ? `${result.textContent.slice(0, 160)}...` : result.url),
      thumbnail: result.imageUrl || result.faviconUrl,
      badge,
    };
  }

  private getHostname(urlString: string): string {
    try {
      return new URL(urlString).hostname;
    } catch {
      return '';
    }
  }
}
