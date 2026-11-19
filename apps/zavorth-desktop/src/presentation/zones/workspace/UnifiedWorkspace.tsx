import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane, type RightRailTab } from './DevPreviewPane';
import {
  activeSessionIdStore,
  splitSessionIdStore,
  setSplitSession,
  sessionsStore,
  botSessionsStore,
} from '@/core/session/SessionBus';
import { onOpenWidgetInRail } from '@/core/prism/widgetsStore';

export const UnifiedWorkspace: React.FC = () => {
  const activeSessionId = useStore(activeSessionIdStore);
  const splitSessionId = useStore(splitSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);

  const [isRightPaneOpen, setIsRightPaneOpen] = useState(true);
  const isRightPaneVisible = isRightPaneOpen;
  const [rightPanelTab, setRightPanelTab] = useState<RightRailTab>('files');
  const [stackedPanelTab, setStackedPanelTab] = useState<RightRailTab | null>(null);
  const [composerPrompt, setComposerPrompt] = useState('');
  const [rightPaneWidth, setRightPaneWidth] = useState(660);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isDraggingResize, setIsDraggingResize] = useState(false);

  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'B') {
        e.preventDefault();
        setIsRightPaneOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  const handleReplyQuote = (text: string) => {
    setComposerPrompt(`> ${text}\n\n`);
  };

  const handleTriggerPick = () => {
    setIsRightPaneOpen(true);
    setRightPanelTab('browser');
  };

  const handleOpenTerminal = () => {
    setIsRightPaneOpen(true);
    setRightPanelTab('terminal');
  };

  const handleOpenFiles = () => {
    setIsRightPaneOpen(true);
    setRightPanelTab('files');
  };

  const handleInspectToolCall = (_tool?: unknown) => {
    setIsRightPaneOpen(true);
    setRightPanelTab('changes');
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingResize(true);
    const startX = e.clientX;
    const startW = rightPaneWidth;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const delta = startX - moveEvt.clientX;
      const nextW = Math.min(Math.max(startW + delta, 400), 920);
      setRightPaneWidth(nextW);
    };

    const onMouseUp = () => {
      setIsDraggingResize(false);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleToggleExpand = () => {
    setIsMaximized((prev) => !prev);
  };

  const handleToggleSplit = () => {
    if (splitSessionId) {
      setSplitSession(null);
    } else {
      const other = sessions.find((s) => s.id !== activeSessionId);
      if (other) {
        setSplitSession(other.id);
      }
    }
  };

  return (
    <div className="flex-1 h-full flex overflow-hidden bg-zv-canvas relative">
      {/* Pointer-drag shield overlay when dragging splitter */}
      {isDraggingResize && (
        <div
          data-testid="workspace-horizontal-drag-shield"
          className="fixed inset-0 z-50 cursor-col-resize select-none pointer-events-auto"
        />
      )}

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
                setRightPanelTab('browser');
              }}
              isBrowserOpen={isRightPaneOpen && (rightPanelTab === 'browser' || rightPanelTab === 'feed')}
              onToggleSession={() => {
                setIsRightPaneOpen(true);
                setRightPanelTab('session');
              }}
              isSessionOpen={isRightPaneOpen && rightPanelTab === 'session'}
              onReplyText={handleReplyQuote}
              onOpenTerminal={handleOpenTerminal}
              onOpenFiles={handleOpenFiles}
              onInspectToolCall={handleInspectToolCall}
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
                  setRightPanelTab('browser');
                }}
                isBrowserOpen={isRightPaneOpen && (rightPanelTab === 'browser' || rightPanelTab === 'feed')}
                onToggleSession={() => {
                  setIsRightPaneOpen(true);
                  setRightPanelTab('session');
                }}
                isSessionOpen={isRightPaneOpen && rightPanelTab === 'session'}
                onReplyText={handleReplyQuote}
                onOpenTerminal={handleOpenTerminal}
                onOpenFiles={handleOpenFiles}
                onInspectToolCall={handleInspectToolCall}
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

      {/* Right Side Panel: Multi-Tab / 2-Pane Stack Container with Drag Resize */}
      {isRightPaneVisible && (
        <div className="flex h-full shrink-0 select-none">
          {/* Resize Separator Handle with Zero Transition on Divider Geometry */}
          <div
            data-testid="right-panel-resize-handle"
            onMouseDown={handleResizeStart}
            style={{ transition: 'none' }}
            className="w-1 cursor-col-resize hover:bg-zv-accent-solid/60 active:bg-zv-accent-solid transition-none bg-zv-raised shrink-0 z-30"
            title="Drag to resize right panel"
          />

          <div
            style={{
              width: isMaximized ? '820px' : `${rightPaneWidth}px`,
              transition: 'none',
            }}
            className="h-full flex flex-col shrink-0 overflow-hidden"
          >
            <DevPreviewPane
              activeTab={rightPanelTab}
              stackedTab={stackedPanelTab}
              onTabChange={setRightPanelTab}
              onStackedTabChange={setStackedPanelTab}
              onClose={() => setIsRightPaneOpen(false)}
              onToggleSplit={handleToggleSplit}
              onToggleExpand={handleToggleExpand}
              isMaximized={isMaximized}
              isDraggingParent={isDraggingResize}
            />
          </div>
        </div>
      )}
    </div>
  );
};
