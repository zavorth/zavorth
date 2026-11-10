import React, { useState, useEffect } from 'react';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { initRuntimeSync } from '@/core/session/SessionBus';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  useEffect(() => {
    void initRuntimeSync();
  }, []);

  return (
    <div className="flex h-screen w-screen bg-[#141316] text-[#f0edf5] overflow-hidden select-none">
      {/* Zone 1: Sidebar (Reaches all the way to top of window) */}
      {isSidebarOpen && (
        <SidebarRail onToggleCollapse={() => setIsSidebarOpen(false)} />
      )}

      {/* Main Workspace (Unified Chat + Browser/Session split panes) */}
      <main className="flex-1 flex overflow-hidden">
        <UnifiedWorkspace />
      </main>
    </div>
  );
};
