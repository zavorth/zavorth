import React, { useState } from 'react';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane } from './DevPreviewPane';
import { SessionDetailsCard } from './SessionDetailsCard';

export const UnifiedWorkspace: React.FC = () => {
  const [isBrowserOpen, setIsBrowserOpen] = useState(true);

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[#161519]">
      {/* Central Chat Column (Messages + Composer docked at bottom) */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[460px]">
        <ChatStreamView
          onToggleBrowser={() => setIsBrowserOpen(!isBrowserOpen)}
          isBrowserOpen={isBrowserOpen}
        />
        <TwoLineComposer />
      </div>

      {/* Right Side Panes: Stacked Browser + Session Details (Claude Desktop Exact) */}
      {isBrowserOpen && (
        <div className="w-[460px] h-full flex flex-col shrink-0 border-l border-[#23222a]">
          {/* Top Half: Browser / Terminal Pane */}
          <div className="h-[55%] flex flex-col overflow-hidden">
            <DevPreviewPane onClose={() => setIsBrowserOpen(false)} />
          </div>

          {/* Bottom Half: Session Details Card */}
          <div className="h-[45%] flex flex-col overflow-hidden">
            <SessionDetailsCard onClose={() => setIsBrowserOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
};
