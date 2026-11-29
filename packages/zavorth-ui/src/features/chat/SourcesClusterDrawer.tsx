import React, { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';
import { extractCitationsFromText, type ParsedCitation } from './citationDirectives';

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
  readonly faviconUrl?: string | undefined;
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
  readonly sizeClass?: string;
}> = ({ url, faviconUrl, resolveFaviconUrl, sizeClass = 'size-3' }) => {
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
        className={`${sizeClass} rounded-xs object-contain shrink-0`}
      />
    );
  }

  return <Icon name="chrome.world" size={11} className="text-zv-muted shrink-0" />;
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
          faviconUrl={primary.faviconUrl}
          resolveFaviconUrl={resolveFaviconUrl}
          sizeClass="size-3"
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
                faviconUrl={item.faviconUrl}
                resolveFaviconUrl={resolveFaviconUrl}
                sizeClass="size-3.5"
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
  readonly resolveFaviconUrl?: ((url: string) => Promise<string | null>) | undefined;
}

/**
 * Expandable Sources cluster pill with stacked favicons at the bottom of an
 * assistant message, ported from legacy desktop and unified with the new
 * embedded browser surface.
 */
export const SourcesClusterDrawer: React.FC<SourcesClusterDrawerProps> = ({
  content,
  onOpenUrl,
  resolveFaviconUrl,
}) => {
  const t = useTranslator();
  const [isOpen, setIsOpen] = useState(false);

  const sources = useMemo(() => extractCitationsFromText(content), [content]);
  if (sources.length === 0) return null;

  const previewSources = sources.slice(0, 3);

  const handleOpen = (targetUrl: string) => {
    if (onOpenUrl) {
      onOpenUrl(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div data-testid="chat-sources-cluster" className="mt-2.5 flex flex-col items-start">
      <button
        type="button"
        aria-expanded={isOpen}
        data-testid="chat-sources-cluster-trigger"
        onClick={() => setIsOpen((prev) => !prev)}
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
                faviconUrl={source.faviconUrl}
                resolveFaviconUrl={resolveFaviconUrl}
                sizeClass="size-2.5"
              />
            </span>
          ))}
        </span>
        <span>{t('chat.sources.label')}</span>
        <span className="text-[10.5px] text-zv-muted tabular-nums">({sources.length})</span>
        <Icon
          name={isOpen ? 'chrome.chevron-up' : 'chrome.chevron-down'}
          size={11}
          className="text-zv-muted"
        />
      </button>

      {isOpen && (
        <div
          data-testid="chat-sources-cluster-tray"
          className="mt-2 w-full max-w-md rounded-xl border border-zv-line bg-zv-overlay/95 p-2.5 shadow-zv-lg"
        >
          <div className="flex items-center justify-between border-b border-zv-line-subtle pb-1.5 mb-1.5">
            <div className="flex items-center gap-1.5">
              <Icon name="chrome.world" size={12} className="text-zv-muted" />
              <span className="text-[11.5px] font-semibold text-zv-primary">
                {t('chat.sources.title')}
              </span>
              <span className="rounded-full bg-zv-raised px-1.5 py-0.5 text-[10px] font-medium text-zv-muted tabular-nums">
                {sources.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label={t('action.close')}
              className="rounded-md p-0.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              <Icon name="chrome.x" size={12} />
            </button>
          </div>

          <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
            {sources.map((source) => (
              <button
                key={source.url}
                type="button"
                data-testid="chat-sources-cluster-item"
                onClick={() => handleOpen(source.url)}
                className="group/src flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border border-zv-line-subtle bg-zv-raised overflow-hidden">
                  <SourceFaviconGlyph
                    url={source.url}
                    faviconUrl={source.faviconUrl}
                    resolveFaviconUrl={resolveFaviconUrl}
                    sizeClass="size-3"
                  />
                </span>
                <span className="min-w-0 flex-1 flex flex-col">
                  <span className="text-[12px] font-medium text-zv-primary truncate group-hover/src:text-zv-accent transition-colors">
                    {source.title}
                  </span>
                  <span className="text-[10.5px] text-zv-muted truncate">{source.domain}</span>
                  {source.snippet && (
                    <span className="mt-0.5 text-[11px] text-zv-secondary line-clamp-2">
                      {source.snippet}
                    </span>
                  )}
                </span>
                <Icon
                  name="chrome.arrow-up-right"
                  size={12}
                  className="mt-1 text-zv-muted opacity-60 group-hover/src:opacity-100 shrink-0"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
