import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { defaultActionRegistry } from '@zavorth/core';
import { PluginSlot } from '@/presentation/components/PluginSlot';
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
import {
  activeProfileIdStore,
  loadSystemInfo,
  openSettings,
  setActiveProfileId,
  systemInfoStore,
} from '@/core/settings/SettingsBus';
import {
  gatewayConnectionStateStore,
  sessionUsageTelemetryStore,
} from '@/core/gateway/GatewayStores';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  commandPaletteOpenStore,
  gatewayEndpointsRegistryStore,
  gatewayStatusStore,
  gatewaySwitchStateStore,
  isStatusbarLayoutDefault,
  loadGatewayEndpointsRegistry,
  loadProfilesRegistry,
  profilesRegistryStore,
  profileSwitchStateStore,
  refreshGatewayStatus,
  resetStatusbarLayout,
  rightRailOpenStore,
  rightRailTabStore,
  statusbarHiddenIdsStore,
  statusbarVisibleStore,
  switchActiveProfile,
  switchGatewayEndpoint,
  toggleRightRail,
  toggleStatusbarItemVisibility,
} from '@/core/shell/LayoutBus';
import { contextWindowStore } from '@/core/context/ContextWindowStore';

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

const RunningTurnTimer: React.FC<{ readonly title: string }> = React.memo(({ title }) => {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <span
      data-testid="statusbar-item-running-timer"
      className="px-1.5 py-0.5 font-mono text-[var(--zv-alias-accent-solid)]"
      title={title}
    >
      {formatDuration(elapsedSec)}
    </span>
  );
});
RunningTurnTimer.displayName = 'RunningTurnTimer';

