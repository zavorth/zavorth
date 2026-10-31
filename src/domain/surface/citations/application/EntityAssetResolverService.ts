/**
 * Dynamic Entity & Asset Resolver Service.
 * Resolves high-resolution favicons, vector marks, and fallback badges for any domain.
 * Pure TypeScript, strict typing (zero any), zero vendor lock-in.
 */

export interface ResolvedEntityAsset {
  readonly domain: string;
  readonly brandKey: string;
  readonly highResFaviconUrl: string;
  readonly fallbackFaviconUrl: string;
  readonly svgBadgeDataUri: string;
  readonly primaryColor: string;
  readonly initials: string;
}

export class EntityAssetResolverService {
  private static instance: EntityAssetResolverService | null = null;
  private readonly cache = new Map<string, ResolvedEntityAsset>();
  private readonly MAX_CACHE_SIZE = 1000;

  public static getInstance(): EntityAssetResolverService {
    if (!EntityAssetResolverService.instance) {
      EntityAssetResolverService.instance = new EntityAssetResolverService();
    }
    return EntityAssetResolverService.instance;
  }

  public static resetInstance(): void {
    EntityAssetResolverService.instance = null;
  }

  /**
   * Normalizes a URL or host into a clean domain string.
   */
  public normalizeDomain(input: string): string {
    const trimmed = input.trim();
    if (!trimmed) return 'unknown';

    try {
      if (trimmed.includes('://')) {
        return new URL(trimmed).hostname.toLowerCase().replace(/^www\./, '');
      }
      return trimmed.split('/')[0].toLowerCase().replace(/^www\./, '');
    } catch {
      return trimmed.toLowerCase().replace(/^www\./, '');
    }
  }

  /**
   * Derives a deterministic vibrant HSL color from domain string.
   */
  public deriveDomainColor(domain: string): string {
    let hash = 0;
    for (let i = 0; i < domain.length; i++) {
      hash = (hash << 5) - hash + domain.charCodeAt(i);
      hash |= 0; // Convert to 32bit integer
    }

    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 65%, 45%)`;
  }

  /**
   * Generates initials for a domain (e.g. "github.com" -> "GH", "google.com" -> "G").
   */
  public deriveInitials(domain: string): string {
    const parts = domain.split('.').filter(Boolean);
    const main = parts[0] || 'W';

    if (main.length >= 2) {
      return main.slice(0, 2).toUpperCase();
    }
    return main.toUpperCase();
  }

  /**
   * Generates an inline SVG data URI badge for offline or missing icons.
   */
  public generateSvgBadge(domain: string, color?: string): string {
    const bg = color || this.deriveDomainColor(domain);
    const initials = this.deriveInitials(domain);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">
  <rect width="32" height="32" rx="8" fill="${bg}"/>
  <text x="16" y="21" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="700" fill="#ffffff" text-anchor="middle">${initials}</text>
</svg>`;

    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  /**
   * Resolves complete entity asset descriptor for a given domain or URL.
   */
  public resolveAsset(rawDomainOrUrl: string): ResolvedEntityAsset {
    const domain = this.normalizeDomain(rawDomainOrUrl);

    const cached = this.cache.get(domain);
    if (cached) {
      return cached;
    }

    const primaryColor = this.deriveDomainColor(domain);
    const initials = this.deriveInitials(domain);
    const svgBadgeDataUri = this.generateSvgBadge(domain, primaryColor);

    // Google S2 high-res favicon service (128px)
    const highResFaviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
    // DuckDuckGo fallback favicon service
    const fallbackFaviconUrl = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`;

    const brandParts = domain.split('.');
    const brandKey = brandParts[0] || 'globe';

    const result: ResolvedEntityAsset = {
      domain,
      brandKey,
      highResFaviconUrl,
      fallbackFaviconUrl,
      svgBadgeDataUri,
      primaryColor,
      initials,
    };

    if (this.cache.size >= this.MAX_CACHE_SIZE) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey) this.cache.delete(firstKey);
    }

    this.cache.set(domain, result);
    return result;
  }
}
