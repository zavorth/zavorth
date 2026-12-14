import { lookup } from 'node:dns/promises';
import net from 'node:net';
import type { SearchResult, ExtractedDocument } from '../contracts/IEpistemicRetrievalEngine.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

function stripIpv6Brackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function checkIpv4Octets(o1: number, o2: number): { safe: boolean; reason?: string } {
  if (o1 === 0) return { safe: false, reason: 'Blocked unspecified network: 0.0.0.0/8' };
  if (o1 === 127) return { safe: false, reason: 'Blocked loopback network: 127.0.0.0/8' };
  if (o1 === 10) return { safe: false, reason: 'Blocked private network: 10.0.0.0/8' };
  if (o1 === 100 && o2 >= 64 && o2 <= 127) return { safe: false, reason: 'Blocked CGNAT network: 100.64.0.0/10' };
  if (o1 === 172 && o2 >= 16 && o2 <= 31) return { safe: false, reason: 'Blocked private network: 172.16.0.0/12' };
  if (o1 === 192 && o2 === 168) return { safe: false, reason: 'Blocked private network: 192.168.0.0/16' };
  if (o1 === 169 && o2 === 254) return { safe: false, reason: 'Blocked link-local/metadata network: 169.254.0.0/16' };
  if (o1 >= 224) return { safe: false, reason: 'Blocked multicast/reserved IPv4 range' };
  return { safe: true };
}

function checkIpv6Address(rawIp: string): { safe: boolean; reason?: string } {
  const ip = rawIp.toLowerCase();
  if (ip === '::' || ip === '::1' || /^0(:0){7}$/.test(ip) || /^0(:0){6}:1$/.test(ip)) {
    return { safe: false, reason: `Blocked IPv6 loopback/unspecified address: '${ip}'` };
  }
  const mappedDotted = ip.match(/^::ffff:(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (mappedDotted) {
    return checkIpv4Octets(Number(mappedDotted[1]), Number(mappedDotted[2]));
  }
  const mappedHex = ip.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const o1 = (hi >> 8) & 0xff;
    const o2 = hi & 0xff;
    return checkIpv4Octets(o1, o2);
  }
  if (/^fe[89ab][0-9a-f]:/.test(ip) || /^fe[89ab][0-9a-f]$/.test(ip)) {
    return { safe: false, reason: `Blocked IPv6 link-local address: '${ip}'` };
  }
  if (/^f[cd][0-9a-f]{2}:/.test(ip)) {
    return { safe: false, reason: `Blocked IPv6 unique-local address: '${ip}'` };
  }
  if (ip.startsWith('ff')) {
    return { safe: false, reason: `Blocked IPv6 multicast address: '${ip}'` };
  }
  return { safe: true };
}

export class EpistemicResultCache {
  private readonly searchCache = new Map<string, CacheEntry<SearchResult>>();
  private readonly extractCache = new Map<string, CacheEntry<ExtractedDocument>>();
  private readonly defaultSearchTtlMs: number;
  private readonly defaultExtractTtlMs: number;

  public constructor(options: { searchTtlMs?: number; extractTtlMs?: number } = {}) {
    this.defaultSearchTtlMs = options.searchTtlMs ?? 30 * 60 * 1000;
    this.defaultExtractTtlMs = options.extractTtlMs ?? 2 * 60 * 60 * 1000;
  }

  public static isSafeIpAddress(rawIp: string): { safe: boolean; reason?: string } {
    const ip = stripIpv6Brackets(rawIp.trim().toLowerCase());
    const version = net.isIP(ip);
    if (version === 4) {
      const parts = ip.split('.').map(Number);
      return checkIpv4Octets(parts[0], parts[1]);
    }
    if (version === 6) {
      return checkIpv6Address(ip);
    }
    return { safe: false, reason: `Invalid IP address: '${rawIp}'` };
  }

  public static isSafeUrl(rawUrl: string): { safe: boolean; reason?: string } {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { safe: false, reason: `Disallowed protocol: '${parsed.protocol}'` };
      }

      const host = stripIpv6Brackets(parsed.hostname.toLowerCase());
      if (!host) {
        return { safe: false, reason: 'Empty hostname' };
      }

      if (host === 'localhost' || host.endsWith('.localhost')) {
        return { safe: false, reason: `Blocked localhost address: '${host}'` };
      }

      if (
        host === '169.254.169.254' ||
        host === 'metadata.google.internal' ||
        host === 'metadata.azure.internal' ||
        host.endsWith('.internal') ||
        host.endsWith('.local')
      ) {
        return { safe: false, reason: `Blocked cloud metadata or internal endpoint: '${host}'` };
      }

      if (net.isIP(host) !== 0) {
        return EpistemicResultCache.isSafeIpAddress(host);
      }

      return { safe: true };
    } catch {
      return { safe: false, reason: `Malformed URL: '${rawUrl}'` };
    }
  }

  public static async isSafeUrlWithDnsCheck(rawUrl: string): Promise<{ safe: boolean; reason?: string }> {
    const staticCheck = EpistemicResultCache.isSafeUrl(rawUrl);
    if (!staticCheck.safe) {
      return staticCheck;
    }
    try {
      const host = stripIpv6Brackets(new URL(rawUrl).hostname.toLowerCase());
      if (net.isIP(host) !== 0) {
        return staticCheck;
      }
      const records = await lookup(host, { all: true });
      for (const record of records) {
        const ipCheck = EpistemicResultCache.isSafeIpAddress(record.address);
        if (!ipCheck.safe) {
          return {
            safe: false,
            reason: `DNS rebinding/private resolution blocked for '${host}' -> '${record.address}': ${ipCheck.reason}`,
          };
        }
      }
      return { safe: true };
    } catch (error) {
      return {
        safe: false,
        reason: `DNS resolution failed for '${rawUrl}': ${error instanceof Error ? error.message : String(error)}`,
      };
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

  public getExtract(url: string): ExtractedDocument | null {
    const entry = this.extractCache.get(url);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.extractCache.delete(url);
      return null;
    }
    return { ...entry.value, fromCache: true };
  }

  public setExtract(url: string, doc: ExtractedDocument, ttlMs?: number): void {
    this.extractCache.set(url, {
      value: doc,
      expiresAt: Date.now() + (ttlMs ?? this.defaultExtractTtlMs),
    });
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
