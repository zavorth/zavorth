import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconExternalLink,
  IconFile,
  IconFolderOpen,
  IconLayoutDashboard,
  IconLink,
  IconPhoto,
  IconPlus,
  IconRefresh,
  IconSearch,
} from '@tabler/icons-react';
import {
  SlideDeckViewer,
  TypedWidgetCard,
  useTranslator,
  validateWidgetSpec,
  type SlideViewerPage,
} from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { NewDashboardWidgetModal } from './NewDashboardWidgetModal';
import {
  $artifactsLibrary,
  artifactsFilterStore,
  loadArtifactsLibrary,
  type ArtifactCategory,
  type ArtifactsLibraryFilter,
  type LibraryArtifactItem,
} from '@/core/artifacts/ArtifactsLibraryBus';
import {
  openFileInSidePanel,
  openMediaLightbox,
  openUrlInEmbeddedBrowser,
} from '@/core/workspace/surfaceNavigationStore';
import { openSurface } from '@/core/shell/SurfaceBus';
import { $activeRailWidgetId, $desktopWidgets, upsertDesktopWidget } from '@/core/prism/widgetsStore';
import { openRightPaneTab } from '@/core/workspace/workspaceLayoutStorage';
import { StarmapView } from '@/app/starmap';

export interface ArtifactsLibraryViewProps {
  readonly onNavigateBack?: () => void;
  readonly embedded?: boolean;
  readonly className?: string;
}

type LibraryFilter = ArtifactsLibraryFilter;

function renderCategoryIcon(category: ArtifactCategory): React.ReactNode {
  if (category === 'image') return <IconPhoto size={15} />;
  if (category === 'link') return <IconLink size={15} />;
  return <IconFile size={15} />;
}

function formatMiddleTruncate(value: string, maxLength = 34): string {
  if (value.length <= maxLength) return value;
  const keepEnd = Math.min(12, Math.floor(maxLength / 3));
  const keepStart = maxLength - keepEnd - 1;
  return `${value.slice(0, keepStart)}…${value.slice(value.length - keepEnd)}`;
}

interface StoredSlideDeckItem {
  readonly id: string;
  readonly title: string;
  readonly source?: 'agent' | 'imported';
  readonly updatedAt?: number;
  readonly slides: readonly SlideViewerPage[];
}

