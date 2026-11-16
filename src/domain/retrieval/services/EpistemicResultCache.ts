import type {
  SearchResult,
  ExtractedDocument,
  ExtractionMode,
} from '../contracts/IEpistemicRetrievalEngine.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class EpistemicResultCache {
  private readonly searchCache = new Map<string, CacheEntry<SearchResult>>();
  private readonly extractCache = new Map<string, CacheEntry<ExtractedDocument>>();
  private readonly defaultSearchTtlMs: number;
  private readonly defaultExtractTtlMs: number;

  public constructor(options: { searchTtlMs?: number; extractTtlMs?: number } = {}) {
    this.defaultSearchTtlMs = options.searchTtlMs ?? 30 * 60 * 1000; // 30 minutes
    this.defaultExtractTtlMs = options.extractTtlMs ?? 2 * 60 * 60 * 1000; // 2 hours
  }

  public static isSafeUrl(rawUrl: string): { safe: boolean; reason?: string } {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { safe: false, reason: `Disallowed protocol: '${parsed.protocol}'` };
      }

      const host = parsed.hostname.toLowerCase();

      // Loopback / localhost
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') {
        return { safe: false, reason: `Blocked localhost/loopback address: '${host}'` };
      }

      // Cloud metadata
      if (host === '169.254.169.254' || host === 'metadata.google.internal' || host.endsWith('.internal')) {
        return { safe: false, reason: `Blocked cloud metadata endpoint: '${host}'` };
      }

      // Check IPv4 private ranges: 10.x.x.x, 172.16-31.x.x, 192.168.x.x, 169.254.x.x
      const ipv4Match = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
      if (ipv4Match) {
        const o1 = Number(ipv4Match[1]);
        const o2 = Number(ipv4Match[2]);
        if (o1 === 10) return { safe: false, reason: 'Blocked private network: 10.0.0.0/8' };
        if (o1 === 172 && o2 >= 16 && o2 <= 31) return { safe: false, reason: 'Blocked private network: 172.16.0.0/12' };
        if (o1 === 192 && o2 === 168) return { safe: false, reason: 'Blocked private network: 192.168.0.0/16' };
        if (o1 === 169 && o2 === 254) return { safe: false, reason: 'Blocked link-local network: 169.254.0.0/16' };
      }

      return { safe: true };
    } catch {
      return { safe: false, reason: `Malformed URL: '${rawUrl}'` };
    }
  }

  public getSearch(key: string): SearchResult | null {
    const entry = this.searchCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.searchCache.delete(key);
      return null;
    }
    return { ...entry.value, fromCache: true };
  }

  public setSearch(key: string, result: SearchResult, ttlMs?: number): void {
    this.searchCache.set(key, {
      value: result,
      expiresAt: Date.now() + (ttlMs ?? this.defaultSearchTtlMs),
    });
  }

  public getExtract(url: string, mode: ExtractionMode = 'auto'): ExtractedDocument | null {
    const key = this.extractKey(url, mode);
    const entry = this.extractCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.extractCache.delete(key);
      return null;
    }
    return { ...entry.value, fromCache: true };
  }

  public setExtract(
    url: string,
    mode: ExtractionMode,
    doc: ExtractedDocument,
    ttlMs?: number,
  ): void {
    this.extractCache.set(this.extractKey(url, mode), {
      value: doc,
      expiresAt: Date.now() + (ttlMs ?? this.defaultExtractTtlMs),
    });
  }

  private extractKey(url: string, mode: ExtractionMode): string {
    return `extract:${mode}:${url}`;
  }

  public clear(): void {
    this.searchCache.clear();
    this.extractCache.clear();
  }

  public getStats(): { searchEntries: number; extractEntries: number } {
    return {
      searchEntries: this.searchCache.size,
      extractEntries: this.extractCache.size,
    };
  }
}
