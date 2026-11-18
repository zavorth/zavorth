import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { defaultActionRegistry } from '@zavorth/core';
import { ContextMenu, Icon, MenuItem, MenuSeparator, TipKeybindLabel, useTranslator } from '@zavorth/ui';
import {
  activeSessionIdStore,
  activeWorkspaceStore,
  botSessionsStore,
  botsStore,
  currentTurnTokensStore,
  isStreamingStore,
  permissionModeStore,
  selectedModelStore,
  sessionsStore,
} from '@/core/session/SessionBus';
import { systemInfoStore } from '@/core/settings/SettingsBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import {
  commandPaletteOpenStore,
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
  readonly label: string;
  readonly lockedVisible?: boolean;
}

const ALL_STATUSBAR_ITEMS: readonly StatusbarItemConfig[] = [
  { id: 'command-center', label: 'Command Center', lockedVisible: true },
  { id: 'gateway-switcher', label: 'Gateway Switcher', lockedVisible: true },
  { id: 'profile-switcher', label: 'Profile Switcher', lockedVisible: true },
  { id: 'gateway-health', label: 'Gateway Health' },
  { id: 'free-tier', label: 'Free Tier' },
  { id: 'workspace-cwd', label: 'Workspace Folder' },
  { id: 'agents', label: 'Agents' },
  { id: 'cron', label: 'Cron Jobs' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'running-timer', label: 'Turn Timer' },
  { id: 'context-usage', label: 'Context Usage' },
  { id: 'cache-hit-rate', label: 'Cache Hit Rate' },
  { id: 'tokens-per-second', label: 'Tokens / Second' },
  { id: 'session-timer', label: 'Session Timer' },
  { id: 'system-resources', label: 'System Resources' },
  { id: 'approval-mode', label: 'Approval Mode' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'version-client', label: 'Client Version', lockedVisible: true },
  { id: 'version-backend', label: 'Backend Version', lockedVisible: true },
];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export const Statusbar: React.FC = () => {
  const t = useTranslator();
  const visible = useStore(statusbarVisibleStore);
  const hiddenIds = useStore(statusbarHiddenIdsStore);
  const isStreaming = useStore(isStreamingStore);
  const turnTokens = useStore(currentTurnTokensStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const selectedModel = useStore(selectedModelStore);
  const permissionMode = useStore(permissionModeStore);
  const bots = useStore(botsStore);
  const sysInfo = useStore(systemInfoStore);
  const breakdown = useStore(tokenBreakdownStore);
  const isRightRailOpen = useStore(rightRailOpenStore);
  const rightRailTab = useStore(rightRailTabStore);
  const isPaletteOpen = useStore(commandPaletteOpenStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);

  const [turnElapsedSec, setTurnElapsedSec] = useState(0);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);

  useEffect(() => {
    if (!isStreaming) {
      setTurnElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setTurnElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isStreaming]);

  useEffect(() => {
    setSessionElapsedSec(0);
    if (!activeSessionId) return;
    const timer = setInterval(() => {
      setSessionElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeSessionId]);

  if (!visible) {
    return null;
  }

  const isHidden = (id: StatusbarItemId): boolean => hiddenIds.includes(id);
  const usageRatio = calculateUsageRatio(breakdown);
  const terminalActive = isRightRailOpen && rightRailTab === 'terminal';
  const activeSession = [...sessions, ...botSessions].find((s) => s.id === activeSessionId);

  const contextMenuItems = (
    <>
      {ALL_STATUSBAR_ITEMS.filter((item) => !item.lockedVisible).map((item) => {
        const checked = !isHidden(item.id);
        return (
          <MenuItem
            key={item.id}
            onClick={() => toggleStatusbarItemVisibility(item.id)}
          >
            <span className="inline-flex items-center gap-2">
              <span className="w-3 inline-flex justify-center">
                {checked ? <Icon name="chrome.check" size={12} /> : null}
              </span>
              <span>{item.label}</span>
            </span>
          </MenuItem>
        );
      })}
      <MenuSeparator />
      <MenuItem onClick={() => openSettings('general')}>{t('settings.title')}</MenuItem>
    </>
  );

  return (
    <ContextMenu items={contextMenuItems}>
      <footer
        data-testid="desktop-statusbar"
        className="h-6 shrink-0 flex items-center justify-between px-2 border-t border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] text-[11px] text-[var(--zv-alias-text-muted)] select-none overflow-x-auto"
      >
        {/* Left Statusbar Items */}
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="statusbar-item-command-center"
            onClick={() => commandPaletteOpenStore.set(!isPaletteOpen)}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] ${
              isPaletteOpen ? 'bg-[var(--zv-alias-surface-selected)] text-[var(--zv-alias-text-primary)]' : ''
            }`}
            title="Command Center"
          >
            <Icon name="chrome.terminal" size={12} />
          </button>

          <button
            type="button"
            data-testid="statusbar-item-gateway-switcher"
            onClick={() => openSettings('providers')}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
            title="Gateway Switcher"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--zv-alias-success-solid)]" />
            <span>local</span>
          </button>

          <button
            type="button"
            data-testid="statusbar-item-profile-switcher"
            onClick={() => openSettings('general')}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
            title="Active Profile"
          >
            <span>default</span>
          </button>

          {!isHidden('gateway-health') && (
            <button
              type="button"
              data-testid="statusbar-item-gateway-health"
              onClick={() => openSettings('providers')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)]"
              title="Gateway Ready"
            >
              <Icon name="chrome.activity" size={11} />
              <span>{selectedModel.name}</span>
            </button>
          )}

          {!isHidden('free-tier') && (
            <button
              type="button"
              data-testid="statusbar-item-free-tier"
              onClick={() => openSettings('providers')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title="Provider Tier"
            >
              <span>{selectedModel.provider}</span>
            </button>
          )}

          {!isHidden('workspace-cwd') && activeWorkspace && (
            <button
              type="button"
              data-testid="statusbar-item-workspace-cwd"
              onClick={() => toggleRightRail('files')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)] truncate max-w-[160px]"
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
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
              title="Agents Roster"
            >
              <Icon name="chrome.cpu" size={11} />
              <span>{bots.length}</span>
            </button>
          )}

          {!isHidden('cron') && (
            <button
              type="button"
              data-testid="statusbar-item-cron"
              onClick={() => openSettings('general')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title="Cron Jobs"
            >
              <Icon name="chrome.clock" size={11} />
              <span>Cron</span>
            </button>
          )}

          {!isHidden('webhooks') && (
            <button
              type="button"
              data-testid="statusbar-item-webhooks"
              onClick={() => openSettings('general')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)]"
              title="Webhooks"
            >
              <Icon name="chrome.link" size={11} />
              <span>Webhooks</span>
            </button>
          )}
        </div>

        {/* Right Statusbar Items */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isHidden('running-timer') && isStreaming && (
            <span
              data-testid="statusbar-item-running-timer"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] font-mono"
            >
              <Icon name="chrome.loader" size={11} />
              <span>{formatDuration(turnElapsedSec)}</span>
            </span>
          )}

          {!isHidden('context-usage') && (
            <button
              type="button"
              data-testid="statusbar-item-context-usage"
              onClick={() => toggleRightRail('session')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] font-mono"
              title="Context Window Usage"
            >
              <span>{usageRatio.percentUsed}% ctx</span>
            </button>
          )}

          {!isHidden('cache-hit-rate') && (
            <span
              data-testid="statusbar-item-cache-hit-rate"
              className="px-1.5 py-0.5 font-mono"
              title="Prompt Cache Hit Rate"
            >
              {breakdown.totalTokens > 0 ? 'cache —' : '—'}
            </span>
          )}

          {!isHidden('tokens-per-second') && (
            <span
              data-testid="statusbar-item-tokens-per-second"
              className="px-1.5 py-0.5 font-mono"
              title="Turn Tokens"
            >
              {turnTokens > 0 ? `${turnTokens} tok` : '—'}
            </span>
          )}

          {!isHidden('session-timer') && activeSession && (
            <span
              data-testid="statusbar-item-session-timer"
              className="px-1.5 py-0.5 font-mono"
              title="Active Session Elapsed"
            >
              {formatDuration(sessionElapsedSec)}
            </span>
          )}

          {!isHidden('system-resources') && (
            <span
              data-testid="statusbar-item-system-resources"
              className="px-1.5 py-0.5 font-mono"
              title="Host Architecture"
            >
              {sysInfo?.architecture || 'x64'}
            </span>
          )}

          {!isHidden('approval-mode') && (
            <button
              type="button"
              data-testid="statusbar-item-approval-mode"
              onClick={() => openSettings('general')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] hover:text-[var(--zv-alias-text-primary)]"
              title="Approval Mode"
            >
              <Icon name="chrome.shield" size={11} />
              <span>{permissionMode}</span>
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
              title="Toggle Terminal"
            >
              <Icon name="chrome.terminal" size={12} />
              <TipKeybindLabel actionId="view.showTerminal" />
            </button>
          )}

          <button
            type="button"
            data-testid="statusbar-item-version-client"
            onClick={() => openSettings('about')}
            className="px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] font-mono"
            title="Desktop Client Version"
          >
            {`v${sysInfo?.appVersion || '2.0.0'}`}
          </button>

          <button
            type="button"
            data-testid="statusbar-item-version-backend"
            onClick={() => openSettings('about')}
            className="px-1.5 py-0.5 rounded hover:bg-[var(--zv-alias-surface-hover)] font-mono"
            title="Gateway Runtime"
          >
            gw:ready
          </button>
        </div>
      </footer>
    </ContextMenu>
  );
};
