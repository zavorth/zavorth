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
} from '@/core/prism/widgetsStore';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';
import { copyWidgetStateJson, downloadWidgetHtml } from '@/core/prism/export';
import { DesktopPrismWidgetHost } from './DesktopPrismWidgetHost';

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

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [copiedState, setCopiedState] = useState(false);
  const [remountKey, setRemountKey] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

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

  const handleDownloadBundle = useCallback(() => {
    const htmlPayload = `<!-- Zavorth PrismUI Standalone Export: ${widget.title} -->\n<!DOCTYPE html><html><body><h1>${widget.title}</h1><pre>${JSON.stringify(widget.state ?? {}, null, 2)}</pre></body></html>`;
    downloadWidgetHtml(widget.title, htmlPayload);
    setIsMenuOpen(false);
  }, [widget.title, widget.state]);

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
        return <IconChecklist size={14} className="text-emerald-400" />;
      case 'data-table':
        return <IconTable size={14} className="text-sky-400" />;
      case 'timeline-view':
        return <IconTimeline size={14} className="text-amber-400" />;
      case 'map-view':
        return <IconCompass size={14} className="text-emerald-400" />;
      case 'simulator':
      case 'slider':
        return <IconAdjustments size={14} className="text-violet-400" />;
      case 'quiz':
        return <IconHelpCircle size={14} className="text-pink-400" />;
      case 'chart-view':
      case 'streaming-chart':
        return <IconChartBar size={14} className="text-sky-400" />;
      case 'interactive-form':
        return <IconForms size={14} className="text-amber-400" />;
      case '3d-model':
      case 'threejs':
      case 'canvas-studio':
        return <IconEye size={14} className="text-violet-400" />;
      default:
        return <IconPuzzle size={14} className="text-emerald-400" />;
    }
  };

  return (
    <div
      className={`group/prism-widget my-2.5 flex w-full max-w-2xl flex-col rounded-2xl border border-zv-line bg-zv-raised/85 shadow-zv-sm backdrop-blur-xl transition-all ${className}`}
      data-slot="prism-widget-card"
      data-testid="prism-widget-card"
    >
      {/* Native Card Header Chrome */}
      <div className="flex items-center justify-between gap-2 border-b border-zv-line px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-zv-overlay border border-zv-line">
            {renderIcon()}
          </span>
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[12.5px] font-semibold text-zv-primary tracking-tight">
              {widget.title}
            </span>
            {widget.template && (
              <span className="truncate font-mono text-[9.5px] px-1.5 py-0.2 rounded bg-zv-sunken text-zv-muted uppercase tracking-wider border border-zv-line">
                {widget.template}
              </span>
            )}
            {/* Live Surface Pulsing Indicator */}
            <span className="flex items-center gap-1.5 font-mono text-[9.5px] text-emerald-400 font-semibold px-1.5 py-0.2 rounded-full bg-emerald-500/10 border border-emerald-500/20">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1">
          {/* Collapse Toggle */}
          <button
            type="button"
            aria-label={isCollapsed ? 'Expand living surface' : 'Collapse living surface'}
            className="size-6 rounded-md flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            onClick={() => setIsCollapsed(!isCollapsed)}
            title={isCollapsed ? 'Expand living surface' : 'Collapse living surface'}
          >
            {isCollapsed ? <IconChevronDown size={13} /> : <IconChevronUp size={13} />}
          </button>

          {/* Pin Toggle */}
          <button
            type="button"
            aria-label={widget.pinned ? 'Unpin widget' : 'Pin widget'}
            className={`size-6 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              widget.pinned
                ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
            onClick={handleTogglePin}
            title={widget.pinned ? 'Unpin widget' : 'Pin widget'}
          >
            <IconPin size={13} className={widget.pinned ? 'fill-current' : ''} />
          </button>

          {/* Open in Right Rail */}
          <button
            type="button"
            aria-label="Open in side panel"
            className="size-6 rounded-md flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
            onClick={handleOpenInRail}
            title="Open in side panel"
          >
            <IconLayoutSidebarRight size={13} />
          </button>

          {/* 3-Dots Action Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Widget actions"
              className="size-6 rounded-md flex items-center justify-center text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary cursor-pointer"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              title="Widget actions"
            >
              <IconDots size={13} />
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 top-7 z-50 flex w-48 flex-col rounded-xl border border-zv-line bg-zv-raised/95 p-1 text-[11.5px] shadow-zv-lg backdrop-blur-xl">
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleCopyState}
                >
                  {copiedState ? <IconCheck size={13} className="text-emerald-400" /> : <IconCopy size={13} />}
                  <span>{copiedState ? 'State Copied!' : 'Copy State JSON'}</span>
                </button>

                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover cursor-pointer"
                  onClick={handleDownloadBundle}
                >
                  <IconDownload size={13} />
                  <span>Download HTML Bundle</span>
                </button>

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
        <div className="relative w-full p-1.5">
          <DesktopPrismWidgetHost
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
