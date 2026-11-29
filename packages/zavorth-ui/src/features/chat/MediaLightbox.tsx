import React, { useEffect, useState, useCallback } from 'react';
import { Icon } from '../../icons';
import { useTranslator } from '../../i18n';

export interface MediaLightboxItem {
  readonly src: string;
  readonly alt?: string | undefined;
  readonly name?: string | undefined;
  readonly mimeType?: string | undefined;
  readonly sourceUrl?: string | undefined;
  readonly sourceTitle?: string | undefined;
  readonly faviconUrl?: string | undefined;
}

export interface MediaLightboxProps {
  readonly item: MediaLightboxItem | null;
  readonly onClose: () => void;
  readonly onOpenUrl?: ((url: string) => void) | undefined;
  readonly onOpenExternalUrl?: ((url: string) => void) | undefined;
}

function resolveSafeHttpOrigin(rawUrl: string | undefined): { url: string; host: string } | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return { url: parsed.toString(), host: parsed.hostname.replace(/^www\./, '') };
  } catch {
    return null;
  }
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  item,
  onClose,
  onOpenUrl,
  onOpenExternalUrl,
}) => {
  const t = useTranslator();
  const [zoom, setZoom] = useState<number>(1);

  useEffect(() => {
    setZoom(1);
  }, [item?.src]);

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(2))));
  }, []);

  const handleResetZoom = useCallback(() => {
    setZoom(1);
  }, []);

  useEffect(() => {
    if (!item) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        handleZoomIn();
      } else if (event.key === '-') {
        event.preventDefault();
        handleZoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        handleResetZoom();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [item, onClose, handleZoomIn, handleZoomOut, handleResetZoom]);

  if (!item) return null;

  const caption = item.alt || item.name || '';
  const downloadFilename = item.name || item.alt || 'image';
  const safeSource = resolveSafeHttpOrigin(item.sourceUrl);

  const handleOpenSourceInApp = () => {
    if (!safeSource) return;
    if (onOpenUrl) {
      onOpenUrl(safeSource.url);
      onClose();
      return;
    }
    if (onOpenExternalUrl) {
      onOpenExternalUrl(safeSource.url);
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(safeSource.url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleOpenSourceExternal = () => {
    if (!safeSource) return;
    if (onOpenExternalUrl) {
      onOpenExternalUrl(safeSource.url);
      return;
    }
    if (typeof window !== 'undefined') {
      window.open(safeSource.url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('chat.media.openPreview')}
      data-testid="media-lightbox"
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zv-scrim backdrop-blur-md p-6 select-none animate-in fade-in duration-150"
    >
      {/* Floating Top Toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute top-5 right-5 left-5 flex items-center justify-between gap-3 pointer-events-none"
      >
        <div className="pointer-events-auto flex min-w-0 max-w-xl items-center gap-2">
          {caption ? (
            <span
              className="inline-block truncate rounded-full border border-zv-line bg-zv-overlay/95 px-3.5 py-1.5 text-[12px] font-medium text-zv-primary shadow-zv-md backdrop-blur-md"
              data-testid="media-lightbox-caption"
            >
              {caption}
            </span>
          ) : null}
          {safeSource ? (
            <button
              type="button"
              onClick={handleOpenSourceInApp}
              data-testid="media-lightbox-source-link"
              title={safeSource.url}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-zv-line bg-zv-overlay/95 px-3 py-1.5 text-[11.5px] font-medium text-zv-secondary shadow-zv-md backdrop-blur-md hover:border-zv-line-strong hover:text-zv-primary transition-colors cursor-pointer"
            >
              {item.faviconUrl ? (
                <img src={item.faviconUrl} alt="" className="size-3.5 rounded-xs object-contain" />
              ) : (
                <Icon name="chrome.world" size={12} className="text-zv-muted" />
              )}
              <span className="truncate max-w-[180px]">{item.sourceTitle || safeSource.host}</span>
              <Icon name="chrome.arrow-up-right" size={12} />
            </button>
          ) : null}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-zv-line bg-zv-overlay/95 p-1 shadow-zv-lg backdrop-blur-md">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM}
            title={t('commandPalette.action.zoomOut')}
            aria-label={t('commandPalette.action.zoomOut')}
            data-testid="media-lightbox-zoom-out"
            className="flex size-7 items-center justify-center rounded-full text-zv-secondary hover:bg-zv-hover hover:text-zv-primary disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Icon name="chrome.zoom-out" size={14} />
          </button>

          <button
            type="button"
            onClick={handleResetZoom}
            title={t('commandPalette.action.resetZoom')}
            aria-label={t('commandPalette.action.resetZoom')}
            data-testid="media-lightbox-zoom-reset"
            className="px-2 py-0.5 rounded-full font-mono text-[11px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {`${Math.round(zoom * 100)}%`}
          </button>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM}
            title={t('commandPalette.action.zoomIn')}
            aria-label={t('commandPalette.action.zoomIn')}
            data-testid="media-lightbox-zoom-in"
            className="flex size-7 items-center justify-center rounded-full text-zv-secondary hover:bg-zv-hover hover:text-zv-primary disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Icon name="chrome.zoom-in" size={14} />
          </button>

          <span className="mx-0.5 h-3.5 w-px bg-zv-line-subtle" aria-hidden="true" />

          <a
            href={item.src}
            download={downloadFilename}
            target="_blank"
            rel="noopener noreferrer"
            title={t('action.download')}
            aria-label={t('action.download')}
            data-testid="media-lightbox-download"
            className="flex size-7 items-center justify-center rounded-full text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <Icon name="chrome.download" size={14} />
          </a>

          {safeSource ? (
            <button
              type="button"
              onClick={handleOpenSourceExternal}
              title={t('workspace.openInExternalBrowser')}
              aria-label={t('workspace.openInExternalBrowser')}
              data-testid="media-lightbox-open-external"
              className="flex size-7 items-center justify-center rounded-full text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              <Icon name="chrome.external-link" size={14} />
            </button>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            title={t('action.close')}
            aria-label={t('action.close')}
            data-testid="media-lightbox-close"
            className="flex size-7 items-center justify-center rounded-full text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <Icon name="chrome.x" size={14} />
          </button>
        </div>
      </div>

      {/* Main Zoomable Image Surface */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[85vh] max-w-[90vw] items-center justify-center overflow-auto rounded-2xl p-2"
      >
        <img
          src={item.src}
          alt={caption}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className="max-h-[82vh] max-w-[88vw] rounded-xl border border-zv-line-subtle/60 object-contain shadow-zv-xl transition-transform duration-150"
        />
      </div>
    </div>
  );
};
