import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane, type RightRailTab } from './DevPreviewPane';
import {
  activeSessionIdStore,
  splitSessionIdStore,
  setSplitSession,
  sessionsStore,
} from '@/core/session/SessionBus';

export const UnifiedWorkspace: React.FC = () => {
  const activeSessionId = useStore(activeSessionIdStore);
  const splitSessionId = useStore(splitSessionIdStore);
  const sessions = useStore(sessionsStore);

  const [isRightPaneOpen, setIsRightPaneOpen] = useState(true);
  const [rightPanelTab, setRightPanelTab] = useState<RightRailTab>('files');
  const [composerPrompt, setComposerPrompt] = useState('');

  const handleReplyQuote = (text: string) => {
    setComposerPrompt(`> ${text}\n\n`);
  };

  const handleTriggerPick = () => {
    setIsRightPaneOpen(true);
    setRightPanelTab('feed');
  };

  const handleToggleSplit = () => {
    if (splitSessionId) {
      setSplitSession(null);
    } else {
      // Pick another session to split with
      const other = sessions.find((s) => s.id !== activeSessionId);
      if (other) {
        setSplitSession(other.id);
      }
    }
  };

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-[#161519]">
      {/* Central Area: Single Pane or Side-by-Side Dual Split Screen */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[460px] relative">
        <div className="flex-1 flex overflow-hidden">
          {/* Primary Active Session Pane */}
          <div className="flex-1 h-full flex flex-col overflow-hidden">
            <ChatStreamView
              sessionId={activeSessionId}
              isSplitPane={false}
              onToggleSplit={handleToggleSplit}
              onToggleBrowser={() => {
                setIsRightPaneOpen(true);
                setRightPanelTab('feed');
              }}
              isBrowserOpen={isRightPaneOpen && rightPanelTab === 'feed'}
              onToggleSession={() => {
                setIsRightPaneOpen(true);
                setRightPanelTab('session');
              }}
              isSessionOpen={isRightPaneOpen && rightPanelTab === 'session'}
              onReplyText={handleReplyQuote}
            />
          </div>

          {/* Secondary Split Session Pane (Alt+Click on Sidebar or Split Button) */}
          {splitSessionId && (
            <div className="flex-1 h-full flex flex-col overflow-hidden border-l border-[#24232c] animate-in fade-in duration-150">
              <ChatStreamView
                sessionId={splitSessionId}
                isSplitPane={true}
                onCloseSplit={() => setSplitSession(null)}
                onToggleSplit={handleToggleSplit}
                onToggleBrowser={() => {
                  setIsRightPaneOpen(true);
                  setRightPanelTab('feed');
                }}
                isBrowserOpen={isRightPaneOpen && rightPanelTab === 'feed'}
                onToggleSession={() => {
                  setIsRightPaneOpen(true);
                  setRightPanelTab('session');
                }}
                isSessionOpen={isRightPaneOpen && rightPanelTab === 'session'}
                onReplyText={handleReplyQuote}
              />
            </div>
          )}
        </div>

        {/* Unified Bottom Composer */}
        <TwoLineComposer
          initialPrompt={composerPrompt}
          onTriggerPick={handleTriggerPick}
        />
      </div>

      {/* Right Side Panel: Multi-Tab Container (Feed, Terminal, Studio, Session) */}
      {isRightPaneOpen && (
        <div className="w-[440px] h-full flex flex-col shrink-0 border-l border-[#23222a] animate-in fade-in duration-100">
          <DevPreviewPane
            activeTab={rightPanelTab}
            onTabChange={setRightPanelTab}
            onClose={() => setIsRightPaneOpen(false)}
            onToggleSplit={handleToggleSplit}
          />
        </div>
      )}
    </div>
  );
};
