import React from 'react';
import { useStore } from '@nanostores/react';
import { IconCode, IconLayoutKanban, IconMessageCircle } from '@tabler/icons-react';
import {
  $workspaceSurfaceMode,
  setWorkspaceSurfaceMode,
} from '@/core/workspace/ideModeStore';
import { PluginSlot } from '@/presentation/components/PluginSlot';
import { defaultActionRegistry } from '@zavorth/core';
import { Icon, useTranslator } from '@zavorth/ui';
import { activeSurfaceStore, openSurface } from '@/core/shell/SurfaceBus';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  activeSessionIdStore,
  activeWorkspaceStore,
  botSessionsStore,
  selectedModelStore,
  sessionsStore,
} from '@/core/session/SessionBus';
import {
  hudModeStore,
  rightRailOpenStore,
  sidebarOpenStore,
  toggleRightRail,
} from '@/core/shell/LayoutBus';

const NO_DRAG_STYLE: React.CSSProperties = {
  WebkitAppRegion: 'no-drag',
} as React.CSSProperties;

const DRAG_STYLE: React.CSSProperties = {
  WebkitAppRegion: 'drag',
} as React.CSSProperties;

export const Titlebar: React.FC = () => {
  const t = useTranslator();
  const isSidebarOpen = useStore(sidebarOpenStore);
  const isRightRailOpen = useStore(rightRailOpenStore);
  const isHudMode = useStore(hudModeStore);
  const activeSurface = useStore(activeSurfaceStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const selectedModel = useStore(selectedModelStore);
  const surfaceMode = useStore($workspaceSurfaceMode);

  const activeSession = [...sessions, ...botSessions].find((s) => s.id === activeSessionId);
  const platform = desktopBridge.platform;
  const isMac = platform === 'darwin';
  const showOverlayPadding = desktopBridge.isElectron && (platform === 'win32' || platform === 'linux');

  const handleAction = (actionId: string): void => {
    void defaultActionRegistry.execute(actionId);
  };

  return (
    <header
      data-testid="desktop-titlebar"
      className="h-9 shrink-0 flex items-center justify-between px-3 border-b border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] select-none"
      style={{
        ...DRAG_STYLE,
        paddingLeft: isMac ? '76px' : undefined,
        paddingRight: showOverlayPadding ? '140px' : undefined,
      }}
    >
      {/* Left: Sidebar Toggle & Active Context */}
      <div className="flex items-center gap-2 min-w-0" style={NO_DRAG_STYLE}>
        <button
          type="button"
          data-testid="titlebar-toggle-sidebar"
          onClick={() => handleAction('view.toggleSidebar')}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
          title={t('titlebar.toggleSidebar')}
          aria-pressed={isSidebarOpen}
        >
          <Icon
            name={isSidebarOpen ? 'chrome.layout-sidebar-left-collapse' : 'chrome.layout-sidebar-left'}
            size={15}
          />
        </button>

        <div className="flex items-center gap-1.5 text-xs truncate">
          {activeWorkspace?.name ? (
            <span className="font-medium text-[var(--zv-alias-text-primary)] truncate max-w-[160px]">
              {activeWorkspace.name}
            </span>
          ) : null}
          {activeSession && (
            <>
              {activeWorkspace?.name ? (
                <span className="text-[var(--zv-alias-text-muted)]">/</span>
              ) : null}
              <span className="text-[var(--zv-alias-text-muted)] truncate max-w-[220px]">
                {activeSession.title}
              </span>
              {selectedModel?.name && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border border-[var(--zv-alias-border-subtle)]">
                  {selectedModel.name}
                </span>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right: Mode Toggle (Chat | IDE), Find, Right Rail, HUD, Settings, Window Controls */}
      <div className="flex items-center gap-1.5" style={NO_DRAG_STYLE}>
        <div
          data-testid="workspace-ide-mode-toggle"
          className="inline-flex items-center gap-0.5 rounded-md border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] p-0.5 text-[11px]"
        >
          <button
            type="button"
            data-testid="mode-switch-chat"
            onClick={() => setWorkspaceSurfaceMode('chat')}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
              surfaceMode === 'chat'
                ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] shadow-xs'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
            }`}
            title="Chat Mode"
          >
            <IconMessageCircle size={12} />
            <span>{t('common.chat')}</span>
          </button>
          <button
            type="button"
            data-testid="mode-switch-ide"
            onClick={() => setWorkspaceSurfaceMode('ide')}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
              surfaceMode === 'ide'
                ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] shadow-xs'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
            }`}
            title="IDE Mode (Explorer + CodeMirror 6+ + Terminal + Agent Chat)"
          >
            <IconCode size={12} />
            <span>IDE</span>
          </button>
        </div>

        <PluginSlot name="titlebar-right" />

        <button
          type="button"
          data-testid="titlebar-find-in-page"
          onClick={() => handleAction('view.findInPage')}
          className="p-1.5 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
          title={t('titlebar.findInPage')}
        >
          <Icon name="chrome.search" size={14} />
        </button>

        <button
          type="button"
          data-testid="titlebar-kanban-trigger"
          onClick={() => openSurface(activeSurface === 'kanban' ? 'workspace' : 'kanban')}
          className={`p-1.5 rounded transition-colors cursor-pointer ${
            activeSurface === 'kanban'
              ? 'text-zv-accent bg-zv-accent-soft'
              : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
          }`}
          title={t('kanban.title')}
          aria-label={t('kanban.title')}
          aria-pressed={activeSurface === 'kanban'}
        >
          <IconLayoutKanban size={15} stroke={1.5} />
        </button>

        <button
          type="button"
          data-testid="titlebar-toggle-right-rail"
          onClick={() => toggleRightRail()}
          className={`p-1.5 rounded transition-colors ${
            isRightRailOpen
              ? 'text-[var(--zv-alias-text-primary)] bg-[var(--zv-alias-surface-selected)]'
              : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]'
          }`}
          title={t('titlebar.toggleRightRail')}
          aria-pressed={isRightRailOpen}
        >
          <Icon
            name={isRightRailOpen ? 'chrome.layout-sidebar-right-collapse' : 'chrome.layout-sidebar-right'}
            size={15}
          />
        </button>

        <button
          type="button"
          data-testid="titlebar-toggle-hud"
          onClick={() => handleAction('view.toggleHud')}
          className={`p-1.5 rounded transition-colors ${
            isHudMode
              ? 'text-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-accent-soft)]'
              : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)]'
          }`}
          title={t('titlebar.toggleHud')}
          aria-pressed={isHudMode}
        >
          <Icon name="chrome.layout-dashboard" size={14} />
        </button>

        <button
          type="button"
          data-testid="titlebar-settings"
          onClick={() => handleAction('nav.settings')}
          className="p-1.5 rounded text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
          title={t('settings.title')}
        >
          <Icon name="chrome.settings" size={14} />
        </button>
      </div>
    </header>
  );
};
