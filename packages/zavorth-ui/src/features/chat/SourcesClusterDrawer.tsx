import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';
import {
  extractCitationsFromText,
  getDomainBadgeDescriptor,
  type ParsedCitation,
} from './citationDirectives';

export interface CitationLinkPreviewMetadata {
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly imageUrl?: string | undefined;
  readonly faviconUrl?: string | undefined;
  readonly host?: string | undefined;
  readonly finalUrl?: string | undefined;
}

function deriveOriginFaviconUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.origin}/favicon.ico`;
  } catch {
    return null;
  }
}

function useResolvedFavicon(
  url: string,
  initialFavicon: string | undefined,
  resolveFaviconUrl?: (url: string) => Promise<string | null>,
): string | null {
  const [resolved, setResolved] = useState<string | null>(
    initialFavicon ?? deriveOriginFaviconUrl(url),
  );

  useEffect(() => {
    const fallback = deriveOriginFaviconUrl(url);
    if (initialFavicon) {
      setResolved(initialFavicon);
      return;
    }
    if (!resolveFaviconUrl) {
      setResolved(fallback);
      return;
    }
    let cancelled = false;
    void resolveFaviconUrl(url).then((iconUrl) => {
      if (!cancelled) {
        setResolved(iconUrl ?? fallback);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url, initialFavicon, resolveFaviconUrl]);

  return resolved;
}

const SourceFaviconGlyph: React.FC<{
  readonly url: string;
  readonly domain?: string | undefined;
  readonly faviconUrl?: string | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly sizeClass?: string;
}> = ({ url, domain, faviconUrl, resolveFaviconUrl, sizeClass = 'size-3' }) => {
  const resolved = useResolvedFavicon(url, faviconUrl, resolveFaviconUrl);
  const [failed, setFailed] = useState(false);

  if (resolved && !failed) {
    return (
      <img
        src={resolved}
        alt=""
        aria-hidden="true"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-contain shrink-0`}
      />
    );
  }

  let safeDomain = domain;
  if (!safeDomain) {
    try {
      safeDomain = new URL(url).hostname;
    } catch {
      safeDomain = 'web';
    }
  }
  const badge = getDomainBadgeDescriptor(safeDomain);
  return (
    <span
      aria-hidden="true"
      className={`grid ${sizeClass} place-items-center rounded-full border text-[8px] font-bold leading-none shrink-0 ${badge.toneClass}`}
    >
      {badge.initials}
    </span>
  );
};

export interface InlineCitationPillGroupProps {
  readonly citations: readonly ParsedCitation[];
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly resolveLinkPreview?: ((url: string) => Promise<CitationLinkPreviewMetadata | null>) | undefined;
}

/**
 * Compact inline citation pill (`Apple Support` or `Apple Support +1`) with
 * rich hover preview card (domain, snippet, copy link, open) and multi-source menu.
 */
