import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { IconArrowUpRight } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { getDomainBadgeDescriptor } from '@zavorth/ui/features/chat';
import {
  $sourcesPanelList,
  openUrlInEmbeddedBrowser,
  resolveFaviconDataUrl,
} from '@/core/workspace/surfaceNavigationStore';
import {
  buildAmbientFingerprint,
  registerAmbientSurfaceProvider,
  updateAmbientSurfaceIndicator,
} from '@/core/workspace/ambientPanelContext';

const SourceDomainIcon: React.FC<{
  readonly url: string;
  readonly domain: string;
  readonly faviconUrl?: string | undefined;
}> = ({ url, domain, faviconUrl }) => {
  const badge = getDomainBadgeDescriptor(domain);
  const [src, setSrc] = useState<string | null>(faviconUrl ?? null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (faviconUrl) {
      setSrc(faviconUrl);
      return;
    }
    let active = true;
    void resolveFaviconDataUrl(url).then((resolved) => {
      if (active && resolved) {
        setSrc(resolved);
      }
    });
    return () => {
      active = false;
    };
  }, [url, faviconUrl]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        onError={() => setFailed(true)}
        className="size-5 rounded-full object-contain shrink-0 bg-zv-surface"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`grid size-5 place-items-center rounded-full border text-[10px] font-bold shrink-0 ${badge.toneClass}`}
    >
      {badge.initials}
    </span>
  );
};

export const SourcesRightPane: React.FC = () => {
  const t = useTranslator();
  const sources = useStore($sourcesPanelList);

  useEffect(() => {
    const title = `${sources.length} web sources`;
    updateAmbientSurfaceIndicator(
      sources.length > 0 ? { surfaceKind: 'sources', title } : null,
    );
    return registerAmbientSurfaceProvider('sources', () => {
      if (sources.length === 0) return null;
      const excerpt = sources
        .slice(0, 8)
        .map((s, idx) => `${idx + 1}. ${s.title || s.domain} (${s.url})`)
        .join('\n');
      return {
        surfaceKind: 'sources',
        title,
        excerpt,
        fingerprint: buildAmbientFingerprint({
          surfaceKind: 'sources',
          title,
          excerpt,
        }),
      };
    });
  }, [sources]);

  if (sources.length === 0) {
    return (
      <div
        data-testid="sources-right-pane-empty"
        className="flex-1 flex items-center justify-center p-6 text-center text-[12px] text-zv-muted"
      >
        {t('sources.empty')}
      </div>
    );
  }

  return (
    <div
      data-testid="sources-right-pane"
      className="flex-1 overflow-y-auto px-3 py-2.5 flex flex-col gap-1 bg-zv-canvas"
    >
      {sources.map((source) => (
        <button
          key={source.url}
          type="button"
          data-testid="sources-right-pane-item"
          onClick={() => openUrlInEmbeddedBrowser(source.url)}
          className="group flex items-start gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-zv-hover/80 transition-colors cursor-pointer"
        >
          <span className="mt-0.5 shrink-0">
            <SourceDomainIcon
              url={source.url}
              domain={source.domain}
              faviconUrl={source.faviconUrl}
            />
          </span>
          <span className="min-w-0 flex-1 flex flex-col gap-0.5">
            <span className="text-[11px] font-medium text-zv-muted truncate">
              {source.domain}
            </span>
            <span className="text-[12.5px] font-medium text-zv-primary leading-snug line-clamp-2 group-hover:text-zv-accent transition-colors">
              {source.title}
            </span>
            {source.snippet && (
              <span className="text-[11px] text-zv-secondary line-clamp-2 leading-relaxed">
                {source.snippet}
              </span>
            )}
          </span>
          <IconArrowUpRight
            size={13}
            className="mt-1 text-zv-muted opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
          />
        </button>
      ))}
    </div>
  );
};
