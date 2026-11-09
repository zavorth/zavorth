import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { sessionsStore, activeSessionIdStore } from '@/core/session/SessionBus';
import { ChatStreamView } from './ChatStreamView';
import { EmptySessionView } from './EmptySessionView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane } from './DevPreviewPane';
import { SessionDetailsCard } from './SessionDetailsCard';

export const UnifiedWorkspace: React.FC = () => {
  const [isBrowserOpen, setIsBrowserOpen] = useState(true);
  const [composerPrompt, setComposerPrompt] = useState('');
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);

  const activeSession = sessions.find((s) => s.id === activeSessionId);
  const isSessionEmpty = !activeSession || activeSession.messages.length === 0;

  const handleReplyQuote = (text: string) => {
    setComposerPrompt(`> ${text}\n\n`);
  };

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[#161519]">
      {/* Central Chat Column (Messages or Empty Mascot + Composer docked at bottom) */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[460px] relative">
        {isSessionEmpty ? (
          <EmptySessionView />
        ) : (
          <ChatStreamView
            onToggleBrowser={() => setIsBrowserOpen(!isBrowserOpen)}
            isBrowserOpen={isBrowserOpen}
            onReplyText={handleReplyQuote}
          />
        )}
        <TwoLineComposer initialPrompt={composerPrompt} />
      </div>

      {/* Right Side Panes: Stacked Browser + Session Details */}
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