export const InlineCitationPillGroup: React.FC<InlineCitationPillGroupProps> = ({
  citations,
  onOpenUrl,
  resolveFaviconUrl,
  resolveLinkPreview,
}) => {
  const t = useTranslator();
  const [menuOpen, setMenuOpen] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [preview, setPreview] = useState<CitationLinkPreviewMetadata | null | undefined>(undefined);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const primary = citations[0];

  useEffect(() => {
    return () => {
      if (openTimerRef.current) clearTimeout(openTimerRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!primary) return null;

  const extraCount = citations.length - 1;

  const handleOpen = (targetUrl: string) => {
    setMenuOpen(false);
    setHoverOpen(false);
    if (onOpenUrl) {
      onOpenUrl(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopy = (event: React.MouseEvent<HTMLButtonElement>, targetUrl: string) => {
    event.preventDefault();
    event.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(targetUrl).catch(() => undefined);
    }
    setCopiedUrl(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedUrl(false), 1600);
  };

  const scheduleHoverOpen = () => {
    if (extraCount > 0) return;
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (hoverOpen) return;
    openTimerRef.current = setTimeout(() => {
      setHoverOpen(true);
      if (preview === undefined && resolveLinkPreview) {
        void resolveLinkPreview(primary.url)
          .then((meta) => setPreview(meta))
          .catch(() => setPreview(null));
      }
    }, 180);
  };

  const scheduleHoverClose = () => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    closeTimerRef.current = setTimeout(() => {
      setHoverOpen(false);
    }, 150);
  };

  return (
    <span
      className="relative inline-block align-baseline mx-0.5"
      onMouseEnter={scheduleHoverOpen}
      onMouseLeave={scheduleHoverClose}
    >
      <button
        type="button"
        data-testid="chat-citation-pill"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (extraCount > 0) {
            setMenuOpen((prev) => !prev);
          } else {
            handleOpen(primary.url);
          }
        }}
        title={extraCount > 0 ? citations.map((c) => c.title).join(' · ') : `${primary.title} (${primary.domain})`}
        className="inline-flex items-center gap-1 rounded-full border border-zv-line-subtle/80 bg-zv-raised/70 px-2 py-0.5 text-[11px] font-medium leading-none text-zv-secondary hover:border-zv-line hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer align-middle"
      >
        <SourceFaviconGlyph
          url={primary.url}
          domain={primary.domain}
          faviconUrl={primary.faviconUrl}
          resolveFaviconUrl={resolveFaviconUrl}
          sizeClass="size-3.5"
        />
        <span className="max-w-[140px] truncate">{primary.title}</span>
        {extraCount > 0 && (
          <span className="text-[10px] font-semibold text-zv-muted">+{extraCount}</span>
        )}
      </button>

      {hoverOpen && extraCount === 0 && (
        <span
          role="tooltip"
          data-testid="chat-citation-hover-card"
          onMouseEnter={scheduleHoverOpen}
          onMouseLeave={scheduleHoverClose}
          className="absolute left-0 bottom-full mb-2 z-40 w-[300px] rounded-xl border border-zv-line bg-zv-surface shadow-zv-xl overflow-hidden text-left animate-in fade-in zoom-in-95 duration-150"
        >
          <span className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zv-line/70 bg-zv-raised/70">
            <span className="flex items-center gap-1.5 min-w-0">
              <SourceFaviconGlyph
                url={primary.url}
                domain={primary.domain}
                faviconUrl={preview?.faviconUrl ?? primary.faviconUrl}
                resolveFaviconUrl={resolveFaviconUrl}
                sizeClass="size-3.5"
              />
              <span className="text-[11px] font-medium text-zv-secondary truncate">
                {preview?.host || primary.domain}
              </span>
            </span>
            <span className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="chat-citation-hover-copy"
                onClick={(event) => handleCopy(event, primary.url)}
                title={copiedUrl ? t('action.copied') : t('action.copy')}
                aria-label={copiedUrl ? t('action.copied') : t('action.copy')}
                className="inline-flex items-center justify-center size-6 rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <Icon name={copiedUrl ? 'chrome.check' : 'chrome.copy'} size={12} />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  handleOpen(primary.url);
                }}
                title={t('action.open')}
                aria-label={t('action.open')}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
              >
                <Icon name="chrome.arrow-up-right" size={12} />
              </button>
            </span>
          </span>
          <span className="block px-3 py-2 space-y-1">
            <span className="block text-[12px] font-semibold text-zv-primary leading-snug line-clamp-2">
              {preview?.title || primary.title}
            </span>
            <span className="block text-[11px] text-zv-muted leading-relaxed line-clamp-2">
              {preview?.description || primary.url}
            </span>
          </span>
        </span>
      )}

      {menuOpen && extraCount > 0 && (
        <span
          data-testid="chat-citation-popover"
          className="absolute left-0 top-full mt-1.5 z-30 w-64 rounded-xl border border-zv-line bg-zv-overlay p-1.5 shadow-zv-lg flex flex-col gap-0.5"
        >
          {citations.map((item) => (
            <button
              key={item.url}
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                handleOpen(item.url);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <SourceFaviconGlyph
                url={item.url}
                domain={item.domain}
                faviconUrl={item.faviconUrl}
                resolveFaviconUrl={resolveFaviconUrl}
                sizeClass="size-4"
              />
              <span className="min-w-0 flex-1 flex flex-col">
                <span className="text-[11.5px] font-medium text-zv-primary truncate">
                  {item.title}
                </span>
                <span className="text-[10px] text-zv-muted truncate">{item.domain}</span>
              </span>
              <Icon name="chrome.arrow-up-right" size={11} className="text-zv-muted shrink-0" />
            </button>
          ))}
        </span>
      )}
    </span>
  );
};

export interface SourcesClusterDrawerProps {
  readonly content: string;
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly onOpenSources?: ((sources: readonly ParsedCitation[]) => void) | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
}

const MAX_STRIP_SOURCES = 4;

/**
 * Compact Perplexity-style horizontal source strip shown cleanly above responses
 * that cite 2+ external sources.
 */
