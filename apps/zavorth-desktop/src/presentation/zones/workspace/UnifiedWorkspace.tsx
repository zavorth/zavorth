import React, { useState } from 'react';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane } from './DevPreviewPane';
import { SessionDetailsCard } from './SessionDetailsCard';

export const UnifiedWorkspace: React.FC = () => {
  const [isBrowserOpen, setIsBrowserOpen] = useState(true);

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[#16171a]">
      {/* Central Chat Column (Messages + Composer docked at bottom) */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[460px]">
        <ChatStreamView
          onToggleBrowser={() => setIsBrowserOpen(!isBrowserOpen)}
          isBrowserOpen={isBrowserOpen}
        />
        <TwoLineComposer />
      </div>

      {/* Right Side Panes: Stacked Browser + Session Details (Harness Studio Exact) */}
      {isBrowserOpen && (
        <div className="w-[500px] h-full flex flex-col shrink-0 border-l border-[#22242a]">
          {/* Top Half: Browser Pane */}
          <div className="h-[60%] flex flex-col overflow-hidden">
            <DevPreviewPane onClose={() => setIsBrowserOpen(false)} />
          </div>

          {/* Bottom Half: Session Details Card */}
          <div className="h-[40%] flex flex-col overflow-hidden">
            <SessionDetailsCard />
          </div>
        </div>
      )}
    </div>
  );
};
