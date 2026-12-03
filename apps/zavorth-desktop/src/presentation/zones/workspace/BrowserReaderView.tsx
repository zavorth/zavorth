import React, { useState } from 'react';
import { IconExternalLink, IconFileText, IconWorld, IconArrowUpRight } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { getDomainBadgeDescriptor } from '@zavorth/ui/features/chat';
import type { BrowserReaderResult } from '../../../../electron/bridge/IpcContracts';
import { openUrlExternally } from '@/core/workspace/surfaceNavigationStore';

export interface BrowserReaderViewProps {
  readonly url: string;
  readonly readerData: BrowserReaderResult | null;
  readonly isLoading: boolean;
  readonly canRetryLive: boolean;
  readonly onNavigateUrl: (url: string) => void;
  readonly onSwitchToLive: () => void;
}

export const BrowserReaderView: React.FC<BrowserReaderViewProps> = ({
  url,
  readerData,
  isLoading,
  canRetryLive,
  onNavigateUrl,
  onSwitchToLive,
}) => {
  const t = useTranslator();
  const [faviconFailed, setFaviconFailed] = useState(false);

  let fallbackHost = '';
  try {
    fallbackHost = new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    fallbackHost = url;
  }

  const host = readerData?.host || fallbackHost;
  const badge = getDomainBadgeDescriptor(host);

  return (
    <div
      data-testid="browser-reader-view"
      className="flex-1 flex flex-col min-h-0 overflow-y-auto bg-zv-canvas text-zv-primary"
    >
      {/* Clean Contextual Banner */}
      <div className="px-4 py-2 border-b border-zv-line-subtle bg-zv-sunken/50 flex items-center justify-between gap-2 text-[11px] text-zv-muted shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <IconFileText size={12} className="text-zv-accent shrink-0" />
          <span className="truncate">
            {readerData?.frameBlocked
              ? t('preview.frameRestrictedNote')
              : t('preview.readerMode')}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {canRetryLive && (
            <button
              type="button"
              data-testid="browser-try-live-btn"
              onClick={onSwitchToLive}
              className="inline-flex items-center gap-1 rounded-md border border-zv-line px-2 py-0.5 text-[11px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              <IconWorld size={11} />
              <span>{t('preview.liveView')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="browser-reader-open-external"
            onClick={() => void openUrlExternally(url)}
            className="inline-flex items-center gap-1 rounded-md border border-zv-line bg-zv-raised px-2 py-0.5 text-[11px] text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          >
            <span>{t('workspace.openInExternalBrowser')}</span>
            <IconExternalLink size={11} />
          </button>
        </div>
      </div>

      {/* Extracted Article Content */}
      <div className="mx-auto w-full max-w-[660px] px-5 py-6 flex flex-col gap-4">
        <div className="flex items-center gap-2 text-[11.5px] text-zv-muted">
          {readerData?.faviconUrl && !faviconFailed ? (
            <img
              src={readerData.faviconUrl}
              onError={() => setFaviconFailed(true)}
              alt=""
              className="size-4 rounded-full object-contain shrink-0"
            />
          ) : (
            <span
              aria-hidden="true"
              className={`grid size-4 place-items-center rounded-full border text-[9px] font-bold shrink-0 ${badge.toneClass}`}
            >
              {badge.initials}
            </span>
          )}
          <span className="font-medium text-zv-secondary">{host}</span>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-3 animate-pulse">
            <div className="h-6 w-3/4 rounded-lg bg-zv-raised" />
            <div className="h-4 w-full rounded-md bg-zv-raised/70" />
            <div className="h-4 w-5/6 rounded-md bg-zv-raised/70" />
            <div className="h-4 w-2/3 rounded-md bg-zv-raised/70" />
          </div>
        ) : (
          <>
            <h1 className="text-[18px] font-semibold leading-snug tracking-tight text-zv-primary">
              {readerData?.title || host}
            </h1>

            {readerData?.description && (
              <p className="text-[13px] leading-relaxed text-zv-secondary">
                {readerData.description}
              </p>
            )}

            {readerData?.heroImageUrl && (
              <div className="overflow-hidden rounded-xl border border-zv-line-subtle/70 bg-zv-sunken/30">
                <img
                  src={readerData.heroImageUrl}
                  alt={readerData.title}
                  className="max-h-[240px] w-full object-cover block"
                />
              </div>
            )}

            {readerData?.paragraphs && readerData.paragraphs.length > 0 ? (
              <div className="flex flex-col gap-3 text-[13px] leading-[1.65] text-zv-primary/90">
                {readerData.paragraphs.map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-zv-line-subtle bg-zv-sunken/40 p-4 text-[12.5px] text-zv-secondary flex flex-col gap-2">
                <span>{readerData?.error || url}</span>
              </div>
            )}

            {readerData?.links && readerData.links.length > 0 && (
              <div className="mt-2 pt-4 border-t border-zv-line-subtle flex flex-col gap-1.5">
                {readerData.links.map((link) => (
                  <button
                    key={link.url}
                    type="button"
                    onClick={() => onNavigateUrl(link.url)}
                    className="group flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    <span className="truncate">{link.title}</span>
                    <IconArrowUpRight
                      size={12}
                      className="text-zv-muted opacity-60 group-hover:opacity-100 shrink-0"
                    />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
