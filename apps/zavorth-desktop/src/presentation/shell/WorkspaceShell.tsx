import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { MarketplaceView } from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { BotCreatorView } from '@/presentation/zones/bots/BotCreatorView';
import { ScheduleView } from '@/presentation/zones/schedule/ScheduleView';
import { SettingsModal } from '@/presentation/zones/settings/SettingsModal';
import { ProvidersSettingsPanel } from '@/presentation/zones/settings/panels/ProvidersSettingsPanel';
import { $providersList } from '@/core/providers/ProvidersBus';
import { initRuntimeSync, saveBot, spawnBotSession, setSelectedBotId, editingBotStore } from '@/core/session/SessionBus';
import { activeSurfaceStore, closeSurface } from '@/core/shell/SurfaceBus';
import { openSettings, closeSettings, openSettingsFromLink } from '@/core/settings/SettingsBus';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const activeSurface = useStore(activeSurfaceStore);
  const editingBot = useStore(editingBotStore);
  const providersList = useStore($providersList);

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

  // Global shortcut: Ctrl+, or Cmd+, opens settings modal
  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        openSettings();
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  return (
    <div className="flex h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      {/* Zone 1: Sidebar (Reaches all the way to top of window) */}
      {isSidebarOpen && (
        <SidebarRail onToggleCollapse={() => setIsSidebarOpen(false)} />
      )}

      {/* Main Surface: Unified Workspace, Marketplace View, Bot Creator */}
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

      {/* Settings Modal (Modern Pop-up Overlay) */}
      <SettingsModal
        isOpen={activeSurface === 'settings'}
        onClose={closeSettings}
      />
    </div>
  );
};
