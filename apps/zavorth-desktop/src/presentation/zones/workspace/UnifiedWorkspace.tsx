import React, { useState } from 'react';
import { ChatStreamView } from './ChatStreamView';
import { DevPreviewPane } from './DevPreviewPane';

export const UnifiedWorkspace: React.FC = () => {
  const [isPreviewOpen, setIsPreviewOpen] = useState(true);

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[#18181b]">
      {/* Primary Area: Conversation Stream */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[420px]">
        <ChatStreamView />
      </div>

      {/* Adaptive Secondary Pane: DevPreview */}
      {isPreviewOpen && (
        <div className="flex-1 h-full max-w-[50%] min-w-[360px] flex">
          <DevPreviewPane onClose={() => setIsPreviewOpen(false)} />
        </div>
      )}
    </div>
  );
};
