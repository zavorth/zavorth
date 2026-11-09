import React, { useState } from 'react';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane } from './DevPreviewPane';
import { SessionDetailsCard } from './SessionDetailsCard';

export const UnifiedWorkspace: React.FC = () => {
  const [isBrowserOpen, setIsBrowserOpen] = useState(true);
  const [isSessionOpen, setIsSessionOpen] = useState(true);
  const [composerPrompt, setComposerPrompt] = useState('');

  const handleReplyQuote = (text: string) => {
    setComposerPrompt(`> ${text}\n\n`);
  };

  const handleTriggerPick = () => {
    setIsBrowserOpen(true);
    setComposerPrompt((prev) => `${prev.trim()} [Pick: Click element in DevPreview] `.trimStart());
  };

  const isAnyRightPaneOpen = isBrowserOpen || isSessionOpen;

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[#161519]">
      {/* Central Chat Column (Messages + Slim Composer docked at bottom) */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[460px] relative">
        <ChatStreamView
          onToggleBrowser={() => setIsBrowserOpen(!isBrowserOpen)}
          isBrowserOpen={isBrowserOpen}
          onToggleSession={() => setIsSessionOpen(!isSessionOpen)}
          isSessionOpen={isSessionOpen}
          onReplyText={handleReplyQuote}
        />
        <TwoLineComposer
          initialPrompt={composerPrompt}
          onTriggerPick={handleTriggerPick}
        />
      </div>

      {/* Right Side Panes: Stacked Browser + Session Details (Harness Studio app-dark.png Exact) */}
      {isAnyRightPaneOpen && (
        <div className="w-[440px] h-full flex flex-col shrink-0 border-l border-[#23222a]">
          {/* Top Half: Browser Pane */}
          {isBrowserOpen && (
            <div className={isSessionOpen ? 'h-[52%] flex flex-col overflow-hidden' : 'h-full flex flex-col overflow-hidden'}>
              <DevPreviewPane onClose={() => setIsBrowserOpen(false)} />
            </div>
          )}

          {/* Bottom Half: Session Details Card */}
          {isSessionOpen && (
            <div className={isBrowserOpen ? 'h-[48%] flex flex-col overflow-hidden' : 'h-full flex flex-col overflow-hidden'}>
              <SessionDetailsCard onClose={() => setIsSessionOpen(false)} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
