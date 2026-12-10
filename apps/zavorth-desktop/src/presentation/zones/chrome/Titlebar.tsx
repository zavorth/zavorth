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
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { desktopPreferencesStore } from '@/core/settings/DesktopPreferencesBus';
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
  const activeWorkspace = useStore(activeWorkspaceStore);
  const desktopPrefs = useStore(desktopPreferencesStore);
  const surfaceMode = useStore($workspaceSurfaceMode);
  const showIdeToggle = desktopPrefs.interfaceMode === 'advanced' || surfaceMode === 'ide';

  const platform = desktopBridge.platform;
  const isMac = platform === 'darwin';
  const showOverlayPadding = desktopBridge.isElectron && (platform === 'win32' || platform === 'linux');

  const handleAction = (actionId: string): void => {
    void defaultActionRegistry.execute(actionId);
  };

  return (
    <header
      data-testid="desktop-titlebar"
      className="h-10 shrink-0 flex items-center justify-between px-3 border-b border-zv-line/45 bg-zv-canvas text-zv-primary select-none"
      style={{
        ...DRAG_STYLE,
        paddingLeft: isMac ? '76px' : undefined,
        paddingRight: showOverlayPadding ? '140px' : undefined,
      }}
    >
      {/* Left: Minimal Sidebar Toggle (only visible when sidebar is collapsed) */}
      <div className="flex items-center gap-2 min-w-0" style={NO_DRAG_STYLE}>
        <button
          type="button"
          data-testid="titlebar-toggle-sidebar"
          onClick={() => handleAction('view.toggleSidebar')}
          className={`inline-flex items-center justify-center w-7 h-7 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-all cursor-pointer ${
            isSidebarOpen ? 'opacity-0 pointer-events-none w-0 overflow-hidden' : 'opacity-100'
          }`}
          title={t('titlebar.toggleSidebar')}
          aria-pressed={isSidebarOpen}
        >
          <Icon
            name={isSidebarOpen ? 'chrome.layout-sidebar-left-collapse' : 'chrome.layout-sidebar-left'}
            size={15}
          />
        </button>
        {activeWorkspace?.name && surfaceMode === 'ide' ? (
          <span className="text-[12px] font-medium text-zv-secondary truncate max-w-[180px]">
            {activeWorkspace.name}
          </span>
        ) : null}
      </div>

      {/* Right: Chat | IDE Switcher leading the utility controls (no duplicate Settings icon) */}
      <div className="flex items-center gap-1.5" style={NO_DRAG_STYLE}>
        {showIdeToggle && (
          <>
            <div
              data-testid="workspace-ide-mode-toggle"
              className="inline-flex items-center gap-0.5 rounded-full border border-zv-line/60 bg-zv-sunken/80 p-0.5 text-[11.5px]"
            >
              <button
                type="button"
                data-testid="mode-switch-chat"
                onClick={() => {
                  setWorkspaceSurfaceMode('chat');
                  if (activeSurface !== 'workspace') openSurface('workspace');
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-medium transition-all cursor-pointer ${
                  surfaceMode === 'chat'
                    ? 'bg-zv-raised text-zv-primary shadow-zv-sm'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="Chat Mode"
              >
                <IconMessageCircle size={12} />
                <span>{t('common.chat')}</span>
              </button>
              <button
                type="button"
                data-testid="mode-switch-ide"
                onClick={() => {
                  setWorkspaceSurfaceMode('ide');
                  if (activeSurface !== 'workspace') openSurface('workspace');
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-medium transition-all cursor-pointer ${
                  surfaceMode === 'ide'
                    ? 'bg-zv-raised text-zv-primary shadow-zv-sm'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
                title="IDE Mode (Explorer + CodeMirror 6+ + Terminal + Agent Chat)"
              >
                <IconCode size={12} />
                <span>IDE</span>
              </button>
            </div>

            <span className="w-px h-3.5 bg-zv-line/60 mx-0.5" aria-hidden="true" />
          </>
        )}

        <PluginSlot name="titlebar-right" />

        <button
          type="button"
          data-testid="titlebar-find-in-page"
          onClick={() => handleAction('view.findInPage')}
          className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
          title={t('titlebar.findInPage')}
        >
          <Icon name="chrome.search" size={14} />
        </button>

        <button
          type="button"
          data-testid="titlebar-kanban-trigger"
          onClick={() => openSurface(activeSurface === 'kanban' ? 'workspace' : 'kanban')}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            activeSurface === 'kanban'
              ? 'text-zv-accent bg-zv-accent-soft'
              : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
          }`}
          title={t('kanban.title')}
          aria-label={t('kanban.title')}
          aria-pressed={activeSurface === 'kanban'}
        >
          <IconLayoutKanban size={14} stroke={1.5} />
        </button>

        <button
          type="button"
          data-testid="titlebar-toggle-right-rail"
          onClick={() => toggleRightRail()}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            isRightRailOpen
              ? 'text-zv-primary bg-zv-hover'
              : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
          }`}
          title={t('titlebar.toggleRightRail')}
          aria-pressed={isRightRailOpen}
        >
          <Icon
            name={isRightRailOpen ? 'chrome.layout-sidebar-right-collapse' : 'chrome.layout-sidebar-right'}
            size={14}
          />
        </button>

        <button
          type="button"
          data-testid="titlebar-toggle-hud"
          onClick={() => handleAction('view.toggleHud')}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            isHudMode
              ? 'text-zv-accent bg-zv-accent-soft'
              : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
          }`}
          title={t('titlebar.toggleHud')}
          aria-pressed={isHudMode}
        >
          <Icon name="chrome.layout-dashboard" size={14} />
        </button>
      </div>
    </header>
  );
};
