import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { MarketplaceView } from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { BotCreatorView } from '@/presentation/zones/bots/BotCreatorView';
import { SettingsSurface } from '@/presentation/zones/settings/SettingsSurface';
import { initRuntimeSync, saveBot, spawnBotSession, setSelectedBotId, editingBotStore } from '@/core/session/SessionBus';
import { activeSurfaceStore, closeSurface } from '@/core/shell/SurfaceBus';
import { openSettingsFromLink } from '@/core/settings/SettingsBus';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const activeSurface = useStore(activeSurfaceStore);
  const editingBot = useStore(editingBotStore);

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  useEffect(() => {
    openSettingsFromLink();
  }, []);

  return (
    <div className="flex h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      {/* Zone 1: Sidebar (Reaches all the way to top of window) */}
      {isSidebarOpen && (
        <SidebarRail onToggleCollapse={() => setIsSidebarOpen(false)} />
      )}

      {/* Main Surface: Unified Workspace, Marketplace View, Bot Creator or Settings */}
      <main className="flex-1 flex overflow-hidden">
        {activeSurface === 'marketplace' ? (
          <MarketplaceView
            operations={desktopMarketplaceOperations}
            onNavigateBack={closeSurface}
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
        ) : activeSurface === 'settings' ? (
          <SettingsSurface className="flex-1" />
        ) : (
          <UnifiedWorkspace />
        )}
      </main>
    </div>
  );
};
