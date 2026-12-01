import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { MarketplaceView } from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { BotCreatorView } from '@/presentation/zones/bots/BotCreatorView';
import { ScheduleView } from '@/presentation/zones/schedule/ScheduleView';
import { SwarmRoomsView } from '@/presentation/zones/rooms/SwarmRoomsView';
import { UsageAndCostsView } from '@/presentation/zones/usage/UsageAndCostsView';
import { CapabilitiesHubView } from '@/presentation/zones/capabilities/CapabilitiesHubView';
import { ArtifactsLibraryView } from '@/presentation/zones/artifacts/ArtifactsLibraryView';
import { SettingsModal } from '@/presentation/zones/settings/SettingsModal';
import { ProvidersSettingsPanel } from '@/presentation/zones/settings/panels/ProvidersSettingsPanel';
import { CommandPaletteModal } from './CommandPaletteModal';
import { $providersList } from '@/core/providers/ProvidersBus';
import {
  activeSessionIdStore,
  botSessionsStore,
  createNewSession,
  editingBotStore,
  initRuntimeSync,
  saveBot,
  sessionsStore,
  setActiveSession,
  setSelectedBotId,
  spawnBotSession,
} from '@/core/session/SessionBus';
import {
  activeSurfaceStore,
  closeSurface,
  openSurface,
  recordSessionNavigation,
  registerSessionNavigationHandlers,
  type DesktopSurface,
} from '@/core/shell/SurfaceBus';
import { openSettings, closeSettings, openSettingsFromLink } from '@/core/settings/SettingsBus';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import {
  $workspaceLayout,
  adjustUiScaleAction,
  resetUiScaleAction,
  toggleRightPane,
} from '@/core/workspace/workspaceLayoutStorage';
import { keybindingsStore, matchesKeybinding } from '@/core/settings/KeybindingsBus';

export function hasExplicitDesktopSurfaceDeepLink(search: string): boolean {
  const params = new URLSearchParams(search);
  return (
    params.has('surface') ||
    params.has('settings') ||
    params.has('tab') ||
    params.has('onboarding')
  );
}

