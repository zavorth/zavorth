import React, { useCallback, useRef, useState, useEffect } from 'react';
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
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $desktopWidgets,
  openWidgetInRail,
  togglePinDesktopWidget,
  upsertDesktopWidget,
  setDesktopWidgetState,
} from '../../../../core/prism/widgetsStore.js';
import type { DesktopWidgetSpec } from '../../../../core/prism/contracts.js';
import {
  IconPhoto,
  IconFileCode,
} from '@tabler/icons-react';
import {
  copyWidgetStateJson,
  downloadWidgetHtml,
  downloadWidgetStateJson,
  copyWidgetSnapshot,
  downloadWidgetSnapshot,
  generateStandaloneWidgetBundle,
} from '../../../../core/prism/export.js';
import {
  DesktopPrismWidgetHost,
  compileWidgetContent,
  type DesktopPrismWidgetHostHandle,
} from './DesktopPrismWidgetHost.js';

export interface PrismWidgetCardProps {
  spec: Partial<DesktopWidgetSpec> & { title: string };
  className?: string;
  onIntent?: (prompt: string) => void;
}

export const PrismWidgetCard: React.FC<PrismWidgetCardProps> = ({
  spec,
  className = '',
  onIntent,
}) => {
  const t = useTranslator();
  const widgets = useStore($desktopWidgets);

  // Register or retrieve in reactive store
  const widget = spec.id && widgets[spec.id] ? widgets[spec.id]! : upsertDesktopWidget(spec);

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
    togglePinDesktopWidget(widget.id);
  }, [widget.id]);

  const handleOpenInRail = useCallback(() => {
    openWidgetInRail(widget.id);
  }, [widget.id]);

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

  const handleDownloadBundle = useCallback(() => {
    const innerHtml = compileWidgetContent(widget, false);
    const bundle = generateStandaloneWidgetBundle(widget, innerHtml, isDark);
    downloadWidgetHtml(widget.title, bundle);
    setIsMenuOpen(false);
  }, [widget, isDark]);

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
    setDesktopWidgetState(widget.id, {});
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

  return (
    <div
      className={`group/prism-widget my-2 flex w-full max-w-2xl flex-col rounded-xl border border-zv-line/70 bg-zv-raised/40 shadow-xs backdrop-blur-md transition-all ${className}`}
      data-slot="prism-widget-card"
      data-testid="prism-widget-card"
    >
      {/* Seamless Integrated Card Header */}
      <div className="flex h-8 items-center justify-between gap-2 border-b border-zv-line/40 px-3 bg-zv-sunken/20">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-5 shrink-0 place-items-center rounded bg-zv-overlay border border-zv-line/50">
            {renderIcon()}
          </span>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[12px] font-medium text-zv-primary tracking-tight">
              {widget.title}
            </span>
            {widget.template && (
              <span className="truncate font-mono text-[9px] px-1.5 py-0.2 rounded bg-zv-overlay text-zv-muted uppercase tracking-wider border border-zv-line/40">
                {widget.template}
              </span>
            )}
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-0.5 opacity-80 group-hover/prism-widget:opacity-100 transition-opacity">
          {/* Collapse Toggle */}
          <button
            type="button"
            aria-label={isCollapsed ? 'Expand living surface' : 'Collapse living surface'}
            className="size-6 rounded flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            onClick={() => setIsCollapsed(!isCollapsed)}
            title={isCollapsed ? 'Expand living surface' : 'Collapse living surface'}
          >
            {isCollapsed ? <IconChevronDown size={12} /> : <IconChevronUp size={12} />}
          </button>

          {/* Pin Toggle */}
          <button
            type="button"
            aria-label={widget.pinned ? 'Unpin widget' : 'Pin widget'}
            className={`size-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
              widget.pinned
                ? 'bg-zv-success-soft text-zv-success hover:bg-zv-success/25'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
            onClick={handleTogglePin}
            title={widget.pinned ? 'Unpin widget' : 'Pin widget'}
          >
            <IconPin size={12} className={widget.pinned ? 'fill-current' : ''} />
          </button>

          {/* Open in Right Rail */}
          <button
            type="button"
            aria-label="Open in side panel"
            className="size-6 rounded flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            onClick={handleOpenInRail}
            title="Open in side panel"
          >
            <IconLayoutSidebarRight size={12} />
          </button>

          {/* 3-Dots Action Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Widget actions"
              className="size-6 rounded flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              title="Widget actions"
            >
              <IconDots size={12} />
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 top-7 z-50 flex w-52 flex-col rounded-xl border border-zv-line bg-zv-raised/95 p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleCopyState}
                >
                  {copiedState ? <IconCheck size={13} className="text-zv-success" /> : <IconCopy size={13} />}
                  <span>{copiedState ? 'State Copied!' : 'Copy State JSON'}</span>
                </button>

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleDownloadStateJson}
                >
                  <IconDownload size={13} />
                  <span>Download State JSON</span>
                </button>

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleDownloadBundle}
                >
                  <IconFileCode size={13} />
                  <span>Download HTML Bundle</span>
                </button>

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleCopySnapshot}
                >
                  {copiedSnapshot ? <IconCheck size={13} className="text-zv-success" /> : <IconPhoto size={13} />}
                  <span>{copiedSnapshot ? 'Snapshot Copied!' : 'Copy PNG Snapshot'}</span>
                </button>

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleDownloadSnapshot}
                >
                  <IconPhoto size={13} />
                  <span>Download PNG Snapshot</span>
                </button>

                <div className="my-1 border-t border-zv-line/60" />

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleResetState}
                >
                  <IconRotateClockwise size={13} />
                  <span>Reset State</span>
                </button>

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleReload}
                >
                  <IconRefresh size={13} />
                  <span>Reload Surface</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Embedded Sandboxed Living Surface Body */}
      {!isCollapsed && (
        <div className="relative w-full p-0">
          <DesktopPrismWidgetHost
            ref={hostRef}
            key={remountKey}
            spec={widget}
            widgetId={widget.id}
            onIntent={onIntent}
          />
        </div>
      )}
    </div>
  );
};
