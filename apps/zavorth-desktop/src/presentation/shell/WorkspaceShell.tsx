import React, { useState } from 'react';
import { Titlebar } from './Titlebar';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#131416] text-[#ededef] overflow-hidden">
      {/* Discreet Window Titlebar */}
      <Titlebar />

      {/* Main Workspace Body */}
      <div className="flex flex-1 overflow-hidden">
        {isSidebarOpen && (
          <SidebarRail onToggleCollapse={() => setIsSidebarOpen(false)} />
        )}
        <main className="flex-1 flex overflow-hidden">
          <UnifiedWorkspace />
        </main>
      </div>
    </div>
  );
};