export const ArtifactsLibraryView: React.FC<ArtifactsLibraryViewProps> = ({
  onNavigateBack,
  embedded = false,
  className = '',
}) => {
  const t = useTranslator();
  const state = useStore($artifactsLibrary);
  const desktopWidgetsMap = useStore($desktopWidgets);
  const filter = useStore(artifactsFilterStore);
  const setFilter = (next: ArtifactsLibraryFilter) => artifactsFilterStore.set(next);
  const [query, setQuery] = useState('');
  const [newWidgetOpen, setNewWidgetOpen] = useState(false);
  const [slideDecks, setSlideDecks] = useState<readonly StoredSlideDeckItem[]>([]);
  const [activeSlideDeckId, setActiveSlideDeckId] = useState<string | null>(null);
  const [importingSlides, setImportingSlides] = useState(false);

  const filteredSlideDecks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return slideDecks.filter((deck) => {
      if (!q) return true;
      return deck.title.toLowerCase().includes(q) || deck.id.toLowerCase().includes(q);
    });
  }, [slideDecks, query]);

  const activeSlideDeck = useMemo(
    () => slideDecks.find((d) => d.id === activeSlideDeckId) ?? null,
    [slideDecks, activeSlideDeckId],
  );

  const handleImportSlideFile = async (file: File): Promise<void> => {
    setImportingSlides(true);
    try {
      const content = await file.text();
      const title = file.name.replace(/\.(md|markdown|html|htm)$/i, '') || 'Imported Deck';
      const isHtml = /\.(html|htm)$/i.test(file.name);
      const res = await fetchGatewayHttpJson<{ readonly ok?: boolean; readonly deck?: StoredSlideDeckItem }>(
        '/api/slides/decks',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            source: 'imported',
            ...(isHtml ? { html: content } : { markdown: content }),
          }),
        },
      );
      if (res.ok && res.data?.deck) {
        const created = res.data.deck;
        setSlideDecks((prev) => [created, ...prev.filter((d) => d.id !== created.id)]);
        setActiveSlideDeckId(created.id);
      }
    } finally {
      setImportingSlides(false);
    }
  };

  const dashboardWidgets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.values(desktopWidgetsMap)
      .filter((widget) => {
        if (!q) return true;
        return (
          widget.title.toLowerCase().includes(q) ||
          (widget.template ?? '').toLowerCase().includes(q) ||
          widget.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  }, [desktopWidgetsMap, query]);

  useEffect(() => {
    void loadArtifactsLibrary();
    void fetchGatewayHttpJson<{ readonly ok?: boolean; readonly widgets?: readonly Record<string, unknown>[] }>(
      '/api/dashboards/widgets',
    )
      .then((res) => {
        const widgets = res.data?.widgets;
        if (!res.ok || !Array.isArray(widgets)) return;
        for (const item of widgets) {
          if (typeof item.id === 'string' && typeof item.title === 'string') {
            upsertDesktopWidget({
              id: item.id,
              title: item.title,
              template: typeof item.template === 'string' ? item.template : undefined,
              state: item.state && typeof item.state === 'object' ? (item.state as Record<string, unknown>) : undefined,
              updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
            });
          }
        }
      })
      .catch(() => undefined);

    void fetchGatewayHttpJson<{
      readonly ok?: boolean;
      readonly decks?: readonly { readonly id: string; readonly title: string; readonly slides: readonly SlideViewerPage[] }[];
    }>('/api/slides/decks')
      .then((res) => {
        const decks = res.data?.decks;
        if (res.ok && Array.isArray(decks)) {
          setSlideDecks(decks);
        }
      })
      .catch(() => undefined);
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

  const tabs: readonly { readonly id: LibraryFilter; readonly label: string }[] = [
    { id: 'all', label: t('blocoC.artifacts.allTypes') },
    { id: 'image', label: t('blocoC.artifacts.filterImages') },
    { id: 'file', label: t('blocoC.artifacts.filterFiles') },
    { id: 'link', label: t('blocoC.artifacts.filterLinks') },
    { id: 'dashboards', label: t('blocoC.artifacts.filterDashboards') },
    { id: 'slides', label: 'Slides' },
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
        <div className="flex flex-wrap items-center gap-0.5 rounded-2xl bg-zv-sunken/70 p-0.5 border border-zv-line/50">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`artifacts-filter-${tab.id}`}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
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
        <div className="flex-1 min-h-0 flex flex-col">
          <StarmapView className="flex-1 min-h-0" />
        </div>
      ) : filter === 'slides' ? (
        <div
          data-testid="artifacts-slides-gallery"
          className={`flex-1 overflow-y-auto ${embedded ? 'py-1' : 'px-6 py-4'} scrollbar-thin`}
        >
          {activeSlideDeck ? (
            <div className="flex flex-col gap-3 max-w-5xl">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="slides-back-to-grid"
                  onClick={() => setActiveSlideDeckId(null)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-zv-line bg-zv-raised px-3 text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
                >
                  <IconArrowLeft size={13} />
                  <span>Slides</span>
                </button>
                <span className="text-[11px] text-zv-muted">
                  {activeSlideDeck.source === 'imported' ? 'Imported' : 'Agent'} · {activeSlideDeck.slides.length} slides
                </span>
              </div>
              <SlideDeckViewer
                key={activeSlideDeck.id}
                title={activeSlideDeck.title}
                slides={activeSlideDeck.slides}
              />
            </div>
          ) : (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[11.5px] text-zv-muted">
                  {filteredSlideDecks.length} {filteredSlideDecks.length === 1 ? 'deck' : 'decks'}
                </span>
                <label
                  data-testid="slides-import-btn"
                  style={{
                    background: 'var(--zv-alias-surface-inverse)',
                    color: 'var(--zv-alias-text-inverse)',
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <IconPlus size={13} />
                  <span>{importingSlides ? '...' : 'Import (.md / .html)'}</span>
                  <input
                    type="file"
                    accept=".md,.markdown,.html,.htm"
                    className="hidden"
                    disabled={importingSlides}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImportSlideFile(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {filteredSlideDecks.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 px-6 rounded-3xl bg-zv-surface/35 text-center text-zv-muted gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-zv-surface flex items-center justify-center text-zv-muted">
                    <IconLayoutDashboard size={18} />
                  </div>
                  <p className="text-[12px] text-zv-secondary max-w-sm leading-relaxed mt-1">
                    {t('blocoC.artifacts.emptyBody')}
                  </p>
                </div>
              ) : (
                <div
                  data-testid="slides-deck-grid"
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
                >
                  {filteredSlideDecks.map((deck) => {
                    const coverSlide = deck.slides[0];
                    const previewLine =
                      coverSlide?.elements?.[0]?.text || coverSlide?.title || deck.title;
                    return (
                      <button
                        key={deck.id}
                        type="button"
                        data-testid={`slide-deck-card-${deck.id}`}
                        onClick={() => setActiveSlideDeckId(deck.id)}
                        className="group text-left rounded-2xl border border-zv-line/60 bg-zv-raised/70 overflow-hidden flex flex-col hover:border-zv-line-strong hover:shadow-zv-sm transition-all cursor-pointer"
                      >
                        <div className="aspect-video w-full bg-zv-canvas border-b border-zv-line/50 p-4 flex flex-col justify-between">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-full bg-zv-sunken px-2 py-0.5 text-[10px] font-medium text-zv-muted">
                              {deck.source === 'imported' ? 'Imported' : 'Agent'}
                            </span>
                            <span className="text-[10px] tabular-nums text-zv-muted">
                              {deck.slides.length} slides
                            </span>
                          </div>
                          <div className="text-[13px] font-semibold text-zv-primary line-clamp-2 leading-snug">
                            {previewLine}
                          </div>
                          <div className="h-1 w-10 rounded-full bg-zv-line-strong/40 group-hover:bg-zv-primary/60 transition-colors" />
                        </div>
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <span className="text-[12.5px] font-medium text-zv-primary truncate">
                            {deck.title}
                          </span>
                          <IconExternalLink size={12} className="text-zv-muted shrink-0" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      ) : filter === 'dashboards' ? (
        <div
          data-testid="artifacts-dashboards-gallery"
          className={`flex-1 overflow-y-auto ${embedded ? 'py-1' : 'px-6 py-4'} scrollbar-thin`}
        >
          <div className="mb-3 flex items-center justify-end">
            <button
              type="button"
              data-testid="artifacts-new-widget-btn"
              onClick={() => setNewWidgetOpen(true)}
              style={{
                background: 'var(--zv-alias-surface-inverse)',
                color: 'var(--zv-alias-text-inverse)',
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11.5px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
            >
              <IconPlus size={13} />
              <span>{t('action.add')}</span>
            </button>
          </div>
          {dashboardWidgets.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 rounded-3xl bg-zv-surface/35 text-center text-zv-muted gap-2">
              <div className="w-10 h-10 rounded-2xl bg-zv-surface flex items-center justify-center text-zv-muted">
                <IconLayoutDashboard size={18} />
              </div>
              <p className="text-[12px] text-zv-secondary max-w-sm leading-relaxed mt-1">
                {t('blocoC.artifacts.dashboardsEmpty')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {dashboardWidgets.map((widget) => {
                const rawSpec = (widget.state as { readonly widgetSpec?: unknown } | undefined)?.widgetSpec;
                const validated = rawSpec ? validateWidgetSpec(rawSpec) : null;
                if (validated?.ok) {
                  return <TypedWidgetCard key={widget.id} spec={validated.spec} />;
                }
                return (
                <div
                  key={widget.id}
                  data-testid={`dashboard-card-${widget.id}`}
                  className="rounded-2xl border border-zv-line/60 bg-zv-raised/55 p-4 flex flex-col justify-between gap-3 hover:border-zv-line-strong transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-8 h-8 rounded-xl bg-zv-sunken border border-zv-line flex items-center justify-center text-zv-accent shrink-0">
                      <IconLayoutDashboard size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-zv-primary truncate">
                        {widget.title}
                      </div>
                      <div className="text-[11px] font-mono text-zv-muted truncate">
                        {widget.template || 'prism-widget'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      data-testid={`dashboard-open-${widget.id}`}
                      onClick={() => {
                        $activeRailWidgetId.set(widget.id);
                        openSurface('workspace');
                        openRightPaneTab('widget');
                      }}
                      className="inline-flex h-7 items-center gap-1.5 rounded-full bg-zv-primary px-3 text-[11px] font-medium text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <IconExternalLink size={12} />
                      <span>{t('blocoC.artifacts.openInRail')}</span>
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
          <NewDashboardWidgetModal
            open={newWidgetOpen}
            onClose={() => setNewWidgetOpen(false)}
          />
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
                      <div className="text-[11px] font-mono text-zv-muted truncate" title={item.contentUri}>
                        {formatMiddleTruncate(item.contentUri, 38)}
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
