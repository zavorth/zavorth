import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconDownload,
  IconExternalLink,
  IconEye,
  IconFile,
  IconFolderOpen,
  IconLink,
  IconMessageCircle,
  IconPhoto,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { StarmapView } from '@/app/starmap';
import {
  $artifactsLibrary,
  $artifactsLibraryFilter,
  loadArtifactPreviewText,
  loadArtifactsLibrary,
  type ArtifactCategory,
  type ArtifactsLibraryFilter,
  type LibraryArtifactItem,
} from '@/core/artifacts/ArtifactsLibraryBus';
import { setActiveSession } from '@/core/session/SessionBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  openFileInSidePanel,
  openMediaLightbox,
  openUrlInEmbeddedBrowser,
} from '@/core/workspace/surfaceNavigationStore';

export interface ArtifactsLibraryViewProps {
  readonly onNavigateBack?: () => void;
  readonly embedded?: boolean;
  readonly className?: string;
}

const ALL_IMAGES_LIMIT = 4;
const ALL_ROWS_LIMIT = 6;
const PAGE_SIZE_IMAGES = 24;
const PAGE_SIZE_ROWS = 50;

function renderCategoryIcon(category: ArtifactCategory): React.ReactNode {
  if (category === 'image') return <IconPhoto size={15} />;
  if (category === 'link') return <IconLink size={15} />;
  return <IconFile size={15} />;
}

function formatArtifactDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export const ArtifactsLibraryView: React.FC<ArtifactsLibraryViewProps> = ({
  onNavigateBack,
  embedded = false,
  className = '',
}) => {
  const t = useTranslator();
  const state = useStore($artifactsLibrary);
  const filter = useStore($artifactsLibraryFilter);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<LibraryArtifactItem | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    void loadArtifactsLibrary();
  }, []);

  useEffect(() => {
    if (!previewItem) {
      setPreviewText(null);
      setPreviewLoading(false);
      return;
    }
    if (previewItem.summary) {
      setPreviewText(previewItem.summary);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewText(null);
    setPreviewLoading(true);
    void loadArtifactPreviewText(previewItem.contentUri).then((loaded) => {
      if (cancelled) return;
      setPreviewText(loaded ?? (previewItem.contentUri || previewItem.title));
      setPreviewLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [previewItem]);

  useEffect(() => {
    setPage(1);
  }, [filter, query]);

  const counts = useMemo(() => {
    let image = 0;
    let file = 0;
    let link = 0;
    for (const item of state.items) {
      if (item.category === 'image') image += 1;
      else if (item.category === 'link') link += 1;
      else file += 1;
    }
    return { all: state.items.length, image, file, link };
  }, [state.items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return state.items.filter((item) => {
      if (filter !== 'all' && filter !== 'graph' && item.category !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.contentUri.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        (item.sessionTitle?.toLowerCase().includes(q) ?? false)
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

  const handleGoToSession = (item: LibraryArtifactItem): void => {
    if (!item.sessionId) return;
    setActiveSession(item.sessionId);
    openSurface('workspace');
  };

  const handleCopyUri = (item: LibraryArtifactItem): void => {
    const value = item.contentUri || item.summary || item.title;
    if (!value) return;
    void navigator.clipboard?.writeText(value);
    setCopiedId(item.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev));
    }, 1500);
  };

  const handleDownload = (item: LibraryArtifactItem): void => {
    const href = item.previewUrl || item.contentUri;
    if (!href) return;
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = item.title || 'artifact';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const tabs: readonly {
    readonly id: ArtifactsLibraryFilter;
    readonly label: string;
    readonly count?: number;
    readonly icon?: React.ReactNode;
  }[] = [
    { id: 'all', label: t('blocoC.artifacts.allTypes'), count: counts.all },
    { id: 'image', label: t('blocoC.artifacts.filterImages'), count: counts.image },
    { id: 'file', label: t('blocoC.artifacts.filterFiles'), count: counts.file },
    { id: 'link', label: t('blocoC.artifacts.filterLinks'), count: counts.link },
    { id: 'graph', label: t('blocoC.artifacts.filterGraph'), icon: <IconSparkles size={13} /> },
  ];

  const pageSize = filter === 'image' ? PAGE_SIZE_IMAGES : PAGE_SIZE_ROWS;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);

  const allImages = useMemo(
    () => filtered.filter((item) => item.category === 'image').slice(0, ALL_IMAGES_LIMIT),
    [filtered],
  );
  const allFiles = useMemo(
    () => filtered.filter((item) => item.category === 'file').slice(0, ALL_ROWS_LIMIT),
    [filtered],
  );
  const allLinks = useMemo(
    () => filtered.filter((item) => item.category === 'link').slice(0, ALL_ROWS_LIMIT),
    [filtered],
  );

  const renderArtifactRow = (item: LibraryArtifactItem) => (
    <div
      key={item.id}
      data-testid={`artifact-row-${item.id}`}
      className="group flex items-center justify-between gap-3 px-3.5 py-2.5 border-b last:border-b-0 border-zv-line/40 hover:bg-zv-hover/55 transition-colors"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="w-7 h-7 rounded-lg bg-zv-sunken border border-zv-line/60 flex items-center justify-center text-zv-accent shrink-0">
          {renderCategoryIcon(item.category)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[12.5px] font-medium text-zv-primary truncate">{item.title}</span>
            <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-zv-sunken text-zv-muted shrink-0">
              {item.type}
            </span>
          </div>
          {item.contentUri ? (
            <div className="text-[11px] font-mono text-zv-muted truncate">{item.contentUri}</div>
          ) : null}
        </div>
      </div>

      <div className="hidden md:flex items-center gap-3 shrink-0 text-[11px] text-zv-muted">
        {item.sessionTitle ? (
          <button
            type="button"
            onClick={() => handleGoToSession(item)}
            className="max-w-[160px] truncate hover:text-zv-primary inline-flex items-center gap-1 cursor-pointer"
            title={t('blocoC.artifacts.openSession')}
          >
            <IconMessageCircle size={12} className="shrink-0" />
            <span className="truncate">{item.sessionTitle}</span>
          </button>
        ) : null}
        <span className="tabular-nums">{formatArtifactDate(item.createdAt)}</span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {(item.summary || item.category !== 'link') && (
          <button
            type="button"
            onClick={() => setPreviewItem(item)}
            title={t('blocoC.artifacts.preview')}
            aria-label={t('blocoC.artifacts.preview')}
            className="h-7 w-7 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary inline-flex items-center justify-center cursor-pointer"
          >
            <IconEye size={13} />
          </button>
        )}
        {item.contentUri && (
          <button
            type="button"
            onClick={() => handleCopyUri(item)}
            title={t('action.copy')}
            aria-label={t('action.copy')}
            className="h-7 w-7 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary inline-flex items-center justify-center cursor-pointer"
          >
            {copiedId === item.id ? <IconCheck size={13} className="text-emerald-500" /> : <IconCopy size={13} />}
          </button>
        )}
        {(item.previewUrl || item.contentUri) && item.category !== 'link' && (
          <button
            type="button"
            onClick={() => handleDownload(item)}
            title={t('blocoC.artifacts.download')}
            aria-label={t('blocoC.artifacts.download')}
            className="h-7 w-7 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary inline-flex items-center justify-center cursor-pointer"
          >
            <IconDownload size={13} />
          </button>
        )}
        {item.contentUri && (
          <button
            type="button"
            onClick={() => handleOpenArtifact(item)}
            className="h-7 px-2 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover text-[11px] text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1 cursor-pointer"
          >
            <IconExternalLink size={12} />
            <span>{t('blocoC.artifacts.openAsset')}</span>
          </button>
        )}
      </div>
    </div>
  );

  const renderImageCard = (item: LibraryArtifactItem) => (
    <div
      key={item.id}
      data-testid={`artifact-card-${item.id}`}
      className="group rounded-2xl border border-zv-line/50 bg-zv-raised/50 overflow-hidden flex flex-col justify-between hover:border-zv-line-strong transition-colors"
    >
      {item.previewUrl ? (
        <button
          type="button"
          onClick={() => handleOpenArtifact(item)}
          className="h-36 w-full bg-zv-sunken border-b border-zv-line overflow-hidden flex items-center justify-center cursor-pointer"
        >
          <img
            src={item.previewUrl}
            alt={item.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
          />
        </button>
      ) : null}
      <div className="p-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[12.5px] font-medium text-zv-primary truncate">{item.title}</div>
          <div className="text-[10.5px] text-zv-muted truncate">
            {item.sessionTitle || formatArtifactDate(item.createdAt) || item.type}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {item.sessionId && (
            <button
              type="button"
              onClick={() => handleGoToSession(item)}
              title={t('blocoC.artifacts.openSession')}
              aria-label={t('blocoC.artifacts.openSession')}
              className="h-7 w-7 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary inline-flex items-center justify-center cursor-pointer"
            >
              <IconMessageCircle size={13} />
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDownload(item)}
            title={t('blocoC.artifacts.download')}
            aria-label={t('blocoC.artifacts.download')}
            className="h-7 w-7 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary inline-flex items-center justify-center cursor-pointer"
          >
            <IconDownload size={13} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-testid="artifacts-library-view"
      className={`flex-1 flex flex-col min-h-0 bg-zv-canvas text-zv-primary overflow-hidden relative ${className}`}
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
        <div className="inline-flex items-center gap-0.5 rounded-full bg-zv-sunken/70 p-0.5 border border-zv-line/50 overflow-x-auto max-w-full">
          {tabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`artifacts-filter-${tab.id}`}
                onClick={() => $artifactsLibraryFilter.set(tab.id)}
                className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0 ${
                  active
                    ? 'bg-zv-raised text-zv-primary shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span className="text-[10.5px] tabular-nums text-zv-muted">{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>

        {filter !== 'graph' && (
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
        )}
      </div>

      {filter === 'graph' ? (
        <div className="flex-1 min-h-0 flex flex-col">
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
          ) : filter === 'all' ? (
            <div className="flex flex-col gap-6">
              {allImages.length > 0 && (
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[12px] font-semibold uppercase tracking-wider text-zv-muted">
                      {t('blocoC.artifacts.filterImages')} ({counts.image})
                    </h2>
                    {counts.image > ALL_IMAGES_LIMIT && (
                      <button
                        type="button"
                        onClick={() => $artifactsLibraryFilter.set('image')}
                        className="text-[12px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        {t('blocoC.artifacts.viewAll')}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {allImages.map(renderImageCard)}
                  </div>
                </section>
              )}

              {allFiles.length > 0 && (
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[12px] font-semibold uppercase tracking-wider text-zv-muted">
                      {t('blocoC.artifacts.filterFiles')} ({counts.file})
                    </h2>
                    {counts.file > ALL_ROWS_LIMIT && (
                      <button
                        type="button"
                        onClick={() => $artifactsLibraryFilter.set('file')}
                        className="text-[12px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        {t('blocoC.artifacts.viewAll')}
                      </button>
                    )}
                  </div>
                  <div className="rounded-2xl border border-zv-line/50 bg-zv-raised/45 overflow-hidden">
                    {allFiles.map(renderArtifactRow)}
                  </div>
                </section>
              )}

              {allLinks.length > 0 && (
                <section className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[12px] font-semibold uppercase tracking-wider text-zv-muted">
                      {t('blocoC.artifacts.filterLinks')} ({counts.link})
                    </h2>
                    {counts.link > ALL_ROWS_LIMIT && (
                      <button
                        type="button"
                        onClick={() => $artifactsLibraryFilter.set('link')}
                        className="text-[12px] text-zv-secondary hover:text-zv-primary cursor-pointer"
                      >
                        {t('blocoC.artifacts.viewAll')}
                      </button>
                    )}
                  </div>
                  <div className="rounded-2xl border border-zv-line/50 bg-zv-raised/45 overflow-hidden">
                    {allLinks.map(renderArtifactRow)}
                  </div>
                </section>
              )}
            </div>
          ) : filter === 'image' ? (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {pagedItems.map(renderImageCard)}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-[12px] text-zv-muted">
                  <span className="tabular-nums">
                    {currentPage} / {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-7 w-7 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                    >
                      <IconChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-7 w-7 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                    >
                      <IconChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border border-zv-line/50 bg-zv-raised/45 overflow-hidden">
                {pagedItems.map(renderArtifactRow)}
              </div>
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-[12px] text-zv-muted">
                  <span className="tabular-nums">
                    {currentPage} / {totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-7 w-7 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                    >
                      <IconChevronLeft size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={currentPage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-7 w-7 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover disabled:opacity-40 inline-flex items-center justify-center cursor-pointer"
                    >
                      <IconChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[82vh] rounded-2xl border border-zv-line bg-zv-canvas shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zv-line/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-zv-accent">{renderCategoryIcon(previewItem.category)}</span>
                <span className="text-[13.5px] font-semibold text-zv-primary truncate">
                  {previewItem.title}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {previewItem.sessionId && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewItem;
                      setPreviewItem(null);
                      handleGoToSession(target);
                    }}
                    className="h-7 px-2.5 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover text-[11.5px] text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1 cursor-pointer"
                  >
                    <IconMessageCircle size={12} />
                    <span>{t('blocoC.artifacts.openSession')}</span>
                  </button>
                )}
                {previewItem.contentUri && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = previewItem;
                      setPreviewItem(null);
                      handleOpenArtifact(target);
                    }}
                    className="h-7 px-2.5 rounded-md border border-zv-line bg-zv-sunken hover:bg-zv-hover text-[11.5px] text-zv-secondary hover:text-zv-primary inline-flex items-center gap-1 cursor-pointer"
                  >
                    <IconExternalLink size={12} />
                    <span>{t('blocoC.artifacts.openAsset')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="h-7 w-7 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary inline-flex items-center justify-center cursor-pointer"
                >
                  <IconX size={15} />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto flex-1 text-[12.5px] leading-relaxed text-zv-secondary whitespace-pre-wrap font-mono">
              {previewLoading
                ? t('starmap.loading')
                : previewText || previewItem.summary || previewItem.contentUri || previewItem.title}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
