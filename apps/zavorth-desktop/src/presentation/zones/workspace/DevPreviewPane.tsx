import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconWorld,
  IconTerminal2,
  IconCode,
  IconLayoutSidebar,
  IconRefresh,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconDots,
  IconFolder,
  IconGitBranch,
  IconPuzzle,
  IconServer,
  IconTerminal,
} from '@tabler/icons-react';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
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
  onToggleExpand,
  isMaximized = false,
  isDraggingParent = false,
}) => {
  const t = useTranslator();
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const optionsRef = useRef<HTMLDivElement | null>(null);
  const activeRailWidgetId = useStore($activeRailWidgetId);

  const normalizedTab = normalizeTab(activeTab);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target as Node)) {
        setIsOptionsMenuOpen(false);
      }
    };
    if (isOptionsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOptionsMenuOpen]);

  const getTabLabelAndIcon = () => {
    switch (normalizedTab) {
      case 'terminal':
        return { label: t('common.terminal'), icon: <IconTerminal2 size={13} className="text-zv-accent" /> };
      case 'files':
        return { label: t('common.files'), icon: <IconFolder size={13} className="text-zv-accent" /> };
      case 'browser':
        return { label: 'Browser', icon: <IconWorld size={13} className="text-zv-accent" /> };
      case 'changes':
        return { label: 'Changes', icon: <IconGitBranch size={13} className="text-zv-accent" /> };
      case 'session':
        return { label: t('common.session'), icon: <IconLayoutSidebar size={13} className="text-zv-accent" /> };
      case 'studio':
        return { label: t('common.studio'), icon: <IconCode size={13} className="text-zv-accent" /> };
      case 'widget':
        return { label: 'Surface', icon: <IconPuzzle size={13} className="text-zv-accent" /> };
    }
  };

  const { label, icon } = getTabLabelAndIcon();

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
    <div className="h-full flex flex-col bg-zv-canvas select-none text-[12px] overflow-hidden relative border-l border-zv-line">
      {/* Top Header Bar */}
      <div className="h-8 px-3 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 font-medium text-zv-primary">
          {icon}
          <span className="capitalize">{label}</span>
        </div>

        <div className="flex items-center gap-1 text-zv-secondary">
          {/* Options (3 dots) Dropdown */}
          <div className="relative" ref={optionsRef}>
            <button
              type="button"
              data-testid="right-panel-options-btn"
              onClick={() => setIsOptionsMenuOpen((prev) => !prev)}
              className="w-6 h-6 flex items-center justify-center rounded text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors"
              title="Panel options"
              aria-label="Panel options"
            >
              <IconDots size={14} />
            </button>

            {isOptionsMenuOpen && (
              <div className="absolute right-0 top-7 z-50 flex w-36 flex-col rounded-lg border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1 text-[11px] shadow-zv-md animate-in fade-in zoom-in-95 duration-100">
                {onToggleExpand && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleExpand();
                      setIsOptionsMenuOpen(false);
                    }}
                    className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
                  >
                    <IconArrowsMaximize size={12} />
                    <span>{isMaximized ? 'Restore width' : 'Maximize width'}</span>
                  </button>
                )}
                {onClose && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      setIsOptionsMenuOpen(false);
                    }}
                    className="flex items-center gap-2 rounded px-2 py-1.5 text-left text-zv-danger hover:bg-zv-danger-solid/10 cursor-pointer"
                  >
                    <IconX size={12} />
                    <span>{t('workspace.closePanel')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Explicit Close (X) button */}
          {onClose && (
            <button
              type="button"
              data-testid="right-panel-close-btn"
              onClick={onClose}
              className="w-6 h-6 flex items-center justify-center rounded text-zv-secondary hover:text-zv-danger hover:bg-zv-danger-solid/10 cursor-pointer transition-colors"
              title={`${t('workspace.closePanel')} (Ctrl+Shift+B)`}
              aria-label={t('workspace.closePanel')}
            >
              <IconX size={14} />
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
