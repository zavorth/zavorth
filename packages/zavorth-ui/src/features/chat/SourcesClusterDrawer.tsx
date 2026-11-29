import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';
import {
  extractCitationsFromText,
  getDomainBadgeDescriptor,
  type ParsedCitation,
} from './citationDirectives';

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
}

/**
 * Compact inline citation pill (`Apple Support` or `Apple Support +1`), modeled
 * after ChatGPT's understated rounded-full source pill and unified with the
 * legacy desktop `::citation{...}` directive contract.
 */
export const InlineCitationPillGroup: React.FC<InlineCitationPillGroupProps> = ({
  citations,
  onOpenUrl,
  resolveFaviconUrl,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const primary = citations[0];
  if (!primary) return null;

  const extraCount = citations.length - 1;

  const handleOpen = (targetUrl: string) => {
    setMenuOpen(false);
    if (onOpenUrl) {
      onOpenUrl(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <span className="relative inline-block align-baseline mx-0.5">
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
  const [isOpen, setIsOpen] = useState(false);

  const sources = useMemo(() => extractCitationsFromText(content), [content]);
  if (sources.length === 0) return null;

  const previewSources = sources.slice(0, 3);

  const handleOpen = (targetUrl: string) => {
    setIsOpen(false);
    if (onOpenUrl) {
      onOpenUrl(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleTriggerClick = () => {
    if (onOpenSources) {
      onOpenSources(sources);
      return;
    }
    setIsOpen((prev) => !prev);
  };

  return (
    <div data-testid="chat-sources-cluster" className="relative mt-2 inline-flex flex-col items-start">
      <button
        type="button"
        aria-expanded={onOpenSources ? undefined : isOpen}
        data-testid="chat-sources-cluster-trigger"
        onClick={handleTriggerClick}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
          isOpen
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
      </button>

      {!onOpenSources && isOpen && (
        <div
          data-testid="chat-sources-cluster-tray"
          className="absolute bottom-full left-0 mb-1.5 z-30 w-80 max-w-[85vw] rounded-xl border border-zv-line bg-zv-overlay/95 p-1.5 shadow-zv-lg backdrop-blur-md flex flex-col gap-0.5 max-h-60 overflow-y-auto"
        >
          {sources.map((source) => (
            <button
              key={source.url}
              type="button"
              data-testid="chat-sources-cluster-item"
              onClick={() => handleOpen(source.url)}
              className="group/src flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <SourceFaviconGlyph
                url={source.url}
                domain={source.domain}
                faviconUrl={source.faviconUrl}
                resolveFaviconUrl={resolveFaviconUrl}
                sizeClass="size-4"
              />
              <span className="min-w-0 flex-1 flex flex-col">
                <span className="text-[12px] font-medium text-zv-primary truncate group-hover/src:text-zv-accent transition-colors">
                  {source.title}
                </span>
                <span className="text-[10.5px] text-zv-muted truncate">{source.domain}</span>
              </span>
              <Icon
                name="chrome.arrow-up-right"
                size={11}
                className="text-zv-muted opacity-0 group-hover/src:opacity-80 transition-opacity shrink-0"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
