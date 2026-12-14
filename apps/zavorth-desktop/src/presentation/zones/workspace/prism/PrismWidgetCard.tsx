import React, { useCallback, useRef, useState, useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconPin,
  IconLayoutSidebarRight,
  IconPuzzle,
  IconChartBar,
  IconForms,
  IconChecklist,
  IconEye,
  IconTable,
  IconTimeline,
  IconCompass,
  IconAdjustments,
  IconHelpCircle,
  IconDots,
  IconCopy,
  IconDownload,
  IconRefresh,
  IconRotateClockwise,
  IconChevronDown,
  IconChevronUp,
  IconCheck,
  IconExternalLink,
  IconPhoto,
  IconFileCode,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import { openInStudio } from '@/core/studio/StudioGateway';
import {
  $desktopWidgets,
  getDesktopWidgetOutcome,
  openWidgetInRail,
  togglePinDesktopWidget,
  upsertDesktopWidget,
  resetDesktopWidgetState,
} from '@/core/prism/widgetsStore';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import {
  copyWidgetStateJson,
  downloadWidgetHtml,
  downloadWidgetStateJson,
  copyWidgetSnapshot,
  downloadWidgetSnapshot,
  generateStandaloneWidgetBundle,
} from '@/core/prism/export';
import type { DesktopPrismWidgetHostHandle } from './DesktopPrismWidgetHost';
import { PrismWidgetSurface } from './PrismWidgetSurface';

export interface PrismWidgetCardProps {
  readonly spec: Partial<DesktopWidgetSpec> & { title: string };
  readonly variant?: 'inline' | 'panel';
  readonly className?: string;
  readonly onIntent?: (prompt: string) => void;
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
}

function buildDeterministicWidgetId(spec: Partial<DesktopWidgetSpec> & { title: string }): string {
  if (spec.id && spec.id.trim().length > 0) {
    return spec.id.trim();
  }
  const raw = `${spec.title}::${spec.template ?? ''}::${spec.widgetCode ? spec.widgetCode.slice(0, 64) : JSON.stringify(spec.report ?? {}).slice(0, 64)}`;
  let hash = 5381;
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash * 33) ^ raw.charCodeAt(i);
  }
  return `widget_${(hash >>> 0).toString(36)}`;
}

