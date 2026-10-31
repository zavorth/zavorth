import type { SurfaceProfile } from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import {
  isPlainTextSurface,
  isInteractiveWidgetSurface,
  supportsCitationPills,
  supportsUrlButton,
} from '../../application/surface-affordance/index.js';
import type {
  CitationPresentationMode,
  CitationSource,
  FormattedCitationResult,
} from '../contracts/CitationContracts.js';
import { EntityAssetResolverService } from './EntityAssetResolverService.js';

const CITATION_DIRECTIVE_RE = /::citation\{([^}]+)\}/gi;
const MARKDOWN_LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

/**
 * Known brand keys mapped by top-level or registrable host.
 */
const BRAND_KEY_MAP: Readonly<Record<string, string>> = {
  'google.com': 'google',
  'google.com.br': 'google',
  'github.com': 'github',
  'github.io': 'github',
  'gitlab.com': 'gitlab',
  'stackoverflow.com': 'stackoverflow',
  'developer.mozilla.org': 'mdn',
  'wikipedia.org': 'wikipedia',
  'docs.google.com': 'google',
  'support.google.com': 'google',
  'youtube.com': 'youtube',
  'x.com': 'x',
  'twitter.com': 'x',
  'reddit.com': 'reddit',
  'anthropic.com': 'anthropic',
  'openai.com': 'openai',
  'linear.app': 'linear',
  'notion.so': 'notion',
  'figma.com': 'figma',
};

export class UniversalCitationFormatterService {
  private static instance: UniversalCitationFormatterService | null = null;
  private readonly assetResolver = EntityAssetResolverService.getInstance();

  public static getInstance(): UniversalCitationFormatterService {
    if (!UniversalCitationFormatterService.instance) {
      UniversalCitationFormatterService.instance = new UniversalCitationFormatterService();
    }
    return UniversalCitationFormatterService.instance;
  }

  /**
   * Resolves a clean domain and brand identifier from a web URL.
   */
  public resolveBrandKey(rawUrl: string): { domain: string; brandKey: string } {
    try {
      const parsed = new URL(rawUrl);
      const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');

      for (const [pattern, brand] of Object.entries(BRAND_KEY_MAP)) {
        if (hostname === pattern || hostname.endsWith(`.${pattern}`)) {
          return { domain: hostname, brandKey: brand };
        }
      }

      const parts = hostname.split('.');
      const rootDomain = parts.length > 2 ? parts.slice(-2).join('.') : hostname;
      return { domain: hostname, brandKey: rootDomain.split('.')[0] || 'globe' };
    } catch {
      return { domain: 'web', brandKey: 'globe' };
    }
  }

  /**
   * Parses directive key-value attributes from `::citation{url="..." title="..."}`.
   */
  public parseDirectiveAttrs(rawAttrs: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const pairRe = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;
    let match: RegExpExecArray | null;

    while ((match = pairRe.exec(rawAttrs)) !== null) {
      const key = match[1].toLowerCase();
      const val = match[2] ?? match[3] ?? match[4] ?? '';
      attrs[key] = val;
    }

    return attrs;
  }

