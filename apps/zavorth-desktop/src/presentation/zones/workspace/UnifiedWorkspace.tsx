import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { atom } from 'nanostores';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { WorkspaceConversationsView } from '@/presentation/zones/conversations/WorkspaceConversationsView';
import { useConversationText } from '@/presentation/zones/conversations/conversationsI18n';
import { DevPreviewPane, type RightRailTab } from './DevPreviewPane';

export const workspaceConversationModeStore = atom<'classic' | 'conversations'>('classic');
import {
  activeSessionIdStore,
  splitSessionIdStore,
  setSplitSession,
  sessionsStore,
  botSessionsStore,
} from '@/core/session/SessionBus';
import {
  rightRailMaximizedStore,
  rightRailOpenStore,
  rightRailTabStore,
  rightRailWidthStore,
  setRightRailOpen,
  setRightRailWidth,
} from '@/core/shell/LayoutBus';
import { onOpenWidgetInRail } from '@/core/prism/widgetsStore';

export const UnifiedWorkspace: React.FC = () => {
  const t = useTranslator();
  const activeSessionId = useStore(activeSessionIdStore);
  const splitSessionId = useStore(splitSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);

  const isRightPaneOpen = useStore(rightRailOpenStore);
  const isRightPaneVisible = isRightPaneOpen;
  const rightPanelTab = useStore(rightRailTabStore);
  const [composerPrompt, setComposerPrompt] = useState('');
  const rightPaneWidth = useStore(rightRailWidthStore);
  const isMaximized = useStore(rightRailMaximizedStore);
  const conversationMode = useStore(workspaceConversationModeStore);
  const convT = useConversationText();

  const setIsRightPaneOpen = (open: boolean): void => setRightRailOpen(open);
  const setRightPanelTab = (tab: RightRailTab): void => rightRailTabStore.set(tab);

  useEffect(() => {
    return onOpenWidgetInRail(() => {
      setIsRightPaneOpen(true);
      setRightPanelTab('widget');
    });
  }, []);

  const handleReplyQuote = (text: string) => {
    setComposerPrompt(`> ${text}\n\n`);
  };

  const handleTriggerPick = () => {
    setIsRightPaneOpen(true);
    setRightPanelTab('feed');
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightPaneWidth;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const delta = startX - moveEvt.clientX;
      setRightRailWidth(startW + delta);
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleToggleExpand = () => {
    rightRailMaximizedStore.set(!isMaximized);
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
    <div className="flex-1 h-full flex overflow-hidden bg-zv-canvas">
      {/* Central Area: Classic Split View or 3-Column Conversations View */}
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[460px] relative">
        <div className="flex items-center justify-end border-b border-zv-line bg-zv-canvas px-3 py-1">
          <button
            type="button"
            data-testid="workspace-conversations-toggle"
            aria-pressed={conversationMode === 'conversations'}
            onClick={() =>
              workspaceConversationModeStore.set(
                conversationMode === 'conversations' ? 'classic' : 'conversations',
              )
            }
            className="rounded border border-zv-line px-2 py-0.5 text-[11px] font-medium text-zv-secondary hover:bg-zv-raised hover:text-zv-primary"
          >
            {conversationMode === 'conversations' ? t('action.back') : convT('conversations.navLabel')}
          </button>
        </div>
        {conversationMode === 'conversations' ? (
          <WorkspaceConversationsView />
        ) : (
          <>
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
            <div className="flex-1 h-full flex flex-col overflow-hidden border-l border-zv-line animate-in fade-in duration-150">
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
          </>
        )}
      </div>

      {/* Right Side Panel: Multi-Tab Container with Drag Resize */}
      {isRightPaneVisible && (
        <div className="flex h-full shrink-0 select-none">
          {/* Resize Separator Handle */}
          <div
            onMouseDown={handleResizeStart}
            className="w-1 cursor-col-resize hover:bg-zv-accent-solid/60 active:bg-zv-accent-solid transition-colors bg-zv-raised shrink-0"
            title={t('workspace.rightRail.resizeTooltip')}
          />

          <aside
            aria-label={t('workspace.rightRail.ariaLabel')}
            data-testid="desktop-right-rail"
            style={{ width: isMaximized ? '820px' : `${rightPaneWidth}px` }}
            className="h-full flex flex-col shrink-0 overflow-hidden"
          >
            <DevPreviewPane
              activeTab={rightPanelTab}
              onTabChange={setRightPanelTab}
              onClose={() => setIsRightPaneOpen(false)}
              onToggleSplit={handleToggleSplit}
              onToggleExpand={handleToggleExpand}
              isMaximized={isMaximized}
            />
          </aside>
        </div>
      )}
    </div>
  );
};
