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
  IconTrash,
  IconFileDiff,
  IconDeviceDesktop,
  IconUsers,
} from '@tabler/icons-react';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
import { WatchesPane } from './WatchesPane';
import { $watchesList } from '@/core/watches/watchesStore';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { TerminalPane } from './TerminalPane';
import { MarginaliaPane } from './MarginaliaPane';
import { $activeRailWidgetId, onOpenWidgetInRail } from '@/core/prism/widgetsStore';
import { DesktopPrismWidgetHost } from './prism/DesktopPrismWidgetHost';
import { ZavorthStudioPane } from '../studio/ZavorthStudioPane';
import { openFileInStudio } from '@/core/studio/StudioStore';
import { SessionDetailsCard } from './SessionDetailsCard';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  chatSessionIdStore,
  gatewaySessionsStore,
  sessionUsageTelemetryStore,
} from '@/core/gateway/GatewayStores';
import { statusStackGroupsStore } from '@/core/shell/LayoutBus';
import { readScopedSetting } from '@/core/settings/ScopedSettingsStore';
import {
  loadSystemInfo,
  systemInfoStatusStore,
  systemInfoStore,
} from '@/core/settings/SettingsBus';
import {
  isLoadingDiffStore,
  loadWorkspaceDiff,
  workspaceDiffErrorStore,
  workspaceDiffStore,
  workspaceDiffUnavailableStore,
} from '@/core/workspace/WorkspaceFilesBus';
import {
  IPC_CHANNELS,
  type DevServerCandidate,
  type OpenExternalResult,
} from '../../../../electron/bridge/IpcContracts';

export type RightRailTab =
  | 'feed'
  | 'browser'
  | 'files'
  | 'changes'
  | 'terminal'
  | 'marginalia'
  | 'studio'
  | 'session'
  | 'watches'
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
  readonly isStacked?: boolean;
  readonly isSecondaryPane?: boolean;
}

function normalizeTab(
  tab: RightRailTab,
): 'browser' | 'files' | 'changes' | 'terminal' | 'marginalia' | 'studio' | 'session' | 'watches' | 'widget' {
  if (tab === 'feed') return 'browser';
  return tab;
}

function isPrivateUrlHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return false;
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }
  const parts = lower.split('.').map((part) => Number(part));
  if (parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

function validatedExternalUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) {
      return null;
    }
    const allowPrivate = readScopedSetting('browser.allow_private_urls', true, { scope: 'global' });
    if (!allowPrivate && isPrivateUrlHost(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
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

type BrowserConsoleLevel = 'info' | 'warn' | 'error';

interface BrowserConsoleEntry {
  readonly id: string;
  readonly level: BrowserConsoleLevel;
  readonly message: string;
  readonly source?: string;
  readonly line?: number;
}

interface WebviewConsoleMessageEvent extends Event {
  readonly level: number;
  readonly message: string;
  readonly line: number;
  readonly sourceId: string;
}

interface WebviewDidFailLoadEvent extends Event {
  readonly errorCode: number;
  readonly errorDescription: string;
  readonly validatedURL: string;
  readonly isMainFrame?: boolean;
}

interface ElectronWebviewElement extends HTMLElement {
  src: string;
  reload?: () => void;
}

const MAX_BROWSER_CONSOLE_LOGS = 200;

function mapWebviewConsoleLevel(level: number): BrowserConsoleLevel {
  if (level >= 3) return 'error';
  if (level === 2) return 'warn';
  return 'info';
}

function formatConsoleSource(sourceId: string | undefined): string | undefined {
  if (!sourceId) return undefined;
  try {
    const parsed = new URL(sourceId);
    const segment = parsed.pathname.split('/').filter(Boolean).pop();
    return segment || parsed.pathname || sourceId;
  } catch {
    return sourceId.split('/').pop() || sourceId;
  }
}

interface BrowserViewProps {
  readonly isActive: boolean;
  readonly isDraggingShield: boolean;
}

const RealBrowserView: React.FC<BrowserViewProps> = ({ isActive, isDraggingShield }) => {
  const t = useTranslator();
  const [url, setUrl] = useState('');
  const [activeUrl, setActiveUrl] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [detectedServers, setDetectedServers] = useState<readonly DevServerCandidate[]>([]);
  const [isScanningServers, setIsScanningServers] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<readonly BrowserConsoleEntry[]>([]);
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);
  const [externalError, setExternalError] = useState<MessageKey | null>(null);
  const [isOpeningExternal, setIsOpeningExternal] = useState(false);
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const logSeqRef = useRef(0);

  const appendConsoleLog = useCallback(
    (entry: Omit<BrowserConsoleEntry, 'id'>) => {
      logSeqRef.current += 1;
      const nextEntry: BrowserConsoleEntry = {
        ...entry,
        id: `log-${logSeqRef.current}`,
      };
      setConsoleLogs((prev) => [...prev.slice(-(MAX_BROWSER_CONSOLE_LOGS - 1)), nextEntry]);
    },
    [],
  );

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

  useEffect(() => {
    if (!isActive || !desktopBridge.isElectron) return;
    const webview = webviewRef.current;
    if (!webview) return;

    const handleConsoleMessage: EventListener = (rawEvent) => {
      const event = rawEvent as WebviewConsoleMessageEvent;
      if (typeof event.message !== 'string') return;
      appendConsoleLog({
        level: mapWebviewConsoleLevel(typeof event.level === 'number' ? event.level : 1),
        message: event.message,
        source: event.sourceId || undefined,
        line: typeof event.line === 'number' && event.line > 0 ? event.line : undefined,
      });
    };

    const handleDidFailLoad: EventListener = (rawEvent) => {
      const event = rawEvent as WebviewDidFailLoadEvent;
      // Ignore ERR_ABORTED (-3) triggered by normal navigation cancellation/redirects.
      if (event.errorCode === -3) return;
      const targetUrl = event.validatedURL || activeUrl;
      const desc = event.errorDescription || 'Failed to load URL';
      appendConsoleLog({
        level: 'error',
        message: `Load failed (${event.errorCode}): ${desc}`,
        source: targetUrl,
      });
    };

    webview.addEventListener('console-message', handleConsoleMessage);
    webview.addEventListener('did-fail-load', handleDidFailLoad);
    return () => {
      webview.removeEventListener('console-message', handleConsoleMessage);
      webview.removeEventListener('did-fail-load', handleDidFailLoad);
    };
  }, [isActive, activeUrl, appendConsoleLog]);

  const isLocal = isLocalAddress(activeUrl);
  const errorCount = consoleLogs.filter((entry) => entry.level === 'error').length;
  const warnCount = consoleLogs.filter((entry) => entry.level === 'warn').length;
  const issueCount = errorCount + warnCount;

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    let target = url.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) {
      target = `http://${target}`;
    }
    setUrl(target);
    setActiveUrl(target);
    appendConsoleLog({
      level: 'info',
      message: `Navigated to ${target}`,
      source: target,
    });
  };

  const handleReload = () => {
    if (desktopBridge.isElectron && webviewRef.current?.reload) {
      webviewRef.current.reload();
    } else {
      setReloadNonce((prev) => prev + 1);
    }
    appendConsoleLog({
      level: 'info',
      message: `Reloaded ${activeUrl}`,
      source: activeUrl,
    });
  };

  const handleOpenExternal = async (): Promise<void> => {
    if (!url.trim()) {
      setExternalError('surface.error.resultUrlRequired');
      return;
    }
    const validatedUrl = validatedExternalUrl(url);
    if (!validatedUrl) {
      setExternalError('surface.error.resultUrlInvalid');
      return;
    }

    setIsOpeningExternal(true);
    setExternalError(null);
    try {
      const result = await desktopBridge.sendIpc<OpenExternalResult>(
        IPC_CHANNELS.SYSTEM_OPEN_EXTERNAL,
        { url: validatedUrl },
      );
      setExternalError(
        result?.ok
          ? null
          : result?.error === 'invalid_url'
            ? 'surface.error.resultUrlInvalid'
            : 'surface.error.resultOpenFailed',
      );
    } catch (error) {
      console.error('[DevPreviewPane] Failed to open external URL:', error);
      setExternalError('surface.error.resultOpenFailed');
    } finally {
      setIsOpeningExternal(false);
    }
  };

  if (!isActive) return null;

  return (
    <div className="flex-1 flex flex-col h-full bg-zv-canvas overflow-hidden relative">
      <div className="h-8 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-0.5 text-zv-muted">
          {activeUrl && (
            <button
              type="button"
              onClick={handleReload}
              className="p-1 hover:text-zv-primary rounded transition-colors cursor-pointer"
              title={t('action.reload')}
            >
              <IconRefresh size={12} />
            </button>
          )}
        </div>

        <form onSubmit={handleNavigate} className="flex-1 h-6 bg-zv-canvas border border-zv-line rounded-md px-2 flex items-center justify-between text-zv-primary">
          <input
            type="text"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setExternalError(null);
            }}
            aria-label="URL"
            data-testid="browser-url-input"
            placeholder="Enter URL or dev server preview..."
            className="w-full bg-transparent border-0 outline-none font-mono text-[11px] text-zv-secondary placeholder-zv-muted"
          />
          <button
            type="button"
            onClick={() => void handleOpenExternal()}
            disabled={isOpeningExternal}
            data-testid="browser-open-external"
            className="text-zv-muted hover:text-zv-primary p-0.5 ml-1 shrink-0 disabled:opacity-50"
            title={t('workspace.openInExternalBrowser')}
          >
            <IconExternalLink size={11} />
          </button>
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
          data-testid="browser-console-toggle-btn"
          onClick={() => setIsConsoleOpen(!isConsoleOpen)}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] border transition-colors cursor-pointer shrink-0 ${
            isConsoleOpen
              ? 'bg-zv-raised text-zv-primary border-zv-line'
              : 'bg-transparent text-zv-muted border-transparent hover:bg-zv-hover hover:text-zv-primary'
          }`}
          title={t('preview.toggleConsole')}
        >
          <IconTerminal size={11} />
          <span>{t('preview.console')}</span>
          {issueCount > 0 && (
            <span
              data-testid="browser-console-badge"
              className={`px-1 rounded-full text-[9.5px] font-mono leading-tight ${
                errorCount > 0
                  ? 'bg-zv-danger-soft text-zv-danger border border-zv-line-danger'
                  : 'bg-zv-warning-soft text-zv-warning border border-zv-line-warning'
              }`}
            >
              {issueCount}
            </span>
          )}
        </button>
      </div>

      {externalError && (
        <div
          role="alert"
          data-testid="browser-external-error"
          className="px-3 py-1.5 text-[11px] text-zv-danger border-b border-zv-line"
        >
          {t(externalError)}
        </div>
      )}

      <div className="flex-1 bg-zv-canvas relative overflow-hidden flex flex-col">
        {isDraggingShield && (
          <div
            data-testid="browser-pointer-drag-shield"
            className="absolute inset-0 z-50 bg-transparent select-none cursor-default pointer-events-auto"
          />
        )}

        {activeUrl ? (
          desktopBridge.isElectron ? (
            React.createElement('webview', {
              ref: webviewRef,
              src: activeUrl,
              style: { width: '100%', height: '100%', border: 'none' },
              allowpopups: 'true',
            })
          ) : (
            <iframe
              key={reloadNonce}
              src={activeUrl}
              title="Dev Preview"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              className="w-full h-full border-none bg-zv-canvas"
            />
          )
        ) : (
          <div
            data-testid="browser-preview-unavailable"
            className="flex-1 bg-zv-code flex flex-col items-center justify-center gap-2 text-zv-muted"
          >
            <IconWorld size={22} />
            <span>{t('preview.emptyUrlHint')}</span>
            <span className="text-[11px]">{t('statusbar.state.unavailable')}</span>
          </div>
        )}
      </div>

      {isConsoleOpen && (
        <div
          data-testid="browser-console-drawer"
          className="h-36 border-t border-zv-line bg-zv-code flex flex-col overflow-hidden text-[11px] font-mono shrink-0"
        >
          <div className="h-6 px-2.5 bg-zv-canvas border-b border-zv-line flex items-center justify-between text-zv-muted shrink-0 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold text-zv-primary font-sans text-[10.5px]">
                {t('preview.console')}
              </span>
              {errorCount > 0 && (
                <span className="text-[10px] text-zv-danger">
                  {errorCount} err
                </span>
              )}
              {warnCount > 0 && (
                <span className="text-[10px] text-zv-warning">
                  {warnCount} warn
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[10px] text-zv-muted font-sans truncate max-w-[200px]">
                {isLocal
                  ? t('preview.attachedLocal')
                  : t('preview.localOnlyConsole')}
              </span>
              <button
                type="button"
                data-testid="browser-console-clear-btn"
                onClick={() => setConsoleLogs([])}
                disabled={consoleLogs.length === 0}
                className="p-0.5 rounded text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
                title={t('preview.clearConsole')}
                aria-label={t('preview.clearConsole')}
              >
                <IconTrash size={11} />
              </button>
            </div>
          </div>
          <div className="flex-1 p-1.5 overflow-y-auto space-y-0.5 text-zv-secondary scrollbar-thin select-text">
            {consoleLogs.length === 0 ? (
              <div className="text-zv-muted italic p-2">Ready. Listening on {activeUrl}...</div>
            ) : (
              consoleLogs.map((entry) => {
                const shortSource = formatConsoleSource(entry.source);
                const locationText = shortSource
                  ? `${shortSource}${entry.line ? `:${entry.line}` : ''}`
                  : entry.line
                  ? `:${entry.line}`
                  : '';

                return (
                  <div
                    key={entry.id}
                    className={`flex items-start justify-between gap-2 px-1.5 py-0.5 rounded ${
                      entry.level === 'error'
                        ? 'bg-zv-danger-soft text-zv-danger'
                        : entry.level === 'warn'
                        ? 'bg-zv-warning-soft text-zv-warning'
                        : 'hover:bg-zv-hover/50 text-zv-secondary'
                    }`}
                  >
                    <div className="flex items-start gap-1.5 min-w-0 flex-1">
                      <span
                        className={`uppercase text-[9px] font-semibold px-1 py-0.25 rounded shrink-0 mt-0.5 ${
                          entry.level === 'error'
                            ? 'bg-zv-danger-solid/20 text-zv-danger'
                            : entry.level === 'warn'
                            ? 'bg-zv-warning-solid/20 text-zv-warning'
                            : 'bg-zv-sunken text-zv-muted'
                        }`}
                      >
                        {entry.level}
                      </span>
                      <span className="break-words whitespace-pre-wrap min-w-0 flex-1">
                        {entry.message}
                      </span>
                    </div>
                    {locationText && (
                      <span
                        className="text-[10px] text-zv-muted shrink-0 truncate max-w-[120px]"
                        title={
                          entry.source
                            ? `${entry.source}${entry.line ? `:${entry.line}` : ''}`
                            : locationText
                        }
                      >
                        {locationText}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface SessionTelemetryPanelProps {
  readonly onOpenChanges: () => void;
}

const SessionTelemetryPanel: React.FC<SessionTelemetryPanelProps> = ({ onOpenChanges }) => {
  const t = useTranslator();
  const chatSessionId = useStore(chatSessionIdStore);
  const gatewaySessions = useStore(gatewaySessionsStore);
  const systemInfo = useStore(systemInfoStore);
  const systemInfoStatus = useStore(systemInfoStatusStore);
  const diff = useStore(workspaceDiffStore);
  const diffError = useStore(workspaceDiffErrorStore);
  const diffUnavailable = useStore(workspaceDiffUnavailableStore);
  const isLoadingDiff = useStore(isLoadingDiffStore);
  const usage = useStore(sessionUsageTelemetryStore);
  const statusStackGroups = useStore(statusStackGroupsStore);
  const sessionWorkspace =
    gatewaySessions.find((session) => session.id === chatSessionId)?.workspace?.trim() || null;
  const subagentGroup = statusStackGroups.find((group) => group.kind === 'subagents');
  const subagents = subagentGroup?.items ?? [];
  const completedSubagents = subagents.filter((item) => item.status === 'done').length;
  const hasAuthoritativeDiff = Boolean(
    sessionWorkspace && diff && !diffError && !diffUnavailable && !isLoadingDiff,
  );

  useEffect(() => {
    if (desktopBridge.isElectron) void loadSystemInfo();
  }, []);

  useEffect(() => {
    if (sessionWorkspace && desktopBridge.isElectron) {
      void loadWorkspaceDiff(sessionWorkspace);
    }
  }, [sessionWorkspace]);

  return (
    <div className="p-3 flex flex-col gap-2.5" data-testid="session-telemetry-panel">
      <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
        <div className="font-medium text-zv-primary text-[12px]">{t('common.environment')}</div>
        <div className="flex items-center gap-2 text-zv-secondary text-[11.5px]">
          <IconDeviceDesktop size={13} className="text-zv-muted shrink-0" />
          <span>{t('common.thisComputer')}</span>
          <span data-testid="session-system-info" className="text-zv-muted">
            {systemInfo
              ? `${systemInfo.platform} · ${systemInfo.architecture}`
              : systemInfoStatus === 'loading'
                ? t('common.loading')
                : t('statusbar.state.unavailable')}
          </span>
        </div>
        <div className="flex items-center gap-2 text-zv-secondary text-[11.5px] truncate">
          <IconFolder size={13} className="text-zv-muted shrink-0" />
          <span data-testid="session-workspace" className="truncate">
            {sessionWorkspace ?? t('statusbar.state.unavailable')}
          </span>
        </div>
        <div className="flex items-center gap-2 text-zv-secondary text-[11.5px]">
          <IconGitBranch size={13} className="text-zv-muted shrink-0" />
          <span data-testid="session-branch" className="font-mono text-[11px] text-zv-secondary">
            {hasAuthoritativeDiff && diff
              ? diff.branch
              : isLoadingDiff
                ? t('common.loading')
                : t('statusbar.state.unavailable')}
          </span>
        </div>
      </div>

      <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
        <div className="font-medium text-zv-primary text-[12px]">
          {t('workspace.changes.workingTree')}
        </div>
        <div className="flex items-center justify-between">
          <div data-testid="session-diff" className="flex items-center gap-2 text-[11.5px]">
            <IconFileDiff size={14} className="text-zv-muted" />
            {hasAuthoritativeDiff && diff ? (
              <>
                <span className="text-zv-success font-mono font-medium">+{diff.totalAdditions}</span>
                <span className="text-zv-danger font-mono font-medium">−{diff.totalDeletions}</span>
                <span className="text-zv-secondary">
                  {t('common.filesCount', { count: diff.files.length })}
                </span>
              </>
            ) : (
              <span className="text-zv-muted">
                {isLoadingDiff ? t('common.loading') : t('statusbar.state.unavailable')}
              </span>
            )}
          </div>
          <button
            type="button"
            data-testid="session-review-changes"
            onClick={onOpenChanges}
            className="px-2.5 py-0.5 rounded-md border border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-primary text-[11px] font-medium transition-colors cursor-pointer"
          >
            {t('common.review')}
          </button>
        </div>
      </div>

      <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2 bg-zv-canvas">
        <div className="font-medium text-zv-primary text-[12px]">{t('common.usage')}</div>
        <div data-testid="session-usage" className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-[11px]">
          {usage ? (
            <>
              <div className="flex justify-between items-baseline">
                <span className="text-zv-muted">{t('common.tokenCount')}</span>
                <span className="font-mono text-zv-primary tabular-nums">
                  {usage.totalTokens.toLocaleString(t.locale)}
                </span>
              </div>
              {usage.tokensPerSecond !== null && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">{t('common.speed')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">
                    {t('common.tokensPerSecond', { value: usage.tokensPerSecond })}
                  </span>
                </div>
              )}
              {usage.cacheHitRate !== null && (
                <div className="flex justify-between items-baseline">
                  <span className="text-zv-muted">{t('common.cacheHit')}</span>
                  <span className="font-mono text-zv-primary tabular-nums">{usage.cacheHitRate}%</span>
                </div>
              )}
            </>
          ) : (
            <span className="text-zv-muted col-span-2">{t('statusbar.state.unavailable')}</span>
          )}
        </div>
      </div>

      <div className="border border-zv-line rounded-xl p-3 flex flex-col gap-2.5 bg-zv-canvas">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-medium text-zv-primary text-[12px]">
            <IconUsers size={13} className="text-zv-accent" />
            <span>{t('chat.statusStack.subagents')}</span>
          </div>
          {subagents.length > 0 && (
            <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-zv-raised text-zv-secondary border border-zv-line">
              {t('common.subagentsDone', { count: completedSubagents })}
            </span>
          )}
        </div>
        <div data-testid="session-subagents" className="flex flex-col gap-1.5">
          {subagents.length === 0 ? (
            <span className="text-zv-muted text-[11px]">{t('common.empty')}</span>
          ) : (
            subagents.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between py-1 px-2 rounded-lg bg-zv-raised/60 border border-zv-line text-[11px]"
              >
                <span className="font-medium text-zv-primary">{item.label}</span>
                <span className="text-[10px] font-mono text-zv-secondary">
                  {item.status === 'done'
                    ? t('status.done')
                    : item.status === 'error'
                      ? t('common.error')
                      : item.status === 'pending'
                        ? t('status.loading')
                        : item.status === 'running'
                          ? t('status.working')
                          : t('statusbar.state.unavailable')}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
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
  const watches = useStore($watchesList);
  const [isTabMenuOpen, setIsTabMenuOpen] = useState(false);
  const tabMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return onOpenWidgetInRail(() => {
      onTabChange?.('widget');
    });
  }, [onTabChange]);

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
  const showWatchesTab = watches.length > 0 || normalizedTab === 'watches';

  const getTabLabelAndIcon = () => {
    switch (normalizedTab) {
      case 'terminal':
        return { label: t('common.terminal'), icon: <IconTerminal size={14} stroke={1.4} className="text-zv-secondary" /> };
      case 'marginalia':
        return { label: t('studio.marginalia.title'), icon: <IconFileDiff size={14} stroke={1.4} className="text-zv-secondary" /> };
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
          label: t('watches.tabLabel'),
          icon: <IconActivity size={14} stroke={1.4} className="text-zv-secondary" />,
        };
      case 'widget':
        return { label: 'Surface', icon: <IconPuzzle size={14} stroke={1.4} className="text-zv-secondary" /> };
    }
  };

  const { label, icon } = getTabLabelAndIcon();

  const availableTabs: readonly { readonly id: RightRailTab; readonly label: string; readonly icon: React.ReactNode }[] = [
    { id: 'terminal', label: t('common.terminal'), icon: <IconTerminal size={13} stroke={1.4} /> },
    { id: 'marginalia', label: t('studio.marginalia.title'), icon: <IconFileDiff size={13} stroke={1.4} /> },
    { id: 'files', label: t('common.files'), icon: <IconFolder size={13} stroke={1.4} /> },
    { id: 'browser', label: 'Browser', icon: <IconWorld size={13} stroke={1.4} /> },
    { id: 'changes', label: 'Changes', icon: <IconGitBranch size={13} stroke={1.4} /> },
    { id: 'session', label: t('common.session'), icon: <IconLayoutSidebar size={13} stroke={1.4} /> },
    { id: 'studio', label: t('common.studio'), icon: <IconCode size={13} stroke={1.4} /> },
    ...(showWatchesTab
      ? [
          {
            id: 'watches' as const,
            label: t('watches.tabLabel'),
            icon: <IconActivity size={13} stroke={1.4} />,
          },
        ]
      : []),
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
      case 'marginalia':
        return <MarginaliaPane />;
      case 'studio':
        return <ZavorthStudioPane />;
      case 'session':
        return (
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-none">
            <SessionDetailsCard onOpenStudio={() => onTabChange?.('studio')} />
            <SessionTelemetryPanel onOpenChanges={() => onTabChange?.('changes')} />
          </div>
        );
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