const SessionElapsedTimer: React.FC<{ readonly startedAt: number; readonly title: string }> = React.memo(
  ({ startedAt, title }) => {
    const [elapsedSec, setElapsedSec] = useState(() =>
      Math.max(0, Math.floor((Date.now() - startedAt) / 1000)),
    );

    useEffect(() => {
      const update = (): void => {
        setElapsedSec(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
      };
      update();
      const timer = setInterval(update, 1000);
      return () => clearInterval(timer);
    }, [startedAt]);

    return (
      <span data-testid="statusbar-item-session-timer" className="px-1.5 py-0.5 font-mono" title={title}>
        {formatDuration(elapsedSec)}
      </span>
    );
  },
);
SessionElapsedTimer.displayName = 'SessionElapsedTimer';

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
  const activeProfileId = useStore(activeProfileIdStore);
  const usageTelemetry = useStore(sessionUsageTelemetryStore);
  const contextWindow = useStore(contextWindowStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const gatewayConnState = useStore(gatewayConnectionStateStore);
  const isGatewayConnected = gatewayStatus.connected || gatewayConnState === 'connected';
  const gatewayEndpoints = useStore(gatewayEndpointsRegistryStore);
  const profilesList = useStore(profilesRegistryStore);
  const gatewaySwitchState = useStore(gatewaySwitchStateStore);
  const profileSwitchState = useStore(profileSwitchStateStore);
  const isPaletteOpen = useStore(commandPaletteOpenStore);
  const isRightRailOpen = useStore(rightRailOpenStore);
  const rightRailTab = useStore(rightRailTabStore);

  const [cronCount, setCronCount] = useState<number | null>(null);
  const [webhookCount, setWebhookCount] = useState<number | null>(null);
  useEffect(() => {
    void loadGatewayEndpointsRegistry();
    void loadProfilesRegistry();
  }, []);

  const [gatewayMenuOpen, setGatewayMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const activeSession = [...sessions, ...botSessions].find((s) => s.id === activeSessionId);

  useEffect(() => {
    if (!visible) return;
    void refreshGatewayStatus();
    if (typeof window !== 'undefined' && Boolean(window.zavorthDesktop)) {
      void loadSystemInfo();
    }
    const timer = setInterval(() => {
      void refreshGatewayStatus();
      if (typeof window !== 'undefined' && Boolean(window.zavorthDesktop)) {
        void loadSystemInfo();
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [visible]);

  useEffect(() => {
    if (!visible || (hiddenIds.includes('cron') && hiddenIds.includes('webhooks'))) return;
    let active = true;
    if (!hiddenIds.includes('cron')) {
      void listCronJobs().then((jobs) => {
        if (active) setCronCount(jobs.length);
      });
    }
    if (!hiddenIds.includes('webhooks')) {
      void fetchGatewayHttpJson<readonly unknown[] | { readonly webhooks?: readonly unknown[] }>(
        '/api/webhooks',
      )
        .then((res) => {
          if (!active || !res.ok || !res.data) return;
          const list = Array.isArray(res.data)
            ? res.data
            : 'webhooks' in res.data && Array.isArray(res.data.webhooks)
              ? res.data.webhooks
              : [];
          setWebhookCount(list.length);
        })
        .catch((err) => {
          // Best-effort statusbar count; keep null when gateway is offline.
          void err;
        });
    }
    return () => {
      active = false;
    };
  }, [visible, hiddenIds]);

  if (!visible) {
    return null;
  }

  const isHidden = (id: StatusbarItemId): boolean => hiddenIds.includes(id);
  const contextPct = contextWindow.breakdown?.percentUsed ?? null;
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

          <div className="relative">
            <button
              type="button"
              data-testid="statusbar-item-gateway-switcher"
              onClick={() => {
                setProfileMenuOpen(false);
                setGatewayMenuOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
              title={t('statusbar.item.gatewaySwitcher')}
              aria-label={t('statusbar.item.gatewaySwitcher')}
              aria-expanded={gatewayMenuOpen}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isGatewayConnected
                    ? 'bg-[var(--zv-alias-success-solid)]'
                    : 'bg-[var(--zv-alias-warning-solid)]'
                }`}
              />
              <span>
                {isGatewayConnected
                  ? `${t('statusbar.state.connected')}${gatewayStatus.activePort ? ` :${gatewayStatus.activePort}` : ''}`
                  : t('statusbar.state.disconnected')}
              </span>
            </button>
            {gatewayMenuOpen && (
              <div
                data-testid="statusbar-gateway-menu"
                role="menu"
                className="absolute bottom-7 left-0 z-50 min-w-[200px] rounded-md border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] p-1 shadow-lg"
              >
                {gatewaySwitchState.status === 'pending' && (
                  <div
                    data-testid="statusbar-gateway-pending"
                    className="px-2 py-1 text-[10px] text-[var(--zv-alias-text-muted)]"
                  >
                    {t('statusbar.item.gatewaySwitcher')}
                  </div>
                )}
                {gatewaySwitchState.status === 'error' && (
                  <div
                    data-testid="statusbar-gateway-error"
                    className="px-2 py-1 text-[10px] text-[var(--zv-alias-text-danger)]"
                  >
                    {gatewaySwitchState.rolledBack
                      ? t('statusbar.error.rolledBack')
                      : t('statusbar.state.disconnected')}
                  </div>
                )}
                {gatewayEndpoints.length === 0 ? (
                  <div
                    data-testid="statusbar-gateway-empty"
                    className="px-2 py-1 text-[11px] text-[var(--zv-alias-text-muted)]"
                  >
                    {t('statusbar.state.unavailable')}
                  </div>
                ) : (
                  gatewayEndpoints.map((endpoint) => (
                    <button
                      key={endpoint.id}
                      type="button"
                      role="menuitem"
                      data-testid={`statusbar-gateway-option-${endpoint.id}`}
                      onClick={() => {
                        void switchGatewayEndpoint(endpoint.url, endpoint.port);
                        setGatewayMenuOpen(false);
                      }}
                      className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between hover:bg-[var(--zv-alias-surface-hover)] ${
                        gatewayStatus.url === endpoint.url ? 'text-[var(--zv-alias-text-primary)] font-medium' : ''
                      }`}
                    >
                      <span>{endpoint.label}</span>
                      {gatewayStatus.url === endpoint.url && <Icon name="chrome.check" size={11} />}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              data-testid="statusbar-item-profile-switcher"
              onClick={() => {
                setGatewayMenuOpen(false);
                setProfileMenuOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
              title={t('statusbar.item.profileSwitcher')}
              aria-label={t('statusbar.item.profileSwitcher')}
              aria-expanded={profileMenuOpen}
            >
              <span>{gatewayStatus.profileName || activeProfileId || t('statusbar.item.profileSwitcher')}</span>
            </button>
            {profileMenuOpen && (
              <div
                data-testid="statusbar-profile-menu"
                role="menu"
                className="absolute bottom-7 left-0 z-50 min-w-[160px] rounded-md border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] p-1 shadow-lg"
              >
                {profileSwitchState.status === 'error' && (
                  <div
                    data-testid="statusbar-profile-error"
                    className="px-2 py-1 text-[10px] text-[var(--zv-alias-text-danger)]"
                  >
                    {profileSwitchState.rolledBack
                      ? t('statusbar.profile.rolledBack')
                      : t('statusbar.state.unavailable')}
                  </div>
                )}
                {profilesList.map((profile) => {
                  const isCurrent = (gatewayStatus.profileName || activeProfileId) === profile.id;
                  return (
                    <button
                      key={profile.id}
                      type="button"
                      role="menuitem"
                      data-testid={`statusbar-profile-option-${profile.id}`}
                      onClick={() => {
                        void switchActiveProfile(profile.id);
                        setProfileMenuOpen(false);
                      }}
                      className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between hover:bg-[var(--zv-alias-surface-hover)] ${
                        isCurrent ? 'text-[var(--zv-alias-text-primary)] font-medium' : ''
                      }`}
                    >
                      <span>{profile.label}</span>
                      {isCurrent && <Icon name="chrome.check" size={11} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!isHidden('gateway-health') && (
            <button
              type="button"
              data-testid="statusbar-item-gateway-health"
              onClick={() => openSettings('gateway')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title={t('statusbar.item.gatewayHealth')}
            >
              <span>
                {isGatewayConnected
                  ? t('statusbar.state.connected')
                  : t('statusbar.state.disconnected')}
              </span>
            </button>
          )}

          {!isHidden('free-tier') && gatewayStatus.tier && (
            <span
              data-testid="statusbar-item-free-tier"
              className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)]"
              title={t('statusbar.item.freeTier')}
            >
              {gatewayStatus.tier}
            </span>
          )}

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
              onClick={() => openSurface('scheduled')}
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
              onClick={() => openSettings('connections')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title={t('statusbar.item.webhooks')}
            >
              <span>
                {webhookCount !== null
                  ? `${t('statusbar.item.webhooks')}: ${webhookCount}`
                  : t('statusbar.state.unavailable')}
              </span>
            </button>
          )}
        </div>

        {/* Right Statusbar Items (10 ordered IDs) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isHidden('running-timer') && isStreaming && (
            <RunningTurnTimer title={t('statusbar.item.runningTimer')} />
          )}

          {!isHidden('context-usage') && (
            <button
              type="button"
              data-testid="statusbar-item-context-usage"
              onClick={() => window.dispatchEvent(new CustomEvent('zavorth:open-trajectory-inspector'))}
              className="px-1.5 py-0.5 rounded font-mono tabular-nums hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer"
              title={t('statusbar.item.contextUsage')}
            >
              {contextPct === null
                ? t('statusbar.state.unavailable')
                : t('statusbar.label.contextPct', { pct: contextPct })}
            </button>
          )}

          {!isHidden('cache-hit-rate') && (
            <span
              data-testid="statusbar-item-cache-hit-rate"
              className="px-1.5 py-0.5 font-mono"
              title={t('statusbar.item.cacheHitRate')}
            >
              {usageTelemetry?.cacheHitRate !== null && usageTelemetry?.cacheHitRate !== undefined
                ? `${usageTelemetry.cacheHitRate}%`
                : t('statusbar.state.unavailable')}
            </span>
          )}

          {!isHidden('tokens-per-second') && (
            <span
              data-testid="statusbar-item-tokens-per-second"
              className="px-1.5 py-0.5 font-mono"
              title={t('statusbar.item.tokensPerSecond')}
            >
              {usageTelemetry?.tokensPerSecond !== null && usageTelemetry?.tokensPerSecond !== undefined
                ? `${usageTelemetry.tokensPerSecond} tok/s`
                : t('statusbar.state.unavailable')}
            </span>
          )}

          {!isHidden('session-timer') && activeSession && (
            <SessionElapsedTimer
              startedAt={activeSession.createdAt ?? Date.now()}
              title={t('statusbar.item.sessionTimer')}
            />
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
                {permissionMode
                  ? t(
                      APPROVAL_MODE_KEYS[permissionMode as (typeof APPROVAL_MODES)[number]] ??
                        'common.unknown',
                    )
                  : t('common.unknown')}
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

          <PluginSlot name="ide-statusbar" />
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