  /**
   * Extracts citations from text and optional metadata, normalizing them.
   */
  public extractCitations(
    text: string,
    metadataCitations?: readonly CitationSource[],
  ): { cleanedText: string; sources: CitationSource[] } {
    const sourcesMap = new Map<string, CitationSource>();
    let idCounter = 1;

    // 1. Ingest metadata citations first if available
    if (metadataCitations && metadataCitations.length > 0) {
      for (const meta of metadataCitations) {
        if (!meta.url) continue;
        const brandInfo = this.resolveBrandKey(meta.url);
        const asset = this.assetResolver.resolveAsset(meta.url);
        const id = meta.id || String(idCounter++);
        const domain = meta.domain || brandInfo.domain;
        const brandKey = meta.brandKey || brandInfo.brandKey;
        const faviconUrl = meta.faviconUrl || asset.highResFaviconUrl;

        sourcesMap.set(meta.url, {
          id,
          url: meta.url,
          title: meta.title || domain,
          domain,
          brandKey,
          snippet: meta.snippet,
          faviconUrl,
        });
      }
    }

    // 2. Extract and index ::citation{...} directives
    const cleanedText = text.replace(CITATION_DIRECTIVE_RE, (fullMatch, rawAttrs) => {
      const attrs = this.parseDirectiveAttrs(rawAttrs);
      const url = attrs.url;
      if (!url) return fullMatch;

      const brandInfo = this.resolveBrandKey(url);
      const asset = this.assetResolver.resolveAsset(url);
      const existing = sourcesMap.get(url);
      const id = existing?.id || attrs.id || String(idCounter++);
      const title = attrs.title || existing?.title || brandInfo.domain;
      const domain = attrs.domain || existing?.domain || brandInfo.domain;
      const brandKey = attrs.brand || attrs.brandkey || existing?.brandKey || brandInfo.brandKey;
      const faviconUrl = attrs.favicon || existing?.faviconUrl || asset.highResFaviconUrl;
      const snippet = attrs.snippet || existing?.snippet;

      sourcesMap.set(url, {
        id,
        url,
        title,
        domain,
        brandKey,
        snippet,
        faviconUrl,
      });

      return `::citation{id="${id}" url="${url}" title="${title}" brand="${brandKey}" favicon="${faviconUrl}"}`;
    });

    return {
      cleanedText,
      sources: Array.from(sourcesMap.values()),
    };
  }

  /**
   * Formats a message and its citations for the targeted surface profile.
   */
  public formatForSurface(
    profile: SurfaceProfile,
    text: string,
    metadataCitations?: readonly CitationSource[],
  ): FormattedCitationResult {
    const { cleanedText, sources } = this.extractCitations(text, metadataCitations);

    if (sources.length === 0) {
      return {
        text: cleanedText,
        sources: [],
        presentationMode: 'rich_pills',
      };
    }

    // 1. Rich App Surface (Desktop / Web): Full support for inline pills and source drawer
    if (supportsCitationPills(profile)) {
      return {
        text: cleanedText,
        sources,
        presentationMode: 'rich_pills',
      };
    }

    // 2. Interactive Widget Surface without native pill rendering (Telegram / Discord / Slack)
    if (isInteractiveWidgetSurface(profile)) {
      const urlToSource = new Map(sources.map((s) => [s.url, s]));
      const idToSource = new Map(sources.map((s) => [s.id, s]));

      let markdownText = cleanedText.replace(CITATION_DIRECTIVE_RE, (_, rawAttrs) => {
        const attrs = this.parseDirectiveAttrs(rawAttrs);
        const source = (attrs.url ? urlToSource.get(attrs.url) : null) ?? (attrs.id ? idToSource.get(attrs.id) : null);
        if (source) {
          return `[[${source.id}] ${source.title}](${source.url})`;
        }
        return attrs.url ? `[Link](${attrs.url})` : '';
      });

      const buttons = supportsUrlButton(profile)
        ? sources.map((s) => ({
            label: `[${s.id}] ${s.title}`,
            url: s.url,
          }))
        : undefined;

      return {
        text: markdownText,
        sources,
        presentationMode: 'markdown_links',
        sourceButtons: buttons,
      };
    }

    // 3. Plain Text Surface or CLI / WhatsApp: Footnote numbering + footer appendix
    const urlToSource = new Map(sources.map((s) => [s.url, s]));
    const idToSource = new Map(sources.map((s) => [s.id, s]));

    let plainText = cleanedText.replace(CITATION_DIRECTIVE_RE, (_, rawAttrs) => {
      const attrs = this.parseDirectiveAttrs(rawAttrs);
      const source = (attrs.url ? urlToSource.get(attrs.url) : null) ?? (attrs.id ? idToSource.get(attrs.id) : null);
      if (source) {
        return `[${source.id}]`;
      }
      return '';
    });

    // Append clean footnote listing
    const footnoteLines = sources.map((s) => `[${s.id}] ${s.title}: ${s.url}`);
    const finalText = `${plainText.trim()}\n\n---\nSources:\n${footnoteLines.join('\n')}`;

    return {
      text: finalText,
      sources,
      presentationMode: 'footnote_text',
    };
  }
}
