import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { defaultActionRegistry } from '@zavorth/core';
import {
  ContextMenu,
  Icon,
  MenuItem,
  MenuSeparator,
  TipKeybindLabel,
  useTranslator,
  type MessageKey,
} from '@zavorth/ui';
import {
  activeSessionIdStore,
  activeWorkspaceStore,
  botSessionsStore,
  botsStore,
  isStreamingStore,
  listCronJobs,
  permissionModeStore,
  sessionsStore,
  updatePermissionMode,
} from '@/core/session/SessionBus';
import { openSettings, systemInfoStore } from '@/core/settings/SettingsBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  commandPaletteOpenStore,
  gatewayStatusStore,
  isStatusbarLayoutDefault,
  refreshGatewayStatus,
  resetStatusbarLayout,
  rightRailOpenStore,
  rightRailTabStore,
  statusbarHiddenIdsStore,
  statusbarVisibleStore,
  toggleRightRail,
  toggleStatusbarItemVisibility,
} from '@/core/shell/LayoutBus';
import { calculateUsageRatio, tokenBreakdownStore } from '@/core/tokens/TokenMeter';

export const STATUSBAR_LEFT_ITEM_IDS = [
  'command-center',
  'gateway-switcher',
  'profile-switcher',
  'gateway-health',
  'free-tier',
  'workspace-cwd',
  'agents',
  'cron',
  'webhooks',
] as const;

export const STATUSBAR_RIGHT_ITEM_IDS = [
  'running-timer',
  'context-usage',
  'cache-hit-rate',
  'tokens-per-second',
  'session-timer',
  'system-resources',
  'approval-mode',
  'terminal',
  'version-client',
  'version-backend',
] as const;

export type StatusbarItemId =
  | (typeof STATUSBAR_LEFT_ITEM_IDS)[number]
  | (typeof STATUSBAR_RIGHT_ITEM_IDS)[number];

interface StatusbarItemConfig {
  readonly id: StatusbarItemId;
  readonly labelKey: MessageKey;
  readonly lockedVisible?: boolean;
}

const ALL_STATUSBAR_ITEMS: readonly StatusbarItemConfig[] = [
  { id: 'command-center', labelKey: 'statusbar.item.commandCenter', lockedVisible: true },
  { id: 'gateway-switcher', labelKey: 'statusbar.item.gatewaySwitcher', lockedVisible: true },
  { id: 'profile-switcher', labelKey: 'statusbar.item.profileSwitcher', lockedVisible: true },
  { id: 'gateway-health', labelKey: 'statusbar.item.gatewayHealth' },
  { id: 'free-tier', labelKey: 'statusbar.item.freeTier' },
  { id: 'workspace-cwd', labelKey: 'statusbar.item.workspaceCwd' },
  { id: 'agents', labelKey: 'statusbar.item.agents' },
  { id: 'cron', labelKey: 'statusbar.item.cron' },
  { id: 'webhooks', labelKey: 'statusbar.item.webhooks' },
  { id: 'running-timer', labelKey: 'statusbar.item.runningTimer' },
  { id: 'context-usage', labelKey: 'statusbar.item.contextUsage' },
  { id: 'cache-hit-rate', labelKey: 'statusbar.item.cacheHitRate' },
  { id: 'tokens-per-second', labelKey: 'statusbar.item.tokensPerSecond' },
  { id: 'session-timer', labelKey: 'statusbar.item.sessionTimer' },
  { id: 'system-resources', labelKey: 'statusbar.item.systemResources' },
  { id: 'approval-mode', labelKey: 'statusbar.item.approvalMode' },
  { id: 'terminal', labelKey: 'statusbar.item.terminal' },
  { id: 'version-client', labelKey: 'statusbar.item.versionClient', lockedVisible: true },
  { id: 'version-backend', labelKey: 'statusbar.item.versionBackend', lockedVisible: true },
];

const APPROVAL_MODES = ['Workspace Auto', 'Ask Before Running', 'Plan Only'] as const;

