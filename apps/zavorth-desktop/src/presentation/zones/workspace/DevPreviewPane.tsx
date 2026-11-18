import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconWorld,
  IconTerminal2,
  IconCode,
  IconLayoutSidebar,
  IconArrowLeft,
  IconArrowRight,
  IconRefresh,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconDots,
  IconLayoutColumns,
  IconFileDiff,
  IconFolder,
  IconGitBranch,
  IconPuzzle,
  IconChevronDown,
  IconColumns,
  IconServer,
  IconTerminal,
} from '@tabler/icons-react';
import {
  activeWorkspaceStore,
} from '@/core/session/SessionBus';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
import { useToast, useTranslator, type MessageKey } from '@zavorth/ui';
import { TerminalPane } from './TerminalPane';
import { $activeRailWidgetId, onOpenWidgetInRail } from '@/core/prism/widgetsStore';
import { DesktopPrismWidgetHost } from './prism/DesktopPrismWidgetHost';
import { ZavorthStudioPane } from '../studio/ZavorthStudioPane';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { SessionDetailsCard } from './SessionDetailsCard';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import type { DevServerCandidate } from '../../../../electron/bridge/IpcContracts';

export type RightRailTab =
  | 'feed'
  | 'browser'
  | 'files'
  | 'changes'
  | 'terminal'
  | 'studio'
  | 'session'
  | 'widget';

export interface DevPreviewPaneProps {
  readonly activeTab?: RightRailTab;
  readonly stackedTab?: RightRailTab | null;
  readonly onTabChange?: (tab: RightRailTab) => void;
  readonly onStackedTabChange?: (tab: RightRailTab | null) => void;
  readonly onClose?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleExpand?: () => void;
  readonly isMaximized?: boolean;
  readonly isDraggingParent?: boolean;
}

type SafeKey = MessageKey | (string & Record<never, never>);

function tSafe(
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
  key: SafeKey,
  values?: Record<string, string | number>,
  fallback?: string,
): string {
  try {
    const res = (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
    return res || fallback || (key as string);
  } catch {
    return fallback || (key as string);
  }
}

function normalizeTab(tab: RightRailTab): 'browser' | 'files' | 'changes' | 'terminal' | 'studio' | 'session' | 'widget' {
  if (tab === 'feed') return 'browser';
  return tab;
}

function isLocalAddress(targetUrl: string): boolean {
  try {
    const parsed = new URL(targetUrl);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '0.0.0.0' ||
      parsed.hostname === '::1'
    );
  } catch {
    return (
      targetUrl.includes('localhost') ||
      targetUrl.includes('127.0.0.1') ||
      targetUrl.includes('0.0.0.0')
    );
  }
}

interface BrowserViewProps {
  readonly isActive: boolean;
  readonly isDraggingShield: boolean;
}

