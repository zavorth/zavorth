import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { MarketplaceView } from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { BotsStudioView } from '@/presentation/zones/bots/BotsStudioView';
import { VoiceIsland } from '@/presentation/zones/voice/VoiceIsland';
import { initRuntimeSync } from '@/core/session/SessionBus';
import {
  startVoiceDictation,
  stopVoiceDictation,
} from '@/core/voice/VoiceDictationController';
import {
  activeSurfaceStore,
  closeMarketplace,
  closeBotsStudio,
  desktopMarketplaceOperations,
} from '@/core/marketplace/MarketplaceBus';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const activeSurface = useStore(activeSurfaceStore);

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  useEffect(() => {
    // The dictation belongs to the window, not to a surface: the shortcut
    // has to reach the microphone whatever the operator is looking at.
    startVoiceDictation();
    return () => {
      stopVoiceDictation();
    };
  }, []);

  return (
    <div className="flex h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      {/* Zone 1: Sidebar (Reaches all the way to top of window) */}
      {isSidebarOpen && (
        <SidebarRail onToggleCollapse={() => setIsSidebarOpen(false)} />
      )}

      {/* Main Surface: Unified Workspace, Marketplace View, or Sovereign Bots Studio */}
      <main className="flex-1 flex overflow-hidden">
        {activeSurface === 'marketplace' ? (
          <MarketplaceView
            operations={desktopMarketplaceOperations}
            onNavigateBack={closeMarketplace}
            className="flex-1"
          />
        ) : activeSurface === 'bots' ? (
          <BotsStudioView
            onNavigateBack={closeBotsStudio}
            className="flex-1"
          />
        ) : (
          <UnifiedWorkspace />
        )}
      </main>

      {/* The voice island floats above every surface */}
      <VoiceIsland />
    </div>
  );
};