const APPROVAL_MODE_KEYS: Record<(typeof APPROVAL_MODES)[number], MessageKey> = {
  'Workspace Auto': 'statusbar.approvalMode.workspaceAuto',
  'Ask Before Running': 'statusbar.approvalMode.askBeforeRunning',
  'Plan Only': 'statusbar.approvalMode.planOnly',
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export const Statusbar: React.FC = () => {
  const t = useTranslator();
  const visible = useStore(statusbarVisibleStore);
  const hiddenIds = useStore(statusbarHiddenIdsStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const bots = useStore(botsStore);
  const isStreaming = useStore(isStreamingStore);
  const permissionMode = useStore(permissionModeStore);
  const sysInfo = useStore(systemInfoStore);
  const breakdown = useStore(tokenBreakdownStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const isPaletteOpen = useStore(commandPaletteOpenStore);
  const isRightRailOpen = useStore(rightRailOpenStore);
  const rightRailTab = useStore(rightRailTabStore);

  const [turnElapsedSec, setTurnElapsedSec] = useState(0);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [cronCount, setCronCount] = useState<number | null>(null);

  const activeSession = [...sessions, ...botSessions].find((s) => s.id === activeSessionId);

  useEffect(() => {
    if (!visible) return;
    void refreshGatewayStatus();
    const timer = setInterval(() => {
      void refreshGatewayStatus();
    }, 15000);
    return () => clearInterval(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible || hiddenIds.includes('cron')) return;
    let active = true;
    void listCronJobs().then((jobs) => {
      if (active) setCronCount(jobs.length);
    });
    return () => {
      active = false;
    };
  }, [visible, hiddenIds]);

  useEffect(() => {
    if (!isStreaming) {
      setTurnElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setTurnElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [isStreaming]);

  useEffect(() => {
    if (!activeSession) {
      setSessionElapsedSec(0);
      return;
    }
    const startedAt = activeSession.createdAt ?? Date.now();
    const update = (): void => {
      setSessionElapsedSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [activeSession]);

  if (!visible) {
    return null;
  }

  const isHidden = (id: StatusbarItemId): boolean => hiddenIds.includes(id);
  const contextPct = calculateUsageRatio(breakdown).percentUsed;
  const terminalActive = isRightRailOpen && rightRailTab === 'terminal';
  const layoutIsDefault = isStatusbarLayoutDefault(hiddenIds);

  const cycleApprovalMode = (): void => {
    const idx = APPROVAL_MODES.indexOf(permissionMode as (typeof APPROVAL_MODES)[number]);
    const nextMode = APPROVAL_MODES[(idx + 1) % APPROVAL_MODES.length];
    void updatePermissionMode(nextMode);
  };

  const contextMenuItems = (
    <>
      {ALL_STATUSBAR_ITEMS.filter((item) => !item.lockedVisible).map((item) => {
        const shown = !isHidden(item.id);
        return (
          <MenuItem
            key={item.id}
            onClick={() => toggleStatusbarItemVisibility(item.id)}
          >
            <span className="inline-flex items-center gap-2">
              <span className="w-3 inline-flex justify-center">
                {shown ? <Icon name="chrome.check" size={12} /> : null}
              </span>
              <span>{t(item.labelKey)}</span>
            </span>
          </MenuItem>
        );
      })}
      <MenuSeparator />
      <MenuItem
        disabled={layoutIsDefault}
        onClick={resetStatusbarLayout}
      >
        {t('statusbar.restoreDefault')}
      </MenuItem>
      <MenuItem onClick={() => openSettings('general')}>{t('settings.title')}</MenuItem>
    </>
  );

  return (
    <ContextMenu items={contextMenuItems}>
      <footer
        data-testid="desktop-statusbar"
        className="h-6 shrink-0 flex items-center justify-between px-2 border-t border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] text-[11px] text-[var(--zv-alias-text-muted)] select-none overflow-x-auto"
      >
        {/* Left Statusbar Items (9 ordered IDs) */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="statusbar-item-command-center"
            onClick={() => commandPaletteOpenStore.set(!isPaletteOpen)}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] ${
              isPaletteOpen ? 'bg-[var(--zv-alias-surface-selected)] text-[var(--zv-alias-text-primary)]' : ''
            }`}
            title={t('statusbar.item.commandCenter')}
          >
            <Icon name="chrome.terminal" size={12} />
          </button>

          <button
            type="button"
            data-testid="statusbar-item-gateway-switcher"
            onClick={() => openSettings('providers')}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
            title={t('settings.tab.providers')}
            aria-label={t('settings.tab.providers')}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                gatewayStatus.connected
                  ? 'bg-[var(--zv-alias-success-solid)]'
                  : 'bg-[var(--zv-alias-warning-solid)]'
              }`}
            />
            <span>
              {gatewayStatus.connected
                ? t('statusbar.state.connected')
                : t('statusbar.state.disconnected')}
            </span>
          </button>

          <button
            type="button"
            data-testid="statusbar-item-profile-switcher"
            onClick={() => openSettings('general')}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
            title={t('settings.tab.general')}
            aria-label={t('settings.tab.general')}
          >
            <span>{gatewayStatus.profileName || t('statusbar.item.profileSwitcher')}</span>
          </button>

          {!isHidden('gateway-health') && (
            <button
              type="button"
              data-testid="statusbar-item-gateway-health"
              onClick={() => openSettings('providers')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title={t('statusbar.item.gatewayHealth')}
            >
              <span>
                {gatewayStatus.connected
                  ? t('statusbar.state.connected')
                  : t('statusbar.state.disconnected')}
              </span>
            </button>
          )}

          {(() => {
            const tier = (gatewayStatus as unknown as { tier?: string }).tier;
            if (isHidden('free-tier') || !tier) return null;
            return (
              <span
                data-testid="statusbar-item-free-tier"
                className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)]"
                title={t('statusbar.item.freeTier')}
              >
                {tier}
              </span>
            );
          })()}

          {!isHidden('workspace-cwd') && activeWorkspace && (
            <button
              type="button"
              data-testid="statusbar-item-workspace-cwd"
              onClick={() => toggleRightRail('files')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] truncate max-w-[160px]"
              title={activeWorkspace.path}
            >
              <Icon name="chrome.folder" size={11} />
              <span className="truncate">{activeWorkspace.name}</span>
            </button>
          )}

          {!isHidden('agents') && (
            <button
              type="button"
              data-testid="statusbar-item-agents"
              onClick={() => openSurface('bots')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title={t('statusbar.item.agents')}
            >
              <span>{t('statusbar.label.agentsCount', { count: bots.length })}</span>
            </button>
          )}

          {!isHidden('cron') && cronCount !== null && (
            <button
              type="button"
              data-testid="statusbar-item-cron"
              onClick={() => openSettings('general')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title={t('statusbar.item.cron')}
            >
              <span>{t('statusbar.label.cronCount', { count: cronCount })}</span>
            </button>
          )}

          {!isHidden('webhooks') && (
            <button
              type="button"
              data-testid="statusbar-item-webhooks"
              onClick={() => openSettings('general')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title={t('statusbar.item.webhooks')}
            >
              <span>{t('statusbar.state.unavailable')}</span>
            </button>
          )}
        </div>

        {/* Right Statusbar Items (10 ordered IDs) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isHidden('running-timer') && isStreaming && (
            <span
              data-testid="statusbar-item-running-timer"
              className="px-1.5 py-0.5 font-mono text-[var(--zv-alias-accent-solid)]"
              title={t('statusbar.item.runningTimer')}
            >
              {formatDuration(turnElapsedSec)}
            </span>
          )}

          {!isHidden('context-usage') && (
            <span
              data-testid="statusbar-item-context-usage"
              className="px-1.5 py-0.5 font-mono"
              title={t('statusbar.item.contextUsage')}
            >
              {t('statusbar.label.contextPct', { pct: contextPct })}
            </span>
          )}

          {!isHidden('session-timer') && activeSession && (
            <span
              data-testid="statusbar-item-session-timer"
              className="px-1.5 py-0.5 font-mono"
              title={t('statusbar.item.sessionTimer')}
            >
              {formatDuration(sessionElapsedSec)}
            </span>
          )}

          {!isHidden('system-resources') && sysInfo?.cpuPercent !== undefined && sysInfo?.memoryUsedMb !== undefined && (
            <span
              data-testid="statusbar-item-system-resources"
              className="px-1.5 py-0.5 font-mono"
              title={t('statusbar.item.systemResources')}
            >
              {t('statusbar.label.sysResources', {
                cpu: sysInfo.cpuPercent,
                memUsed: sysInfo.memoryUsedMb,
              })}
            </span>
          )}

          {!isHidden('approval-mode') && (
            <button
              type="button"
              data-testid="statusbar-item-approval-mode"
              onClick={cycleApprovalMode}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
              title={t('statusbar.item.approvalMode')}
            >
              <Icon name="chrome.shield" size={11} />
              <span>
                {t(
                  APPROVAL_MODE_KEYS[permissionMode as (typeof APPROVAL_MODES)[number]] ??
                    'statusbar.approvalMode.workspaceAuto',
                )}
              </span>
            </button>
          )}

          {!isHidden('terminal') && (
            <button
              type="button"
              data-testid="statusbar-item-terminal"
              onClick={() => void defaultActionRegistry.execute('view.showTerminal')}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors ${
                terminalActive
                  ? 'bg-[var(--zv-alias-surface-selected)] text-[var(--zv-alias-text-primary)]'
                  : 'hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
              title={t('statusbar.item.terminal')}
            >
              <Icon name="chrome.terminal" size={12} />
              <TipKeybindLabel actionId="view.showTerminal" />
            </button>
          )}

          {sysInfo?.appVersion && (
            <button
              type="button"
              data-testid="statusbar-item-version-client"
              onClick={() => openSettings('about')}
              className="px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] font-mono"
              title={t('statusbar.item.versionClient')}
            >
              {t('statusbar.label.clientVersion', { version: sysInfo.appVersion })}
            </button>
          )}

          {gatewayStatus.serverVersion && (
            <button
              type="button"
              data-testid="statusbar-item-version-backend"
              onClick={() => openSettings('about')}
              className="px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] font-mono"
              title={t('statusbar.item.versionBackend')}
            >
              {t('statusbar.label.gatewayVersion', { version: gatewayStatus.serverVersion })}
            </button>
          )}
        </div>
      </footer>
    </ContextMenu>
  );
};