export const PrismWidgetCard: React.FC<PrismWidgetCardProps> = ({
  spec,
  variant = 'inline',
  className = '',
  onIntent,
  onOpenLightbox,
}) => {
  const t = useTranslator();
  const widgets = useStore($desktopWidgets);
  const stableId = useMemo(() => buildDeterministicWidgetId(spec), [spec]);

  const widget: DesktopWidgetSpec = useMemo(() => {
    const existing = widgets[stableId];
    if (existing) {
      const incomingReport = spec.report !== undefined ? spec.report : existing.report;
      const incomingCode = spec.widgetCode !== undefined ? spec.widgetCode : existing.widgetCode;
      return {
        ...existing,
        title: spec.title.trim() || existing.title,
        template: spec.template || existing.template,
        report: incomingReport,
        widgetCode: incomingCode,
      };
    }
    const now = Date.now();
    return {
      id: stableId,
      title: spec.title.trim() || spec.template || stableId,
      template: spec.template,
      widgetCode: spec.widgetCode,
      report: spec.report,
      size: spec.size || 'inline',
      pinned: spec.pinned ?? false,
      sessionId: spec.sessionId,
      capabilities: spec.capabilities,
      state: spec.state ?? {},
      createdAt: spec.createdAt ?? now,
      updatedAt: spec.updatedAt ?? now,
    };
  }, [widgets, stableId, spec]);

  useEffect(() => {
    const existing = widgets[stableId];
    const reportChanged =
      existing !== undefined &&
      spec.report !== undefined &&
      JSON.stringify(existing.report) !== JSON.stringify(spec.report);
    const codeChanged =
      existing !== undefined &&
      spec.widgetCode !== undefined &&
      existing.widgetCode !== spec.widgetCode;

    if (!existing || reportChanged || codeChanged) {
      upsertDesktopWidget({ ...spec, id: stableId });
    }
  }, [widgets, stableId, spec]);

  const hostRef = useRef<DesktopPrismWidgetHostHandle | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [copiedState, setCopiedState] = useState(false);
  const [copiedSnapshot, setCopiedSnapshot] = useState(false);
  const [remountKey, setRemountKey] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isDark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-zv-mode') === 'dark';

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMenuOpen]);

  const handleTogglePin = useCallback(() => {
    if (!widgets[widget.id]) {
      upsertDesktopWidget({ ...spec, id: widget.id });
    }
    togglePinDesktopWidget(widget.id);
  }, [widgets, spec, widget.id]);

  const handleOpenInRail = useCallback(() => {
    if (!widgets[widget.id]) {
      upsertDesktopWidget({ ...spec, id: widget.id });
    }
    if (widget.size === 'expanded') {
      const targetFile =
        typeof widget.state?.filePath === 'string' && widget.state.filePath
          ? widget.state.filePath
          : `${widget.id}.prism.json`;
      openInStudio({
        filePath: targetFile,
        action: 'read',
      });
      return;
    }
    openWidgetInRail(widget.id);
  }, [widgets, spec, widget.id, widget.size, widget.state]);

  const handleOpenInStudio = useCallback(() => {
    const targetFile =
      typeof widget.state?.filePath === 'string' && widget.state.filePath
        ? widget.state.filePath
        : `${widget.id}.prism.json`;
    openInStudio({
      filePath: targetFile,
      action: 'read',
    });
    setIsMenuOpen(false);
  }, [widget.id, widget.state]);

  const handleCopyState = useCallback(async () => {
    const ok = await copyWidgetStateJson(widget.state ?? {});
    if (ok) {
      setCopiedState(true);
      setTimeout(() => setCopiedState(false), 2000);
    }
    setIsMenuOpen(false);
  }, [widget.state]);

  const handleDownloadStateJson = useCallback(() => {
    downloadWidgetStateJson(widget.title, widget);
    setIsMenuOpen(false);
  }, [widget]);

  const hasWidgetCode = Boolean(widget.widgetCode && widget.widgetCode.trim().length > 0);

  const handleDownloadBundle = useCallback(() => {
    if (!hasWidgetCode) return;
    const bundle = generateStandaloneWidgetBundle(widget, widget.widgetCode ?? '', isDark, t.locale);
    downloadWidgetHtml(widget.title, bundle);
    setIsMenuOpen(false);
  }, [widget, isDark, hasWidgetCode, t.locale]);

  const handleCopySnapshot = useCallback(async () => {
    const iframe = hostRef.current?.getIframe();
    if (!iframe) return;
    const ok = await copyWidgetSnapshot(iframe);
    if (ok) {
      setCopiedSnapshot(true);
      setTimeout(() => setCopiedSnapshot(false), 2000);
    }
    setIsMenuOpen(false);
  }, []);

  const handleDownloadSnapshot = useCallback(async () => {
    const iframe = hostRef.current?.getIframe();
    if (!iframe) return;
    await downloadWidgetSnapshot(widget.title, iframe);
    setIsMenuOpen(false);
  }, [widget.title]);

  const handleResetState = useCallback(() => {
    resetDesktopWidgetState(widget.id);
    setRemountKey((k) => k + 1);
    setIsMenuOpen(false);
  }, [widget.id]);

  const handleReload = useCallback(() => {
    setRemountKey((k) => k + 1);
    setIsMenuOpen(false);
  }, []);

  const renderIcon = () => {
    switch (widget.template) {
      case 'interactive-choice':
      case 'single-choice':
      case 'multi-choice':
        return <IconChecklist size={13} className="text-zv-success" />;
      case 'data-table':
        return <IconTable size={13} className="text-zv-info" />;
      case 'timeline-view':
        return <IconTimeline size={13} className="text-zv-warning" />;
      case 'map-view':
        return <IconCompass size={13} className="text-zv-success" />;
      case 'simulator':
      case 'slider':
        return <IconAdjustments size={13} className="text-zv-violet" />;
      case 'quiz':
        return <IconHelpCircle size={13} className="text-zv-violet" />;
      case 'chart-view':
      case 'streaming-chart':
        return <IconChartBar size={13} className="text-zv-info" />;
      case 'interactive-form':
        return <IconForms size={13} className="text-zv-warning" />;
      case '3d-model':
      case 'threejs':
      case 'canvas-studio':
        return <IconEye size={13} className="text-zv-violet" />;
      default:
        return <IconPuzzle size={13} className="text-zv-success" />;
    }
  };

  const collapseLabel = isCollapsed ? t('prism.widget.expand') : t('prism.widget.collapse');
  const pinLabel = widget.pinned ? t('prism.widget.unpin') : t('prism.widget.pin');
  const openSidePanelLabel = t('prism.widget.openInSidePanel');
  const actionsLabel = t('prism.widget.actions');

  const renderActionButtons = () => (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        aria-label={actionsLabel}
        title={actionsLabel}
        data-testid="prism-widget-actions-trigger"
        className="size-6 rounded-md flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
        onClick={() => setIsMenuOpen(!isMenuOpen)}
      >
        <IconDots size={14} />
      </button>

      {isMenuOpen && (
        <div
          role="menu"
          data-testid="prism-widget-actions-menu"
          className="absolute right-0 top-7 z-50 flex w-52 flex-col rounded-xl border border-zv-line bg-zv-raised/95 p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl"
        >
          <button
            type="button"
            role="menuitem"
            data-testid="prism-widget-open-rail"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={() => {
              handleOpenInRail();
              setIsMenuOpen(false);
            }}
          >
            <IconLayoutSidebarRight size={13} />
            <span>{openSidePanelLabel}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="prism-widget-pin"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={() => {
              handleTogglePin();
              setIsMenuOpen(false);
            }}
          >
            <IconPin size={13} className={widget.pinned ? 'text-zv-success fill-current' : ''} />
            <span>{pinLabel}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="prism-widget-collapse"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={() => {
              setIsCollapsed(!isCollapsed);
              setIsMenuOpen(false);
            }}
          >
            {isCollapsed ? <IconChevronDown size={13} /> : <IconChevronUp size={13} />}
            <span>{collapseLabel}</span>
          </button>

          <div className="my-1 border-t border-zv-line-subtle" />

          <button
            type="button"
            role="menuitem"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={handleCopyState}
          >
            {copiedState ? (
              <IconCheck size={13} className="text-zv-success" />
            ) : (
              <IconCopy size={13} />
            )}
            <span>
              {copiedState ? t('prism.widget.stateCopied') : t('prism.widget.copyState')}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={handleDownloadStateJson}
          >
            <IconDownload size={13} />
            <span>{t('chat.embed.tableCopyJson')}</span>
          </button>

          {hasWidgetCode && (
            <>
              <button
                type="button"
                role="menuitem"
                data-testid="prism-widget-download-html"
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                onClick={handleDownloadBundle}
              >
                <IconFileCode size={13} />
                <span>{t('prism.widget.downloadHtml')}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="prism-widget-copy-snapshot"
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                onClick={handleCopySnapshot}
              >
                {copiedSnapshot ? (
                  <IconCheck size={13} className="text-zv-success" />
                ) : (
                  <IconPhoto size={13} />
                )}
                <span>{copiedSnapshot ? t('action.copied') : t('prism.widget.copySnapshot')}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                data-testid="prism-widget-download-snapshot"
                className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                onClick={handleDownloadSnapshot}
              >
                <IconDownload size={13} />
                <span>{t('prism.widget.downloadSnapshot')}</span>
              </button>
            </>
          )}

          <button
            type="button"
            role="menuitem"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={handleResetState}
          >
            <IconRotateClockwise size={13} />
            <span>{t('prism.widget.resetState')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={handleOpenInStudio}
          >
            <IconExternalLink size={13} />
            <span>{t('chat.diff.openInStudio')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
            onClick={handleReload}
          >
            <IconRefresh size={13} />
            <span>{t('prism.widget.reload')}</span>
          </button>
        </div>
      )}
    </div>
  );

  const isStreamingWidget = widget.state?.__streaming === true;

  const outcome = getDesktopWidgetOutcome(widget.id);
  const outcomeBadge = outcome ? (
    <div
      data-testid="prism-widget-outcome"
      className="flex items-center gap-1.5 border-t border-zv-line/40 px-3 py-1.5 text-[11px] text-zv-success"
    >
      <IconCheck size={12} />
      <span className="truncate">{outcome.summary}</span>
    </div>
  ) : null;

  if (variant === 'inline') {
    const hasCustomSandboxMarkup = Boolean(widget.widgetCode && widget.widgetCode.trim().length > 0);
    const hasReport = Boolean(widget.report && Object.keys(widget.report).length > 0);
    const widthCapClass =
      widget.size === 'expanded' || widget.size === 'full' || widget.size === 'xl'
        ? 'max-w-full'
        : 'max-w-[640px]';
    return (
      <div
        className={`group/prism-widget relative my-2 flex w-full ${widthCapClass} flex-col transition-colors ${
          hasCustomSandboxMarkup && !isCollapsed
            ? 'rounded-2xl bg-transparent'
            : 'rounded-2xl border border-zv-line/45 bg-zv-surface/40 hover:border-zv-line/75'
        } ${className}`}
        data-slot="prism-widget-card"
        data-variant="inline"
        data-testid="prism-widget-card"
      >
        {isStreamingWidget && (
          <div
            data-testid="prism-widget-streaming-hairline"
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-4 z-20 h-[1.5px] rounded-full zv-prism-hairline"
          />
        )}

        {/* Discrete single 3-dots trigger visible primarily on hover */}
        <div
          data-testid="prism-inline-toolbar"
          className={`absolute top-2.5 right-2.5 z-20 flex items-center transition-opacity ${
            isMenuOpen || isCollapsed
              ? 'opacity-100'
              : 'opacity-0 group-hover/prism-widget:opacity-100 focus-within:opacity-100'
          }`}
        >
          {renderActionButtons()}
        </div>

        {isCollapsed ? (
          <div
            role="button"
            tabIndex={0}
            aria-expanded={false}
            aria-label={collapseLabel}
            onClick={() => setIsCollapsed(false)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                setIsCollapsed(false);
              }
            }}
            className="flex h-9 items-center gap-2 px-3 pr-10 cursor-pointer select-none"
          >
            <span className="grid size-5 shrink-0 place-items-center rounded bg-zv-overlay border border-zv-line-subtle">
              {renderIcon()}
            </span>
            <span className="truncate text-[12px] font-medium text-zv-secondary">
              {widget.title}
            </span>
          </div>
        ) : isStreamingWidget && !hasCustomSandboxMarkup && !hasReport ? (
          <div
            data-testid="prism-widget-streaming-skeleton"
            className="zv-prism-reveal flex flex-col gap-3 px-4 py-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="size-1.5 rounded-full bg-zv-muted zv-prism-dot" style={{ animationDelay: '0ms' }} />
                  <span className="size-1.5 rounded-full bg-zv-muted zv-prism-dot" style={{ animationDelay: '150ms' }} />
                  <span className="size-1.5 rounded-full bg-zv-muted zv-prism-dot" style={{ animationDelay: '300ms' }} />
                </span>
                <span className="truncate text-[12px] font-medium text-zv-muted">
                  {widget.title || t('common.loading')}
                </span>
              </div>
            </div>
            <div className="h-3 w-2/5 rounded-md zv-prism-shimmer" style={{ animationDelay: '0ms' }} />
            <div className="h-16 w-full rounded-xl zv-prism-shimmer" style={{ animationDelay: '100ms' }} />
            <div className="h-2.5 w-3/4 rounded-md zv-prism-shimmer" style={{ animationDelay: '200ms' }} />
          </div>
        ) : (
          <div className="zv-prism-reveal relative w-full p-0 overflow-hidden rounded-3xl transition-all duration-300 ease-out">
            <PrismWidgetSurface
              hostRef={hostRef}
              key={remountKey}
              widget={widget}
              onIntent={onIntent}
              onOpenLightbox={onOpenLightbox}
              onRetryWidget={handleReload}
            />
            {outcomeBadge}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`group/prism-widget my-2 flex w-full max-w-2xl flex-col rounded-xl border border-zv-line/70 bg-zv-raised/40 shadow-zv-sm backdrop-blur-md transition-all ${className}`}
      data-slot="prism-widget-card"
      data-variant="panel"
      data-testid="prism-widget-card"
    >
      {/* Panel Variant Header */}
      <div className="flex h-8 items-center justify-between gap-2 border-b border-zv-line/40 px-3 bg-zv-sunken/20">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded bg-zv-overlay border border-zv-line/50">
            {renderIcon()}
          </span>
          <span className="truncate text-[12px] font-medium text-zv-primary tracking-tight">
            {widget.title}
          </span>
        </div>

        <div className="flex items-center gap-0.5 opacity-80 group-hover/prism-widget:opacity-100 transition-opacity">
          {renderActionButtons()}
        </div>
      </div>

      {!isCollapsed && (
        <div className="relative w-full p-0">
          <PrismWidgetSurface
            hostRef={hostRef}
            key={remountKey}
            widget={widget}
            onIntent={onIntent}
            onOpenLightbox={onOpenLightbox}
            onRetryWidget={handleReload}
          />
          {outcomeBadge}
        </div>
      )}
    </div>
  );
};
