import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconWorld,
  IconCode,
  IconLayoutSidebar,
  IconRefresh,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconFolder,
  IconGitBranch,
  IconPuzzle,
  IconServer,
  IconTerminal,
  IconLayoutRows,
  IconChevronDown,
  IconActivity,
} from '@tabler/icons-react';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
import { WatchesPane } from './WatchesPane';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { TerminalPane } from './TerminalPane';
import { $activeRailWidgetId } from '@/core/prism/widgetsStore';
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
  | 'watches'
  | 'widget';

type SafeKey = MessageKey | (string & Record<never, never>);

function tSafe(
  t: (key: MessageKey, values?: Record<string, string | number>) => string,
  key: SafeKey,
  values?: Record<string, string | number>,
  fallback?: string,
): string {
  try {
    const res = (t as unknown as (k: string, v?: Record<string, string | number>) => string)(key, values);
    if (!res || (res === key && fallback)) {
      return fallback ?? String(key);
    }
    return res;
  } catch {
    return fallback || (key as string);
  }
}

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
  readonly isStacked?: boolean;
  readonly isSecondaryPane?: boolean;
}

function normalizeTab(
  tab: RightRailTab,
): 'browser' | 'files' | 'changes' | 'terminal' | 'studio' | 'session' | 'watches' | 'widget' {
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
      <div className="h-8 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 text-zv-muted">
          <button
            type="button"
            onClick={handleReload}
            className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
            title={t('action.reload')}
          >
            <IconRefresh size={12} />
          </button>
        </div>

        <form onSubmit={handleNavigate} className="flex-1 h-6 bg-zv-canvas border border-zv-line rounded-md px-2 flex items-center justify-between text-zv-primary">
          <input
            type="text"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Enter URL or dev server preview..."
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

        <button
          type="button"
          onClick={scanDevServers}
          className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
          title="Scan local dev server ports"
        >
          <IconServer size={11} className={isScanningServers ? 'animate-spin' : ''} />
          <span>
            {detectedServers.length > 0 ? `${detectedServers.length} local` : 'No server'}
          </span>
        </button>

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

      <div className="flex-1 bg-zv-canvas relative overflow-hidden flex flex-col">
        {isDraggingShield && (
          <div
            data-testid="browser-pointer-drag-shield"
            className="absolute inset-0 z-50 bg-transparent select-none cursor-default pointer-events-auto"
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

      {isConsoleOpen && (
        <div className="h-32 border-t border-zv-line bg-zv-code flex flex-col overflow-hidden text-[11px] font-mono shrink-0">
          <div className="h-6 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0">
            <span className="font-semibold text-zv-primary">Local Console Log</span>
            <span className="text-[10px] text-zv-muted">
              {isLocal ? 'Attached to localhost' : 'Console capture attaches only to localhost previews'}
            </span>
          </div>
          <div className="flex-1 p-2 overflow-y-auto space-y-1 text-zv-secondary scrollbar-thin">
            {consoleLogs.length === 0 ? (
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
  activeTab = 'terminal',
  onTabChange,
  onClose,
  onToggleSplit,
  onToggleExpand,
  isMaximized = false,
  isDraggingParent = false,
  isStacked = false,
  isSecondaryPane = false,
}) => {
  const t = useTranslator();
  const activeRailWidgetId = useStore($activeRailWidgetId);
  const [isTabMenuOpen, setIsTabMenuOpen] = useState(false);
  const tabMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isTabMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (tabMenuRef.current && !tabMenuRef.current.contains(e.target as Node)) {
        setIsTabMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isTabMenuOpen]);

  const normalizedTab = normalizeTab(activeTab);

  const getTabLabelAndIcon = () => {
    switch (normalizedTab) {
      case 'terminal':
        return { label: t('common.terminal'), icon: <IconTerminal size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'files':
        return { label: t('common.files'), icon: <IconFolder size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'browser':
        return { label: 'Browser', icon: <IconWorld size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'changes':
        return { label: 'Changes', icon: <IconGitBranch size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'session':
        return { label: t('common.session'), icon: <IconLayoutSidebar size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'studio':
        return { label: t('common.studio'), icon: <IconCode size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'watches':
        return {
          label: tSafe(t, 'watches.tabLabel', undefined, 'Watches'),
          icon: <IconActivity size={14} stroke={1.4} className="text-zv-secondary" />,
        };
      case 'widget':
        return { label: 'Surface', icon: <IconPuzzle size={14} stroke={1.4} className="text-zv-secondary" /> };
    }
  };

  const { label, icon } = getTabLabelAndIcon();

  const availableTabs: readonly { readonly id: RightRailTab; readonly label: string; readonly icon: React.ReactNode }[] = [
    { id: 'terminal', label: t('common.terminal'), icon: <IconTerminal size={13} stroke={1.4} /> },
    { id: 'files', label: t('common.files'), icon: <IconFolder size={13} stroke={1.4} /> },
    { id: 'browser', label: 'Browser', icon: <IconWorld size={13} stroke={1.4} /> },
    { id: 'changes', label: 'Changes', icon: <IconGitBranch size={13} stroke={1.4} /> },
    { id: 'session', label: t('common.session'), icon: <IconLayoutSidebar size={13} stroke={1.4} /> },
    { id: 'studio', label: t('common.studio'), icon: <IconCode size={13} stroke={1.4} /> },
    {
      id: 'watches',
      label: tSafe(t, 'watches.tabLabel', undefined, 'Watches'),
      icon: <IconActivity size={13} stroke={1.4} />,
    },
    { id: 'widget', label: 'Surface', icon: <IconPuzzle size={13} stroke={1.4} /> },
  ];

  const renderContent = () => {
    switch (normalizedTab) {
      case 'files':
        return (
          <FilesPane
            onOpenFileInStudio={(filePath) => {
              openFileInStudio(filePath);
              onTabChange?.('studio');
            }}
            onSwitchTab={(tab) => onTabChange?.(tab)}
          />
        );
      case 'changes':
        return <ChangesPane />;
      case 'browser':
        return <RealBrowserView isActive={true} isDraggingShield={isDraggingParent} />;
      case 'terminal':
        return <TerminalPane isVisible={true} />;
      case 'studio':
        return <ZavorthStudioPane />;
      case 'session':
        return <SessionDetailsCard onOpenStudio={() => onTabChange?.('studio')} />;
      case 'watches':
        return <WatchesPane />;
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

  return (
    <div className="h-full flex flex-col bg-zv-canvas select-none text-[12px] overflow-hidden relative">
      {/* Minimalist Unified Top Header */}
      <div className="h-9 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0">
        <div className="relative flex items-center" ref={tabMenuRef}>
          <button
            type="button"
            data-testid={isSecondaryPane ? 'dev-preview-secondary-tab-btn' : 'dev-preview-tab-btn'}
            onClick={() => onTabChange && setIsTabMenuOpen((prev) => !prev)}
            className="flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-zv-hover font-medium text-zv-primary text-[12.5px] cursor-pointer transition-colors"
            title={t('workspace.switchPanelTab')}
          >
            {icon}
            <span className="capitalize">{label}</span>
            {onTabChange && <IconChevronDown size={11} className="text-zv-muted ml-0.5" />}
          </button>

          {isTabMenuOpen && onTabChange && (
            <div
              data-testid="dev-preview-tab-menu"
              className="absolute left-0 top-8 z-50 w-44 rounded-xl border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1 shadow-xl text-[11.5px] flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
            >
              {availableTabs.map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => {
                    onTabChange(tabItem.id);
                    setIsTabMenuOpen(false);
                  }}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    normalizedTab === tabItem.id
                      ? 'bg-zv-raised text-zv-primary font-medium'
                      : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
                  }`}
                >
                  <span className="shrink-0">{tabItem.icon}</span>
                  <span className="capitalize">{tabItem.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 text-zv-muted">
          {onToggleSplit && (
            <button
              type="button"
              data-testid="right-panel-toggle-split-btn"
              onClick={onToggleSplit}
              className={`w-6 h-6 flex items-center justify-center rounded-md hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors ${
                isStacked ? 'bg-zv-raised text-zv-primary' : ''
              }`}
              title={isStacked ? t('workspace.closeSplitPane') : t('workspace.splitPane')}
              aria-label={isStacked ? t('workspace.closeSplitPane') : t('workspace.splitPane')}
            >
              <IconLayoutRows size={13} stroke={1.5} />
            </button>
          )}

          {onToggleExpand && !isSecondaryPane && (
            <button
              type="button"
              onClick={onToggleExpand}
              className={`w-6 h-6 flex items-center justify-center rounded-md hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors ${
                isMaximized ? 'bg-zv-raised text-zv-primary' : ''
              }`}
              title={isMaximized ? t('action.minimize') : t('action.maximize')}
              aria-label={isMaximized ? t('action.minimize') : t('action.maximize')}
            >
              <IconArrowsMaximize size={13} stroke={1.5} />
            </button>
          )}

          {onClose && (
            <button
              type="button"
              data-testid={isSecondaryPane ? 'right-panel-secondary-close-btn' : 'right-panel-close-btn'}
              onClick={onClose}
              className="w-6 h-6 flex items-center justify-center rounded-md hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors"
              title={`${t('workspace.closePanel')} (Ctrl+Shift+B)`}
              aria-label={t('workspace.closePanel')}
            >
              <IconX size={14} stroke={1.5} />
            </button>
          )}
        </div>
      </div>

      {/* Pane Content */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        {renderContent()}
      </div>
    </div>
  );
};
