import React, { useState } from 'react';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <div className="flex h-screen w-screen bg-[#131416] text-[#ededef] overflow-hidden select-none">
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
