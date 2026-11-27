import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconWorld,
  IconTerminal2,
  IconCode,
  IconLayoutSidebar,
  IconExternalLink,
  IconArrowsMaximize,
  IconX,
  IconLayoutColumns,
  IconFileDiff,
  IconDeviceDesktop,
  IconFolder,
  IconGitBranch,
  IconPuzzle,
  IconUsers,
} from '@tabler/icons-react';
import { FilesPane } from './FilesPane';
import { ChangesPane } from './ChangesPane';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  chatSessionIdStore,
  gatewaySessionsStore,
  sessionUsageTelemetryStore,
} from '@/core/gateway/GatewayStores';
import { statusStackGroupsStore } from '@/core/shell/LayoutBus';
import {
  readScopedSetting,
} from '@/core/settings/ScopedSettingsStore';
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
  type OpenExternalResult,
} from '../../../../electron/bridge/IpcContracts.js';
import { TerminalPane } from './TerminalPane';
import { MarginaliaPane } from './MarginaliaPane';
import { $activeRailWidgetId, onOpenWidgetInRail } from '@/core/prism/widgetsStore';
import { DesktopPrismWidgetHost } from './prism/DesktopPrismWidgetHost';
import { ZavorthStudioPane } from '../studio/ZavorthStudioPane';
import { openFileInStudio } from '@/core/studio/StudioStore';

export type RightRailTab = 'feed' | 'files' | 'changes' | 'terminal' | 'marginalia' | 'studio' | 'session' | 'widget';

export interface DevPreviewPaneProps {
  readonly activeTab?: RightRailTab;
  readonly onTabChange?: (tab: RightRailTab) => void;
  readonly onClose?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleExpand?: () => void;
  readonly isMaximized?: boolean;
}

function isPrivateUrlHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return false;
  if (lower === 'localhost' || lower === '::1' || lower.endsWith('.local') || lower.endsWith('.localhost')) {
    return true;
  }
  const parts = lower.split('.').map((p) => Number(p));
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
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
    if (!allowPrivate && isPrivateUrlHost(url.hostname)) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export const DevPreviewPane: React.FC<DevPreviewPaneProps> = ({
  activeTab = 'files',
  onTabChange,
  onClose,
  onToggleSplit,
  onToggleExpand,
  isMaximized = false,
}) => {
  const t = useTranslator();
  const [currentTab, setCurrentTab] = useState<RightRailTab>(activeTab);
  const [url, setUrl] = useState('');
  const [externalError, setExternalError] = useState<MessageKey | null>(null);
  const [isOpeningExternal, setIsOpeningExternal] = useState(false);
  const activeRailWidgetId = useStore($activeRailWidgetId);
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
  const sessionWorkspace = gatewaySessions.find((session) => session.id === chatSessionId)?.workspace?.trim() || null;
  const subagentGroup = statusStackGroups.find((group) => group.kind === 'subagents');
  const subagents = subagentGroup?.items ?? [];
  const completedSubagents = subagents.filter((item) => item.status === 'done').length;
  const hasAuthoritativeDiff = Boolean(sessionWorkspace && diff && !diffError && !diffUnavailable && !isLoadingDiff);

  React.useEffect(() => {
    setCurrentTab(activeTab);
  }, [activeTab]);

  React.useEffect(() => {
    return onOpenWidgetInRail(() => {
      setTab('widget');
    });
  }, []);

  React.useEffect(() => {
    if (currentTab === 'session' && desktopBridge.isElectron) void loadSystemInfo();
  }, [currentTab]);

  React.useEffect(() => {
    if (currentTab === 'session' && sessionWorkspace && desktopBridge.isElectron) {
      void loadWorkspaceDiff(sessionWorkspace);
    }
  }, [currentTab, sessionWorkspace]);

  const setTab = (tab: RightRailTab) => {
    setCurrentTab(tab);
    onTabChange?.(tab);
  };

  const handleOpenExternal = async () => {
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
      setExternalError(result?.ok ? null : result?.error === 'invalid_url'
        ? 'surface.error.resultUrlInvalid'
        : 'surface.error.resultOpenFailed');
    } catch (error) {
      console.error('[DevPreviewPane] Failed to open external URL:', error);
      setExternalError('surface.error.resultOpenFailed');
    } finally {
      setIsOpeningExternal(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-zv-canvas select-none text-[12px] overflow-hidden relative">

      {/* Top tab bar */}
      <div className="h-8 px-2 bg-zv-canvas border-b border-zv-line flex items-center justify-between shrink-0">
        {/* Tab Group */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
          {/* Tab 1: Files */}
          <button
            type="button"
            onClick={() => setTab('files')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'files'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconFolder size={12} className={currentTab === 'files' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.files')}</span>
          </button>

          {/* Tab 2: Changes */}
          <button
            type="button"
            onClick={() => setTab('changes')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'changes'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconGitBranch size={12} className={currentTab === 'changes' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>Changes</span>
          </button>

          {/* Tab 3: Browser */}
          <button
            type="button"
            onClick={() => setTab('feed')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'feed'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconWorld size={12} className={currentTab === 'feed' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>Browser</span>
          </button>

          {/* Tab 4: Terminal */}
          <button
            type="button"
            onClick={() => setTab('terminal')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'terminal'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconTerminal2 size={12} className={currentTab === 'terminal' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.terminal')}</span>
          </button>

          {/* Tab: Marginalia */}
          <button
            type="button"
            data-testid="right-rail-tab-marginalia"
            onClick={() => setTab('marginalia')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'marginalia'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconFileDiff size={12} className={currentTab === 'marginalia' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>Marginalia</span>
          </button>

          {/* Tab 5: Zavorth Studio */}
          <button
            type="button"
            onClick={() => setTab('studio')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'studio'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconCode size={12} className={currentTab === 'studio' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.studio')}</span>
          </button>

          {/* Tab 6: Session */}
          <button
            type="button"
            onClick={() => setTab('session')}
            className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
              currentTab === 'session'
                ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconLayoutSidebar size={12} className={currentTab === 'session' ? 'text-zv-accent' : 'text-zv-muted'} />
            <span>{t('common.session')}</span>
          </button>

          {/* Tab 7: Living Surface / Widget */}
          {(activeRailWidgetId || currentTab === 'widget') && (
            <button
              type="button"
              onClick={() => setTab('widget')}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-t-md text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                currentTab === 'widget'
                  ? 'bg-zv-raised text-zv-primary border-t border-x border-zv-line'
                  : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <IconPuzzle size={12} className={currentTab === 'widget' ? 'text-zv-accent' : 'text-zv-muted'} />
              <span>Living Surface</span>
            </button>
          )}
        </div>

        {/* Tab Controls */}
        <div className="flex items-center gap-0.5 text-zv-muted">
          <button
            type="button"
            onClick={onToggleSplit}
            className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer"
            title={t('workspace.splitPane')}
          >
            <IconLayoutColumns size={12} />
          </button>
          <button
            type="button"
            onClick={onToggleExpand}
            className={`p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer ${
              isMaximized ? 'text-zv-accent' : ''
            }`}
            title={isMaximized ? 'Restore width' : 'Maximize width'}
          >
            <IconArrowsMaximize size={12} />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 hover:text-zv-primary hover:bg-zv-hover rounded cursor-pointer"
              title={t('workspace.closePanel')}
            >
              <IconX size={12} />
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB: FILES & STUDIO (Zavorth Studio Workspace & Claude Design)       */}
      {/* ===================================================================== */}
            {/* TAB: FILES (Workspace File Explorer & Code Preview) */}
      {currentTab === 'files' && (
        <FilesPane
          onOpenFileInStudio={(filePath) => {
            openFileInStudio(filePath);
            setTab('studio');
          }}
        />
      )}

      {/* TAB: STUDIO (Zavorth Studio Workbench & Claude Design) */}
      {currentTab === 'studio' && <ZavorthStudioPane />}

      {/* ===================================================================== */}
      {/* TAB: CHANGES (Git Changes & Unified Diff Viewer)                      */}
      {/* ===================================================================== */}
      {currentTab === 'changes' && <ChangesPane />}

      {/* ===================================================================== */}
      {/* TAB: FEED QUANTITATIVO (DevPreview Browser + Element Picker)          */}
      {/* ===================================================================== */}
      {currentTab === 'feed' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          <div className="min-h-8 px-2.5 py-1 bg-zv-canvas border-b border-zv-line flex items-center gap-2 shrink-0">
            <div className="flex-1 h-6 bg-zv-canvas border border-zv-line rounded-md px-2 flex items-center text-zv-primary">
              <input
                type="text"
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setExternalError(null);
                }}
                aria-label="URL"
                data-testid="browser-url-input"
                className="w-full bg-transparent border-0 outline-none font-mono text-[11px] text-zv-secondary placeholder-zv-muted"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleOpenExternal()}
              disabled={isOpeningExternal}
              data-testid="browser-open-external"
              className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors disabled:opacity-50"
              title={t('workspace.openInExternalBrowser')}
            >
              <IconExternalLink size={12} />
            </button>
          </div>
          {externalError && (
            <div role="alert" data-testid="browser-external-error" className="px-3 py-1.5 text-[11px] text-zv-danger border-b border-zv-line">
              {t(externalError)}
            </div>
          )}
          <div
            data-testid="browser-preview-unavailable"
            className="flex-1 bg-zv-code flex flex-col items-center justify-center gap-2 text-zv-muted"
          >
            <IconWorld size={22} />
            <span>{t('common.empty')}</span>
            <span className="text-[11px]">{t('statusbar.state.unavailable')}</span>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: TERMINAL (Real Interactive XTerm & PTY Shell Console)         */}
      {/* ===================================================================== */}
      {currentTab === 'terminal' && <TerminalPane />}
      {currentTab === 'marginalia' && <MarginaliaPane />}

      {/* ===================================================================== */}
      {/* TAB 3: ZAVORTH STUDIO (Code Viewer, Diffs & Rollbacks) */}
      {/* ===================================================================== */}
      

      {/* ===================================================================== */}
      {/* TAB 4: SESSION TELEMETRY */}
      {/* ===================================================================== */}
      {currentTab === 'session' && (
        <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-y-auto scrollbar-none">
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
            <div className="font-medium text-zv-primary text-[12px]">{t('workspace.changes.workingTree')}</div>
            <div className="flex items-center justify-between">
              <div data-testid="session-diff" className="flex items-center gap-2 text-[11.5px]">
                <IconFileDiff size={14} className="text-zv-muted" />
                {hasAuthoritativeDiff && diff ? (
                  <>
                    <span className="text-zv-success font-mono font-medium">+{diff.totalAdditions}</span>
                    <span className="text-zv-danger font-mono font-medium">−{diff.totalDeletions}</span>
                    <span className="text-zv-secondary">{t('common.filesCount', { count: diff.files.length })}</span>
                  </>
                ) : (
                  <span className="text-zv-muted">
                    {isLoadingDiff ? t('common.loading') : t('statusbar.state.unavailable')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setTab('changes')}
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
                    <span className="font-mono text-zv-primary tabular-nums">{usage.totalTokens.toLocaleString(t.locale)}</span>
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
              ) : subagents.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-1 px-2 rounded-lg bg-zv-raised/60 border border-zv-line text-[11px]">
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
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB: PRISM LIVING SURFACE / WIDGET                                    */}
      {/* ===================================================================== */}
      {currentTab === 'widget' && (
        <div className="flex-1 h-full overflow-hidden p-3 bg-zv-canvas">
          {activeRailWidgetId ? (
            <DesktopPrismWidgetHost widgetId={activeRailWidgetId} fullView={true} />
          ) : (
            <div className="h-full flex items-center justify-center text-zv-muted text-[12px]">
              No living surface selected
            </div>
          )}
        </div>
      )}
    </div>
  );
};
