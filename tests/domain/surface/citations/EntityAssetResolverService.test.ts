import { describe, expect, it } from '@jest/globals';
import { EntityAssetResolverService } from '../../../../src/domain/surface/citations/application/EntityAssetResolverService.js';

describe('EntityAssetResolverService', () => {
  const service = EntityAssetResolverService.getInstance();

  it('normalizes domains from full URLs, paths, and www prefixes', () => {
    expect(service.normalizeDomain('https://www.google.com/search?q=test')).toBe('google.com');
    expect(service.normalizeDomain('http://github.com/torvalds')).toBe('github.com');
    expect(service.normalizeDomain('www.wikipedia.org')).toBe('wikipedia.org');
    expect(service.normalizeDomain('subdomain.example.com/api')).toBe('subdomain.example.com');
  });

  it('derives deterministic colors based on domain string', () => {
    const color1 = service.deriveDomainColor('google.com');
    const color2 = service.deriveDomainColor('google.com');
    const color3 = service.deriveDomainColor('github.com');

    expect(color1).toBe(color2);
    expect(color1).toMatch(/^hsl\(\d+,\s*65%,\s*45%\)$/);
    expect(color1).not.toBe(color3);
  });

  it('derives initials for domain badges', () => {
    expect(service.deriveInitials('google.com')).toBe('GO');
    expect(service.deriveInitials('github.com')).toBe('GI');
    expect(service.deriveInitials('x.com')).toBe('X');
  });

  it('generates inline SVG data URI badge', () => {
    const badge = service.generateSvgBadge('example.com');
    expect(badge).toMatch(/^data:image\/svg\+xml;utf8,/);
    expect(badge).toContain('EX');
  });

  it('resolves complete entity asset descriptor with high-res and fallback favicons', () => {
    const asset = service.resolveAsset('https://support.google.com/contacts');

    expect(asset.domain).toBe('support.google.com');
    expect(asset.brandKey).toBe('support');
    expect(asset.highResFaviconUrl).toContain('google.com/s2/favicons?domain=support.google.com&sz=128');
    expect(asset.fallbackFaviconUrl).toContain('icons.duckduckgo.com/ip3/support.google.com.ico');
    expect(asset.svgBadgeDataUri).toMatch(/^data:image\/svg\+xml;utf8,/);
    expect(asset.initials).toBe('SU');
    expect(asset.primaryColor).toMatch(/^hsl/);
  });

  it('caches resolved domain assets', () => {
    const first = service.resolveAsset('https://notion.so');
    const second = service.resolveAsset('https://notion.so/workspace');

    expect(first).toBe(second);
  });
});