export const SourcesStripBar: React.FC<SourcesClusterDrawerProps> = ({
  content,
  onOpenUrl,
  onOpenSources,
  resolveFaviconUrl,
}) => {
  const sources = useMemo(() => extractCitationsFromText(content), [content]);
  if (sources.length < 2) return null;

  const visible = sources.slice(0, MAX_STRIP_SOURCES);
  const overflow = sources.length - visible.length;

  const handleOpen = (targetUrl: string) => {
    if (onOpenUrl) {
      onOpenUrl(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      data-testid="chat-sources-strip"
      className="mb-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5"
    >
      {visible.map((source) => (
        <button
          key={source.url}
          type="button"
          data-testid="chat-sources-strip-card"
          onClick={() => handleOpen(source.url)}
          title={`${source.title} (${source.domain})`}
          className="group/card shrink-0 max-w-[190px] rounded-xl border border-zv-line-subtle/80 bg-zv-raised/55 hover:border-zv-line hover:bg-zv-hover px-2.5 py-1.5 text-left transition-colors cursor-pointer flex flex-col gap-0.5"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <SourceFaviconGlyph
              url={source.url}
              domain={source.domain}
              faviconUrl={source.faviconUrl}
              resolveFaviconUrl={resolveFaviconUrl}
              sizeClass="size-3.5"
            />
            <span className="text-[10px] text-zv-muted truncate">{source.domain}</span>
          </span>
          <span className="text-[11.5px] font-medium text-zv-primary truncate group-hover/card:text-zv-accent transition-colors">
            {source.title}
          </span>
        </button>
      ))}
      {overflow > 0 && onOpenSources && (
        <button
          type="button"
          onClick={() => onOpenSources(sources)}
          className="shrink-0 rounded-xl border border-zv-line-subtle/80 bg-zv-raised/45 hover:bg-zv-hover px-2.5 py-2 text-[11px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
        >
          +{overflow}
        </button>
      )}
    </div>
  );
};

/**
 * Compact ChatGPT-style Sources cluster pill (`Sources (N)`) that opens the
 * dedicated right-rail Sources drawer when available, or falls back to a
 * minimal upward-floating list cleanly clear of the composer bar.
 */
export const SourcesClusterDrawer: React.FC<SourcesClusterDrawerProps> = ({
  content,
  onOpenUrl,
  onOpenSources,
  resolveFaviconUrl,
}) => {
  const t = useTranslator();
  const [isExpanded, setIsExpanded] = useState(false);

  const sources = useMemo(() => extractCitationsFromText(content), [content]);
  if (sources.length === 0) return null;

  const previewSources = sources.slice(0, 3);
  const visibleCards = sources.slice(0, MAX_STRIP_SOURCES);
  const overflowCount = sources.length - visibleCards.length;

  const handleOpen = (targetUrl: string) => {
    if (onOpenUrl) {
      onOpenUrl(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div data-testid="chat-sources-cluster" className="mt-2 flex flex-col items-start gap-2">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-expanded={isExpanded}
          data-testid="chat-sources-cluster-trigger"
          onClick={() => setIsExpanded((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
            isExpanded
              ? 'border-zv-line bg-zv-hover text-zv-primary'
              : 'border-zv-line-subtle/80 bg-zv-raised/65 text-zv-secondary hover:border-zv-line hover:bg-zv-hover hover:text-zv-primary'
          }`}
        >
          <span className="flex items-center -space-x-1">
            {previewSources.map((source) => (
              <span
                key={source.url}
                className="grid size-4 place-items-center rounded-full border border-zv-line-subtle bg-zv-surface overflow-hidden"
              >
                <SourceFaviconGlyph
                  url={source.url}
                  domain={source.domain}
                  faviconUrl={source.faviconUrl}
                  resolveFaviconUrl={resolveFaviconUrl}
                  sizeClass="size-3"
                />
              </span>
            ))}
          </span>
          <span>{t('chat.sources.label')}</span>
          <span className="text-[10.5px] text-zv-muted tabular-nums">{sources.length}</span>
          <Icon
            name="chrome.chevron-down"
            size={11}
            className={`text-zv-muted transition-transform duration-150 ${
              isExpanded ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isExpanded && onOpenSources && (
          <button
            type="button"
            data-testid="chat-sources-open-pane"
            onClick={() => onOpenSources(sources)}
            title={t('chat.sources.title')}
            aria-label={t('chat.sources.title')}
            className="inline-flex items-center gap-1 rounded-full border border-zv-line-subtle/80 bg-zv-raised/50 px-2 py-1 text-[11px] text-zv-muted hover:border-zv-line hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <Icon name="chrome.layout-sidebar-right" size={12} />
          </button>
        )}
      </div>

      {isExpanded && (
        <div
          data-testid="chat-sources-strip"
          className="w-full flex items-center gap-1.5 overflow-x-auto pb-0.5 animate-in fade-in slide-in-from-top-1 duration-150"
        >
          {visibleCards.map((source) => (
            <button
              key={source.url}
              type="button"
              data-testid="chat-sources-strip-card"
              onClick={() => handleOpen(source.url)}
              title={`${source.title} (${source.domain})`}
              className="group/card shrink-0 max-w-[200px] rounded-xl border border-zv-line-subtle/80 bg-zv-raised/55 hover:border-zv-line hover:bg-zv-hover px-2.5 py-1.5 text-left transition-colors cursor-pointer flex flex-col gap-0.5"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <SourceFaviconGlyph
                  url={source.url}
                  domain={source.domain}
                  faviconUrl={source.faviconUrl}
                  resolveFaviconUrl={resolveFaviconUrl}
                  sizeClass="size-3.5"
                />
                <span className="text-[10px] text-zv-muted truncate">{source.domain}</span>
              </span>
              <span className="text-[11.5px] font-medium text-zv-primary truncate group-hover/card:text-zv-accent transition-colors">
                {source.title}
              </span>
            </button>
          ))}
          {overflowCount > 0 && onOpenSources && (
            <button
              type="button"
              onClick={() => onOpenSources(sources)}
              className="shrink-0 rounded-xl border border-zv-line-subtle/80 bg-zv-raised/45 hover:bg-zv-hover px-2.5 py-2 text-[11px] font-medium text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
            >
              +{overflowCount}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