export function shouldAutoOpenDesktopOnboarding(
  search: string,
  activeSurface: DesktopSurface,
  openedFromLink: boolean,
): boolean {
  return (
    !openedFromLink &&
    !hasExplicitDesktopSurfaceDeepLink(search) &&
    activeSurface === 'workspace'
  );
}

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isHoverPeeking, setIsHoverPeeking] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  const activeSurface = useStore(activeSurfaceStore);
  const editingBot = useStore(editingBotStore);
  const providersList = useStore($providersList);
  const workspaceLayout = useStore($workspaceLayout);

  const activeProvidersCount = useMemo(
    () => providersList.filter((p) => p.enabled).length,
    [providersList]
  );

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  useEffect(() => {
    openSettingsFromLink();
  }, []);

  // Synchronize session selection changes with SurfaceBus navigation history
  useEffect(() => {
    const unregisterHandlers = registerSessionNavigationHandlers({
      getSessionId: () => activeSessionIdStore.get(),
      setSessionId: (sessionId) => {
        if (!sessionId) {
          activeSessionIdStore.set('');
          return;
        }
        const sessionExists =
          sessionsStore.get().some((s) => s.id === sessionId) ||
          botSessionsStore.get().some((s) => s.id === sessionId);
        if (sessionExists) {
          setActiveSession(sessionId);
        }
      },
    });

    const initialSessionId = activeSessionIdStore.get();
    if (initialSessionId) {
      recordSessionNavigation(initialSessionId);
    }

    const unsubscribeSession = activeSessionIdStore.listen((nextSessionId) => {
      recordSessionNavigation(nextSessionId);
    });

    return () => {
      unsubscribeSession();
      unregisterHandlers();
    };
  }, []);

  // Global UI Zoom synchronizer
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.zoom = String(workspaceLayout.uiScale);
    }
  }, [workspaceLayout.uiScale]);

  // Global shortcuts driven by KeybindingsBus + UI zoom shortcuts:
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      const bindings = keybindingsStore.get();
      if (matchesKeybinding(e, bindings.openSettings)) {
        e.preventDefault();
        openSettings();
      } else if (matchesKeybinding(e, bindings.commandPalette)) {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (matchesKeybinding(e, bindings.toggleRightPanel)) {
        e.preventDefault();
        toggleRightPane();
      } else if (matchesKeybinding(e, bindings.newSession)) {
        e.preventDefault();
        const hasOpenModal =
          activeSurfaceStore.get() === 'settings' ||
          (typeof document !== 'undefined' &&
            document.querySelector('[aria-modal="true"]') !== null);
        if (hasOpenModal) {
          return;
        }
        setIsCommandPaletteOpen(false);
        openSurface('workspace');
        void createNewSession().catch((err: unknown) => {
          console.error('[WorkspaceShell] Failed to create new session via shortcut:', err);
        });
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        adjustUiScaleAction(0.1);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        adjustUiScaleAction(-0.1);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        resetUiScaleAction();
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  // Edge hover-peek detection: when sidebar is closed, moving pointer <= 14px reveals sidebar overlay
  useEffect(() => {
    if (isSidebarOpen) {
      setIsHoverPeeking(false);
      return;
    }

    const handlePointerMove = (e: MouseEvent) => {
      if (e.clientX <= 14) {
        setIsHoverPeeking(true);
      } else if (isHoverPeeking && e.clientX > 274) {
        setIsHoverPeeking(false);
      }
    };

    window.addEventListener('mousemove', handlePointerMove);
    return () => window.removeEventListener('mousemove', handlePointerMove);
  }, [isSidebarOpen, isHoverPeeking]);

  return (
    <div className="flex flex-col h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      <div className="flex-1 flex overflow-hidden relative">
        {/* Edge Hover-Peek Detector Strip (Trigger on <= 14px) */}
        {!isSidebarOpen && (
          <div
            className="fixed left-0 top-0 bottom-0 w-[14px] z-30 pointer-events-auto cursor-e-resize"
            onMouseEnter={() => setIsHoverPeeking(true)}
            data-testid="edge-hover-trigger"
          />
        )}

        {/* Floating Hover-Peek Overlay (Revealed smoothly without shifting centered workspace) */}
        {!isSidebarOpen && isHoverPeeking && (
          <div
            className="fixed left-0 top-0 bottom-0 z-40 shadow-2xl transition-transform duration-200 ease-out bg-zv-canvas"
            onMouseLeave={() => setIsHoverPeeking(false)}
            data-testid="hover-peek-sidebar"
          >
            <SidebarRail
              onToggleCollapse={() => {
                setIsHoverPeeking(false);
                setIsSidebarOpen(false);
              }}
              onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            />
          </div>
        )}

        {/* Zone 1: Sidebar (Standard Pinned Rail) */}
        {isSidebarOpen && (
          <SidebarRail
            onToggleCollapse={() => setIsSidebarOpen(false)}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          />
        )}

        {/* Main Surface: Unified Workspace, Marketplace View, Bot Creator, Scheduled */}
        <main className="flex-1 flex overflow-hidden">
          {activeSurface === 'marketplace' ? (
            <MarketplaceView
              operations={desktopMarketplaceOperations}
              onNavigateBack={closeSurface}
              renderProviders={(query) => <ProvidersSettingsPanel externalSearchQuery={query ?? ''} />}
              activeProvidersCount={activeProvidersCount}
              className="flex-1"
            />
          ) : activeSurface === 'bots' ? (
            <BotCreatorView
              editingBot={editingBot}
              onNavigateBack={() => {
                editingBotStore.set(null);
                closeSurface();
              }}
              onBotCreated={(bot) => {
                saveBot(bot);
                setSelectedBotId(bot.id);
                void spawnBotSession(bot.id);
                editingBotStore.set(null);
                closeSurface();
              }}
              onBotUpdated={(bot) => {
                saveBot(bot);
                editingBotStore.set(null);
                closeSurface();
              }}
              className="flex-1"
            />
          ) : activeSurface === 'scheduled' ? (
            <ScheduleView
              onNavigateBack={closeSurface}
              className="flex-1"
            />
          ) : activeSurface === 'usage' ? (
            <UsageAndCostsView
              onNavigateBack={closeSurface}
              className="flex-1"
            />
          ) : activeSurface === 'capabilities' ? (
            <CapabilitiesHubView
              onNavigateBack={closeSurface}
              className="flex-1"
            />
          ) : activeSurface === 'artifacts' ? (
            <ArtifactsLibraryView
              onNavigateBack={closeSurface}
              className="flex-1"
            />
          ) : activeSurface === 'rooms' ? (
            <SwarmRoomsView
              onNavigateBack={closeSurface}
              className="flex-1"
            />
          ) : (
            <UnifiedWorkspace />
          )}
        </main>
      </div>

      {/* Global Command Palette Modal (Ctrl+K / Cmd+K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
      />

      {/* Settings Modal (Modern Pop-up Overlay) */}
      <SettingsModal
        isOpen={activeSurface === 'settings'}
        onClose={closeSettings}
      />
    </div>
  );
};
