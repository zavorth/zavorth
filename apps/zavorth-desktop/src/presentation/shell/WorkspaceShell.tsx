import React, { useState } from 'react';
import { Titlebar } from './Titlebar';
import { SidebarRail } from '@/presentation/zones/sidebar/SidebarRail';
import { UnifiedWorkspace } from '@/presentation/zones/workspace/UnifiedWorkspace';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { ContextRail } from '@/presentation/zones/rail/ContextRail';

export const WorkspaceShell: React.FC = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isRailOpen, setIsRailOpen] = useState(true);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#18181b] text-[#f4f4f5] overflow-hidden">
      {/* Titlebar */}
      <Titlebar />

      {/* Main 4-Zone Workspace Grid */}
      <div className="flex flex-1 overflow-hidden">
        {/* Zone 1: Sidebar Rail */}
        {isSidebarOpen && <SidebarRail />}

        {/* Central Core: Adaptive Workspace + Floating 2-Line Composer */}
        <main className="flex-1 flex flex-col h-full overflow-hidden bg-[#18181b]">
          <UnifiedWorkspace />
          <TwoLineComposer />
        </main>

        {/* Zone 4: Context & Runtime Rail */}
        {isRailOpen && <ContextRail />}
      </div>
    </div>
  );
};
