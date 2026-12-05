import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconExternalLink,
  IconFile,
  IconFolderOpen,
  IconLink,
  IconPhoto,
  IconRefresh,
  IconSearch,
  IconTopologyStar3,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $artifactsLibrary,
  $artifactsLibraryFilter,
  loadArtifactsLibrary,
  type ArtifactCategory,
  type ArtifactsLibraryFilter,
  type LibraryArtifactItem,
} from '@/core/artifacts/ArtifactsLibraryBus';
import { StarmapView } from '@/app/starmap';
import {
  openFileInSidePanel,
  openMediaLightbox,
  openUrlInEmbeddedBrowser,
} from '@/core/workspace/surfaceNavigationStore';
import { openSurface } from '@/core/shell/SurfaceBus';

export interface ArtifactsLibraryViewProps {
  readonly onNavigateBack?: () => void;
  readonly embedded?: boolean;
  readonly className?: string;
}

type LibraryFilter = 'all' | ArtifactCategory;

function renderCategoryIcon(category: ArtifactCategory): React.ReactNode {
  if (category === 'image') return <IconPhoto size={15} />;
  if (category === 'link') return <IconLink size={15} />;
  return <IconFile size={15} />;
}

export const ArtifactsLibraryView: React.FC<ArtifactsLibraryViewProps> = ({
  onNavigateBack,
  embedded = false,
  className = '',
}) => {
  const t = useTranslator();
  const state = useStore($artifactsLibrary);
  const filter = useStore($artifactsLibraryFilter);
  const setFilter = (next: ArtifactsLibraryFilter) => $artifactsLibraryFilter.set(next);
  const [query, setQuery] = useState('');

  useEffect(() => {
    void loadArtifactsLibrary();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.items.filter((item) => {
      if (filter !== 'all' && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.contentUri.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q)
      );
    });
  }, [state.items, filter, query]);

  const handleOpenArtifact = (item: LibraryArtifactItem): void => {
    if (item.category === 'image' && item.previewUrl) {
      openMediaLightbox({
        src: item.previewUrl,
        alt: item.title,
        name: item.title,
      });
      return;
    }
    if (item.category === 'link' && item.contentUri) {
      openSurface('workspace');
      openUrlInEmbeddedBrowser(item.contentUri);
      return;
    }
    if (item.contentUri) {
      openSurface('workspace');
      openFileInSidePanel(item.contentUri);
    }
  };

  const tabs: readonly { readonly id: ArtifactsLibraryFilter; readonly label: string }[] = [
    { id: 'all', label: t('blocoC.artifacts.allTypes') },
    { id: 'image', label: t('blocoC.artifacts.filterImages') },
    { id: 'file', label: t('blocoC.artifacts.filterFiles') },
    { id: 'link', label: t('blocoC.artifacts.filterLinks') },
    { id: 'graph', label: t('starmap.openNav') },
  ];

  return (
    <div
      data-testid="artifacts-library-view"
      className={`flex-1 flex flex-col min-h-0 bg-zv-canvas text-zv-primary overflow-hidden ${className}`}
    >
      {!embedded && (
        <header className="px-6 py-4 border-b border-zv-line/60 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {onNavigateBack ? (
              <button
                type="button"
                onClick={onNavigateBack}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                title={t('action.back')}
                aria-label={t('action.back')}
              >
                <IconArrowLeft size={16} />
              </button>
            ) : null}
            <div className="min-w-0">
              <h1 className="text-[15px] font-semibold text-zv-primary tracking-tight truncate">
                {t('blocoC.artifacts.title')}
              </h1>
              <p className="text-[12px] text-zv-muted truncate">
                {t('blocoC.artifacts.subtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadArtifactsLibrary()}
            disabled={state.loading}
            className="h-8 px-3 rounded-full border border-zv-line/60 bg-zv-raised/70 hover:bg-zv-hover text-[12px] font-medium text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <IconRefresh size={13} className={state.loading ? 'animate-spin' : ''} />
            <span>{t('blocoC.artifacts.refresh')}</span>
          </button>
        </header>
      )}

      <div className={`${embedded ? 'pb-4' : 'px-6 py-3.5'} flex flex-wrap items-center justify-between gap-3 shrink-0`}>
        <div className="inline-flex items-center gap-0.5 rounded-full bg-zv-sunken/70 p-0.5 border border-zv-line/50">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`artifacts-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {tab.id === 'graph' && <IconTopologyStar3 size={13} />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {filter !== 'graph' && (
            <div className="relative flex-1 sm:w-64">
              <IconSearch
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('blocoC.artifacts.searchPlaceholder')}
                className="w-full h-8 pl-8 pr-3 rounded-full bg-zv-sunken/70 border border-zv-line/50 text-[12px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-line-strong transition-colors"
              />
            </div>
          )}
          {embedded && (
            <button
              type="button"
              onClick={() => void loadArtifactsLibrary()}
              disabled={state.loading}
              title={t('blocoC.artifacts.refresh')}
              aria-label={t('blocoC.artifacts.refresh')}
              className="h-8 w-8 rounded-full border border-zv-line/50 bg-zv-sunken/70 hover:bg-zv-hover flex items-center justify-center text-zv-muted hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <IconRefresh size={13} className={state.loading ? 'animate-spin' : ''} />
            </button>
          )}
        </div>
      </div>

      {filter === 'graph' ? (
        <div
          data-testid="artifacts-starmap-pane"
          className={`flex-1 min-h-[420px] flex overflow-hidden ${embedded ? 'rounded-2xl border border-zv-line' : 'border-t border-zv-line/60'}`}
        >
          <StarmapView embedded className="flex-1" />
        </div>
      ) : (
      <div className={`flex-1 overflow-y-auto ${embedded ? 'py-1' : 'px-6 py-4'} scrollbar-thin`}>
        {state.error ? (
          <div className="mb-3 text-[11.5px] text-zv-muted">
            {t('blocoC.usage.offlineNotice')}
          </div>
        ) : null}

        {state.loading && filtered.length === 0 ? (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
            data-testid="artifacts-loading-skeleton"
          >
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-zv-line/50 bg-zv-raised/45 p-3.5 flex flex-col gap-3 motion-safe:animate-pulse"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-zv-hover/70 shrink-0" />
                  <div className="flex-1 flex flex-col gap-1.5">
                    <div className="h-3.5 w-28 rounded bg-zv-hover/70" />
                    <div className="h-2.5 w-16 rounded bg-zv-hover/50" />
                  </div>
                </div>
                <div className="h-3 w-full rounded bg-zv-hover/40" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-6 rounded-3xl bg-zv-surface/35 text-center text-zv-muted gap-2">
            <div className="w-10 h-10 rounded-2xl bg-zv-surface flex items-center justify-center text-zv-muted">
              <IconFolderOpen size={18} />
            </div>
            <h3 className="text-[13.5px] font-medium text-zv-primary mt-1">
              {t('blocoC.artifacts.emptyTitle')}
            </h3>
            <p className="text-[12px] text-zv-secondary max-w-sm leading-relaxed">
              {t('blocoC.artifacts.emptyBody')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filtered.map((item) => (
              <div
                key={item.id}
                data-testid={`artifact-card-${item.id}`}
                className="rounded-2xl border border-zv-line/50 bg-zv-raised/50 overflow-hidden flex flex-col justify-between hover:border-zv-line-strong transition-colors"
              >
                {item.category === 'image' && item.previewUrl ? (
                  <div className="h-36 w-full bg-zv-sunken border-b border-zv-line overflow-hidden flex items-center justify-center">
                    <img
                      src={item.previewUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : null}

                <div className="p-3.5 flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-zv-sunken border border-zv-line flex items-center justify-center text-zv-accent shrink-0">
                        {renderCategoryIcon(item.category)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-zv-primary truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-zv-muted truncate">{item.type}</div>
                      </div>
                    </div>

                    {item.contentUri ? (
                      <button
                        type="button"
                        onClick={() => handleOpenArtifact(item)}
                        className="h-7 px-2 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover text-[11px] text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <IconExternalLink size={12} />
                        <span>{t('blocoC.artifacts.openAsset')}</span>
                      </button>
                    ) : null}
                  </div>

                  {item.summary ? (
                    <p className="text-[12px] text-zv-secondary line-clamp-2">{item.summary}</p>
                  ) : null}

                  {item.contentUri ? (
                    <div className="text-[11px] font-mono text-zv-muted truncate">
                      {item.contentUri}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
