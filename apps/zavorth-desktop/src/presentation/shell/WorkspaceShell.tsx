import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { MarketplaceView } from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { BotCreatorView } from '@/presentation/zones/bots/BotCreatorView';
import { ScheduleView } from '@/presentation/zones/schedule/ScheduleView';
import { SettingsModal } from '@/presentation/zones/settings/SettingsModal';
import { ProvidersSettingsPanel } from '@/presentation/zones/settings/panels/ProvidersSettingsPanel';
import { CommandPaletteModal } from './CommandPaletteModal';
import { $providersList } from '@/core/providers/ProvidersBus';
import { initRuntimeSync, saveBot, spawnBotSession, setSelectedBotId, editingBotStore } from '@/core/session/SessionBus';
import { activeSurfaceStore, closeSurface } from '@/core/shell/SurfaceBus';
import { openSettings, closeSettings, openSettingsFromLink } from '@/core/settings/SettingsBus';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import {
  $workspaceLayout,
  adjustUiScaleAction,
  resetUiScaleAction,
} from '@/core/workspace/workspaceLayoutStorage';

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

  // Global UI Zoom synchronizer
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.zoom = String(workspaceLayout.uiScale);
    }
  }, [workspaceLayout.uiScale]);

  // Global shortcuts:
  // - Ctrl+, or Cmd+, opens settings modal
  // - Ctrl+K or Cmd+K opens global command palette
  // - Ctrl/Cmd + = / + zooms in
  // - Ctrl/Cmd + - zooms out
  // - Ctrl/Cmd + 0 resets zoom
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        openSettings();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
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