const RealBrowserView: React.FC<BrowserViewProps> = ({ isActive, isDraggingShield }) => {
  const t = useTranslator();
  const [url, setUrl] = useState('http://localhost:5173');
  const [activeUrl, setActiveUrl] = useState('http://localhost:5173');
  const [detectedServers, setDetectedServers] = useState<readonly DevServerCandidate[]>([]);
  const [isScanningServers, setIsScanningServers] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<readonly string[]>([]);
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const webviewRef = useRef<HTMLDivElement | null>(null);

  const scanDevServers = useCallback(async () => {
    setIsScanningServers(true);
    try {
      const servers = await desktopBridge.devServerList({
        ports: [3000, 4321, 5173, 5174, 8000, 8080],
      });
      setDetectedServers(servers);
      if (servers.length > 0) {
        const firstActive = servers.find((s) => s.status === 'active') ?? servers[0];
        if (firstActive) {
          setUrl(firstActive.url);
          setActiveUrl(firstActive.url);
        }
      }
    } catch {
      setDetectedServers([]);
    } finally {
      setIsScanningServers(false);
    }
  }, []);

  useEffect(() => {
    if (isActive) {
      void scanDevServers();
    }
  }, [isActive, scanDevServers]);

  const isLocal = isLocalAddress(activeUrl);

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    let target = url.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) {
      target = `http://${target}`;
    }
    setUrl(target);
    setActiveUrl(target);
    setConsoleLogs((prev) => [...prev, `[Navigated] ${target}`]);
  };

  const handleReload = () => {
    setActiveUrl((prev) => `${prev.split('#')[0]}`);
    setConsoleLogs((prev) => [...prev, `[Reload] ${activeUrl}`]);
  };

  if (!isActive) return null;

  return (
    <div className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden relative">
      {/* Navigation URL Bar */}
      <div className="h-8 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 text-zv-muted">
          <button
            type="button"
            onClick={() => handleReload()}
            className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
            title={t('action.reload')}
          >
            <IconRefresh size={12} />
          </button>
        </div>

        {/* URL Input Form */}
        <form onSubmit={handleNavigate} className="flex-1 h-6 bg-zv-canvas border border-zv-line rounded-md px-2 flex items-center justify-between text-zv-primary">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={tSafe(t, 'preview.emptyUrlHint', undefined, 'Enter a URL or start a dev server to preview')}
            className="w-full bg-transparent border-0 outline-none font-mono text-[11px] text-zv-secondary placeholder-zv-muted"
          />
          <a
            href={activeUrl}
            target="_blank"
            rel="noreferrer"
            className="text-zv-muted hover:text-zv-primary p-0.5 ml-1 shrink-0"
            title={t('workspace.openInExternalBrowser')}
          >
            <IconExternalLink size={11} />
          </a>
        </form>

        {/* Dev Server Status / Scan Indicator */}
        <button
          type="button"
          onClick={scanDevServers}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
          title="Scan local dev server ports"
        >
          <IconServer size={11} className={isScanningServers ? 'animate-spin' : ''} />
          <span>
            {detectedServers.length > 0
              ? `${detectedServers.length} local`
              : tSafe(t, 'preview.noDevServer', undefined, 'No server')}
          </span>
        </button>

        {/* Console drawer toggle */}
        <button
          type="button"
          onClick={() => setIsConsoleOpen(!isConsoleOpen)}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] border transition-colors cursor-pointer shrink-0 ${
            isConsoleOpen
              ? 'bg-zv-raised text-zv-primary border-zv-line'
              : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
          }`}
          title="Toggle browser console drawer"
        >
          <IconTerminal size={11} />
          <span>Console</span>
        </button>
      </div>

      {/* Dev Server Picker Strip if active servers detected */}
      {detectedServers.length > 0 && (
        <div className="h-6 px-2.5 bg-zv-sunken/60 border-b border-zv-line flex items-center gap-2 overflow-x-auto scrollbar-none text-[10.5px] font-mono shrink-0">
          <span className="text-zv-muted shrink-0">Local servers:</span>
          {detectedServers.map((s) => (
            <button
              key={s.port}
              type="button"
              onClick={() => {
                setUrl(s.url);
                setActiveUrl(s.url);
              }}
              className={`px-1.5 py-0.2 rounded border transition-colors cursor-pointer shrink-0 ${
                activeUrl === s.url
                  ? 'bg-zv-raised text-zv-accent border-zv-line font-medium'
                  : 'bg-transparent text-zv-secondary border-zv-line/40 hover:bg-zv-hover'
              }`}
            >
              :{s.port}
            </button>
          ))}
        </div>
      )}

      {/* Viewport Frame with Pointer Drag Shield */}
      <div className="flex-1 bg-zv-canvas relative overflow-hidden flex flex-col">
        {isDraggingShield && (
          <div
            data-testid="browser-pointer-drag-shield"
            className="absolute inset-0 z-50 bg-transparent select-none cursor-col-resize pointer-events-auto"
          />
        )}

        {desktopBridge.isElectron ? (
          React.createElement('webview', {
            ref: webviewRef,
            src: activeUrl,
            style: { width: '100%', height: '100%', border: 'none' },
            allowpopups: 'true',
          })
        ) : (
          <iframe
            src={activeUrl}
            title="Dev Preview"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            className="w-full h-full border-none bg-zv-canvas"
          />
        )}
      </div>

      {/* Console drawer */}
      {isConsoleOpen && (
        <div className="h-32 border-t border-zv-line bg-zv-code flex flex-col overflow-hidden text-[11px] font-mono shrink-0">
          <div className="h-6 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0">
            <span className="font-semibold text-zv-primary">Local Console Log</span>
            <span className="text-[10px] text-zv-muted">
              {isLocal
                ? 'Attached to localhost'
                : tSafe(t, 'preview.localOnlyConsole', undefined, 'Console capture attaches only to localhost previews')}
            </span>
          </div>
          <div className="flex-1 p-2 overflow-y-auto space-y-1 text-zv-secondary scrollbar-thin">
            {!isLocal ? (
              <div className="text-zv-muted italic p-2 text-center">
                {tSafe(t, 'preview.localOnlyConsole', undefined, 'Console capture attaches only to localhost previews')}
              </div>
            ) : consoleLogs.length === 0 ? (
              <div className="text-zv-muted italic p-2">Ready. Listening on {activeUrl}...</div>
            ) : (
              consoleLogs.map((log, idx) => <div key={idx}>{log}</div>)
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({
  activeTab = 'files',
  stackedTab = null,
  onTabChange,
  onStackedTabChange,
  onClose,
  onToggleSplit,
  onToggleExpand,
  isMaximized = false,
  isDraggingParent = false,
}) => {
  const t = useTranslator();
  const [currentPrimaryTab, setCurrentPrimaryTab] = useState<RightRailTab>(activeTab);
  const [currentSecondaryTab, setCurrentSecondaryTab] = useState<RightRailTab | null>(stackedTab);
  const [isPanesDropdownOpen, setIsPanesDropdownOpen] = useState(false);
  const [verticalSplitRatio, setVerticalSplitRatio] = useState<number>(50);
  const [isDraggingVerticalSplit, setIsDraggingVerticalSplit] = useState(false);

  const activeRailWidgetId = useStore($activeRailWidgetId);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCurrentPrimaryTab(activeTab);
  }, [activeTab]);

  useEffect(() => {
    setCurrentSecondaryTab(stackedTab);
  }, [stackedTab]);

  useEffect(() => {
    return onOpenWidgetInRail(() => {
      setPrimary('widget');
    });
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsPanesDropdownOpen(false);
      }
    };
    if (isPanesDropdownOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isPanesDropdownOpen]);

  const setPrimary = (tab: RightRailTab) => {
    setCurrentPrimaryTab(tab);
    onTabChange?.(tab);
  };

  const setSecondary = (tab: RightRailTab | null) => {
    setCurrentSecondaryTab(tab);
    onStackedTabChange?.(tab);
  };

  const normalizedPrimary = normalizeTab(currentPrimaryTab);
  const normalizedSecondary = currentSecondaryTab ? normalizeTab(currentSecondaryTab) : null;
  const isStacked = normalizedSecondary !== null;

  // Handle vertical splitter dragging between 2 stacked panes
  const handleVerticalSplitterMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingVerticalSplit(true);
    const startY = e.clientY;
    const startRatio = verticalSplitRatio;
    const containerHeight = containerRef.current?.clientHeight || 600;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const deltaY = moveEvt.clientY - startY;
      const deltaRatio = (deltaY / containerHeight) * 100;
      const nextRatio = Math.min(Math.max(startRatio + deltaRatio, 20), 80);
      setVerticalSplitRatio(nextRatio);
    };

    const onMouseUp = () => {
      setIsDraggingVerticalSplit(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const isDraggingAnyShield = isDraggingParent || isDraggingVerticalSplit;

  const renderPaneContent = (tab: 'browser' | 'files' | 'changes' | 'terminal' | 'studio' | 'session' | 'widget') => {
    switch (tab) {
      case 'files':
        return (
          <FilesPane
            onOpenFileInStudio={(filePath) => {
              openFileInStudio(filePath);
              setPrimary('studio');
            }}
          />
        );
      case 'changes':
        return <ChangesPane />;
      case 'browser':
        return <RealBrowserView isActive={true} isDraggingShield={isDraggingAnyShield} />;
      case 'terminal':
        return <TerminalPane isVisible={true} />;
      case 'studio':
        return <ZavorthStudioPane />;
      case 'session':
        return <SessionDetailsCard onOpenStudio={() => setPrimary('studio')} />;
      case 'widget':
        return (
          <div className="flex-1 h-full overflow-hidden p-3 bg-zv-canvas">
            {activeRailWidgetId ? (
              <DesktopPrismWidgetHost widgetId={activeRailWidgetId} fullView={true} />
            ) : (
              <div className="h-full flex items-center justify-center text-zv-muted text-[12px]">
                No living surface selected
              </div>
            )}
          </div>
        );
    }
  };

  // Determine if terminal should be rendered in persistent slot
  const isTerminalPrimary = normalizedPrimary === 'terminal';
  const isTerminalSecondary = normalizedSecondary === 'terminal';
  const isTerminalMounted = isTerminalPrimary || isTerminalSecondary;

  return (
    <div
      ref={containerRef}
      className="h-full flex flex-col bg-zv-canvas select-none text-[12px] overflow-hidden relative"
    >
      {/* Top Header Toolbar */}
      <div className="h-8 px-2 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0">
        {/* Left: 3 Clean Icon Buttons + Panes Dropdown */}
        <div className="flex items-center gap-1">
          {/* 1. Terminal Icon Button */}
          <button
            type="button"
            data-testid="right-rail-tab-terminal"
            onClick={() => setPrimary('terminal')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              normalizedPrimary === 'terminal'
                ? 'bg-zv-raised text-zv-primary border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary border border-transparent'
            }`}
            title={t('common.terminal')}
          >
            <IconTerminal2 size={13} className={normalizedPrimary === 'terminal' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span className="hidden sm:inline">{t('common.terminal')}</span>
          </button>

          {/* 2. Browser Icon Button */}
          <button
            type="button"
            data-testid="right-rail-tab-browser"
            onClick={() => setPrimary('browser')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              normalizedPrimary === 'browser'
                ? 'bg-zv-raised text-zv-primary border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary border border-transparent'
            }`}
            title="Browser"
          >
            <IconWorld size={13} className={normalizedPrimary === 'browser' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span className="hidden sm:inline">Browser</span>
          </button>

          {/* 3. Files Icon Button */}
          <button
            type="button"
            data-testid="right-rail-tab-files"
            onClick={() => setPrimary('files')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              normalizedPrimary === 'files'
                ? 'bg-zv-raised text-zv-primary border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary border border-transparent'
            }`}
            title={t('common.files')}
          >
            <IconFolder size={13} className={normalizedPrimary === 'files' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span className="hidden sm:inline">{t('common.files')}</span>
          </button>

          {/* 4. Panes Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              data-testid="right-rail-panes-dropdown"
              onClick={() => setIsPanesDropdownOpen(!isPanesDropdownOpen)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                normalizedPrimary === 'changes' ||
                normalizedPrimary === 'session' ||
                normalizedPrimary === 'studio' ||
                normalizedPrimary === 'widget'
                  ? 'bg-zv-raised text-zv-primary border-zv-line'
                  : 'bg-transparent text-zv-secondary border-transparent hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <span>{tSafe(t, 'rightRail.panes', undefined, 'Panes')}</span>
              <IconChevronDown size={11} className="text-zv-muted" />
            </button>

            {isPanesDropdownOpen && (
              <div className="absolute left-0 top-9 z-50 flex w-40 flex-col rounded-lg border border-zv-line bg-zv-overlay/90 backdrop-blur-md p-1 text-[11px] shadow-zv-md animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  onClick={() => {
                    setPrimary('changes');
                    setIsPanesDropdownOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    normalizedPrimary === 'changes' ? 'bg-zv-hover text-zv-primary' : 'text-zv-secondary hover:bg-zv-hover'
                  }`}
                >
                  <IconGitBranch size={12} className="text-zv-accent" />
                  <span>Changes</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPrimary('session');
                    setIsPanesDropdownOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    normalizedPrimary === 'session' ? 'bg-zv-hover text-zv-primary' : 'text-zv-secondary hover:bg-zv-hover'
                  }`}
                >
                  <IconLayoutSidebar size={12} className="text-zv-accent" />
                  <span>{t('common.session')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPrimary('studio');
                    setIsPanesDropdownOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    normalizedPrimary === 'studio' ? 'bg-zv-hover text-zv-primary' : 'text-zv-secondary hover:bg-zv-hover'
                  }`}
                >
                  <IconCode size={12} className="text-zv-accent" />
                  <span>{t('common.studio')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPrimary('widget');
                    setIsPanesDropdownOpen(false);
                  }}
                  className={`flex items-center gap-2 rounded px-2 py-1.5 text-left transition-colors cursor-pointer ${
                    normalizedPrimary === 'widget' ? 'bg-zv-hover text-zv-primary' : 'text-zv-secondary hover:bg-zv-hover'
                  }`}
                >
                  <IconPuzzle size={12} className="text-zv-accent" />
                  <span>{tSafe(t, 'rightRail.watches', undefined, 'Watches')}</span>
                </button>

                <div className="h-px bg-zv-line my-1" />

                {/* 2-Pane Stack Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    if (isStacked) {
                      setSecondary(null);
                    } else {
                      setSecondary(normalizedPrimary === 'terminal' ? 'files' : 'terminal');
                    }
                    setIsPanesDropdownOpen(false);
                  }}
                  className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-zv-secondary hover:bg-zv-hover transition-colors cursor-pointer"
                >
                  <IconColumns size={12} className="text-zv-muted" />
                  <span>
                    {isStacked
                      ? tSafe(t, 'rightRail.closeSecondPane', undefined, 'Close stacked')
                      : tSafe(t, 'rightRail.stackSecondPane', undefined, 'Stack pane')}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Tab Controls */}
        <div className="flex items-center gap-0.5 text-zv-muted">
          {/* Options Dropdown */}
          <button
            type="button"
            className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer border border-transparent hover:border-zv-line"
            title={tSafe(t, 'common.options', undefined, 'Options')}
          >
            <IconDots size={14} className="text-zv-secondary" />
          </button>

          {/* Close button with explicit X icon */}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer border border-transparent hover:border-zv-line"
              title={t('workspace.closePanel')}
            >
              <IconX size={14} className="text-zv-secondary" />
            </button>
          )}
        </div>
      </div>

      {/* Main Panes Container: Single Pane OR 2 Vertically Stacked Panes */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        {/* Pointer drag shield over whole pane when dragging parent panel width or vertical splitter */}
        {isDraggingAnyShield && (
          <div
            data-testid="right-rail-drag-shield"
            className="absolute inset-0 z-50 bg-transparent select-none pointer-events-auto"
          />
        )}

        {!isStacked ? (
          /* Single Pane Mode */
          <div className="flex-1 h-full flex flex-col min-h-0 overflow-hidden">
            {renderPaneContent(normalizedPrimary)}
          </div>
        ) : (
          /* 2 Vertically Stacked Panes Mode */
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
            {/* Top Stacked Pane */}
            <div
              style={{
                height: `${verticalSplitRatio}%`,
                transition: 'none',
              }}
              className="flex flex-col min-h-0 overflow-hidden border-b border-zv-line"
            >
              {renderPaneContent(normalizedPrimary)}
            </div>

            {/* Vertical Splitter Handle */}
            <div
              data-testid="right-rail-vertical-splitter"
              onMouseDown={handleVerticalSplitterMouseDown}
              style={{ transition: 'none' }}
              className="h-1.5 bg-zv-raised hover:bg-zv-accent-solid/60 active:bg-zv-accent-solid cursor-row-resize shrink-0 transition-none z-30"
              title="Drag to resize vertically stacked panes"
            />

            {/* Bottom Stacked Pane */}
            <div
              style={{
                height: `${100 - verticalSplitRatio}%`,
                transition: 'none',
              }}
              className="flex-1 flex flex-col min-h-0 overflow-hidden"
            >
              {/* Secondary Pane Header Bar */}
              <div className="h-6 px-2.5 bg-zv-raised/70 border-b border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted shrink-0">
                <span className="font-semibold text-zv-primary capitalize">
                  {normalizedSecondary}
                </span>
                <button
                  type="button"
                  onClick={() => setSecondary(null)}
                  className="p-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  title={tSafe(t, 'rightRail.closeSecondPane', undefined, 'Close stacked pane')}
                >
                  <IconX size={11} />
                </button>
              </div>

              {renderPaneContent(normalizedSecondary)}
            </div>
          </div>
        )}

        {/* Hidden persistent Terminal Slot when terminal is mounted but not currently active */}
        {!isTerminalMounted && (
          <div
            data-testid="persistent-terminal-slot"
            style={{ display: 'none' }}
            aria-hidden="true"
          >
            <TerminalPane isVisible={false} />
          </div>
        )}
      </div>

      {/* Main Panes Container: Single Pane OR 2 Vertically Stacked Panes */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        {/* Pointer drag shield over whole pane when dragging parent panel width or vertical splitter */}
        {isDraggingAnyShield && (
          <div
            data-testid="right-rail-drag-shield"
            className="absolute inset-0 z-50 bg-transparent select-none pointer-events-auto"
          />
        )}

        {!isStacked ? (
          /* Single Pane Mode */
          <div className="flex-1 h-full flex flex-col min-h-0 overflow-hidden">
            {renderPaneContent(normalizedPrimary)}
          </div>
        ) : (
          /* 2 Vertically Stacked Panes Mode */
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden">
            {/* Top Stacked Pane */}
            <div
              style={{
                height: `${verticalSplitRatio}%`,
                transition: 'none',
              }}
              className="flex flex-col min-h-0 overflow-hidden border-b border-zv-line"
            >
              {renderPaneContent(normalizedPrimary)}
            </div>

            {/* Vertical Splitter Handle */}
            <div
              data-testid="right-rail-vertical-splitter"
              onMouseDown={handleVerticalSplitterMouseDown}
              style={{ transition: 'none' }}
              className="h-1.5 bg-zv-raised hover:bg-zv-accent-solid/60 active:bg-zv-accent-solid cursor-row-resize shrink-0 transition-none z-30"
              title="Drag to resize vertically stacked panes"
            />

            {/* Bottom Stacked Pane */}
            <div
              style={{
                height: `${100 - verticalSplitRatio}%`,
                transition: 'none',
              }}
              className="flex-1 flex flex-col min-h-0 overflow-hidden"
            >
              {/* Secondary Pane Header Bar */}
              <div className="h-6 px-2.5 bg-zv-raised/70 border-b border-zv-line flex items-center justify-between text-[10.5px] text-zv-muted shrink-0">
                <span className="font-semibold text-zv-primary capitalize">
                  {normalizedSecondary}
                </span>
                <button
                  type="button"
                  onClick={() => setSecondary(null)}
                  className="p-0.5 rounded hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
                  title={tSafe(t, 'rightRail.closeSecondPane', undefined, 'Close stacked pane')}
                >
                  <IconX size={11} />
                </button>
              </div>

              {renderPaneContent(normalizedSecondary)}
            </div>
          </div>
        )}

        {/* Hidden persistent Terminal Slot when terminal is mounted but not currently active */}
        {!isTerminalMounted && (
          <div
            data-testid="persistent-terminal-slot"
            style={{ display: 'none' }}
            aria-hidden="true"
          >
            <TerminalPane isVisible={false} />
          </div>
        )}
      </div>
    </div>
  );
};
