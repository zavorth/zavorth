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
import { PROVIDER_IDS } from '../../../providers/catalog/ProviderIdentifiers.js';

const CITATION_DIRECTIVE_RE = /::citation\{([^}]+)\}/gi;
const MARKDOWN_LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export interface SearchCitationCandidate {
  readonly url: string;
  readonly title?: string;
  readonly faviconUrl?: string | null;
  readonly snippet?: string | null;
}

function normalizeComparableUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const normalizedPath =
      parsed.pathname.length > 1 && parsed.pathname.endsWith('/')
        ? parsed.pathname.slice(0, -1)
        : parsed.pathname;
    return `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}${normalizedPath}${parsed.search}`;
  } catch {
    return trimmed;
  }
}

function escapeDirectiveAttrValue(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/"/g, "'").trim();
}

interface MarkdownSegment {
  readonly isCode: boolean;
  readonly text: string;
}

/**
 * Splits markdown into code (fenced blocks and inline spans) and non-code prose segments
 * so citation enrichment never mutates code snippets.
 */
function splitMarkdownCodeSegments(input: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  const tokenRe = /(^|\r?\n)([ \t]*(?:```|~~~)[^\r\n]*[\s\S]*?(?:\r?\n[ \t]*(?:```|~~~)[ \t]*(?=\r?\n|$)|$))|(`+[^`\r\n]+`+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(input)) !== null) {
    const leadingNewline = match[1] ?? '';
    const fencedBlock = match[2];
    const inlineCode = match[3];
    const codeStart = match.index + leadingNewline.length;
    const codeText = fencedBlock ?? inlineCode ?? '';

    if (codeStart > lastIndex) {
      segments.push({ isCode: false, text: input.slice(lastIndex, codeStart) });
    }
    if (codeText) {
      segments.push({ isCode: true, text: codeText });
    }
    lastIndex = codeStart + codeText.length;
  }

  if (lastIndex < input.length) {
    segments.push({ isCode: false, text: input.slice(lastIndex) });
  }

  return segments;
}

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
  'anthropic.com': PROVIDER_IDS.anthropic,
  'openai.com': PROVIDER_IDS.openai,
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
   * Safely enriches assistant prose using verified search results from the current turn:
   * 1. Never mutates fenced code blocks or inline code spans.
   * 2. Enriches existing `::citation{...}` directives matching a searched URL with missing favicon/snippet.
   * 3. Promotes plain Markdown links `[Label](url)` (excluding images) matching a searched URL into `::citation{...}`.
   */
  public enrichCitationsFromSearchResults(
    text: string,
    searchItems: readonly SearchCitationCandidate[],
  ): string {
    if (!text || searchItems.length === 0) return text;

    const candidateByUrl = new Map<string, SearchCitationCandidate>();
    for (const item of searchItems) {
      if (!item?.url) continue;
      const key = normalizeComparableUrl(item.url);
      if (key && !candidateByUrl.has(key)) {
        candidateByUrl.set(key, item);
      }
    }
    if (candidateByUrl.size === 0) return text;

    const segments = splitMarkdownCodeSegments(text);

    return segments
      .map((segment) => {
        if (segment.isCode) return segment.text;

        // 1. Enrich existing ::citation{...} directives with missing favicon/snippet
        let prose = segment.text.replace(CITATION_DIRECTIVE_RE, (fullMatch, rawAttrs: string) => {
          const attrs = this.parseDirectiveAttrs(rawAttrs);
          const url = attrs.url;
          if (!url) return fullMatch;

          const candidate = candidateByUrl.get(normalizeComparableUrl(url));
          if (!candidate) return fullMatch;

          const additions: string[] = [];
          if (!attrs.title && candidate.title) {
            const safeTitle = escapeDirectiveAttrValue(candidate.title);
            if (safeTitle) additions.push(`title="${safeTitle}"`);
          }
          if (!attrs.favicon) {
            const resolvedFavicon =
              candidate.faviconUrl?.trim() || this.assetResolver.resolveAsset(url).highResFaviconUrl;
            if (resolvedFavicon) {
              additions.push(`favicon="${escapeDirectiveAttrValue(resolvedFavicon)}"`);
            }
          }
          if (!attrs.snippet && candidate.snippet) {
            const safeSnippet = escapeDirectiveAttrValue(candidate.snippet).slice(0, 240);
            if (safeSnippet) additions.push(`snippet="${safeSnippet}"`);
          }

          if (additions.length === 0) return fullMatch;
          const trimmedAttrs = rawAttrs.trim();
          return `::citation{${trimmedAttrs} ${additions.join(' ')}}`;
        });

        // 2. Promote plain Markdown links matching exact searched URLs (never touching images)
        prose = prose.replace(
          MARKDOWN_LINK_RE,
          (fullMatch, label: string, url: string, offset: number, sourceText: string) => {
            // Skip Markdown image syntax `![alt](url)`
            if (offset > 0 && sourceText[offset - 1] === '!') {
              return fullMatch;
            }
            // Skip linked images `[![alt](img)](url)`
            if (label.trim().startsWith('![')) {
              return fullMatch;
            }
            const candidate = candidateByUrl.get(normalizeComparableUrl(url));
            if (!candidate) return fullMatch;

            const safeTitle = escapeDirectiveAttrValue(label || candidate.title || this.resolveBrandKey(url).domain);
            const resolvedFavicon =
              candidate.faviconUrl?.trim() || this.assetResolver.resolveAsset(url).highResFaviconUrl;
            const parts: string[] = [
              `url="${escapeDirectiveAttrValue(url)}"`,
              `title="${safeTitle}"`,
            ];
            if (resolvedFavicon) {
              parts.push(`favicon="${escapeDirectiveAttrValue(resolvedFavicon)}"`);
            }
            if (candidate.snippet) {
              const safeSnippet = escapeDirectiveAttrValue(candidate.snippet).slice(0, 240);
              if (safeSnippet) parts.push(`snippet="${safeSnippet}"`);
            }
            return `::citation{${parts.join(' ')}}`;
          },
        );

        return prose;
      })
      .join('');
  }

  /**
   * Formats a message and its citations for the targeted surface profile.
   */
  public formatForSurface(
    profile: SurfaceProfile,
    text: string,
    metadataCitations?: readonly CitationSource[],
  ): FormattedCitationResult {
    const enrichedText =
      metadataCitations && metadataCitations.length > 0
        ? this.enrichCitationsFromSearchResults(text, metadataCitations)
        : text;
    const { cleanedText, sources } = this.extractCitations(enrichedText, metadataCitations);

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

      return {
        text: markdownText,
        sources,
        presentationMode: 'markdown_links',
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
