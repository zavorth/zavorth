import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { MarketplaceView } from '@zavorth/ui';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { initRuntimeSync } from '@/core/session/SessionBus';
import {
  activeSurfaceStore,
  closeMarketplace,
  desktopMarketplaceOperations,
} from '@/core/marketplace/MarketplaceBus';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const activeSurface = useStore(activeSurfaceStore);

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  return (
    <div className="flex h-screen w-screen bg-zv-canvas text-zv-primary overflow-hidden select-none">
      {/* Zone 1: Sidebar (Reaches all the way to top of window) */}
      {isSidebarOpen && (
        <SidebarRail onToggleCollapse={() => setIsSidebarOpen(false)} />
      )}

      {/* Main Surface: Unified Workspace or Marketplace View */}
      <main className="flex-1 flex overflow-hidden">
        {activeSurface === 'marketplace' ? (
          <MarketplaceView
            operations={desktopMarketplaceOperations}
            onNavigateBack={closeMarketplace}
            className="flex-1"
          />
        ) : (
          <UnifiedWorkspace />
        )}
      </main>
    </div>
  );
};
