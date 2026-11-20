import React, { useState, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconTerminal2,
  IconFolder,
  IconWorld,
  IconGitBranch,
  IconLayoutSidebar,
  IconLayoutColumns,
} from '@tabler/icons-react';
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
import {
  $workspaceLayout,
  toggleRightPane,
  openRightPaneTab,
  closeRightPane,
  setRightPaneWidthAction,
} from '@/core/workspace/workspaceLayoutStorage';

export const UnifiedWorkspace: React.FC = () => {
  const t = useTranslator();
  const activeSessionId = useStore(activeSessionIdStore);
  const splitSessionId = useStore(splitSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);

  const layout = useStore($workspaceLayout);
  const { isRightPaneOpen, rightPanelTab, rightPaneWidth } = layout;

  const [composerPrompt, setComposerPrompt] = useState('');
  const [isMaximized, setIsMaximized] = useState(false);
  const [isDraggingResize, setIsDraggingResize] = useState(false);

  useEffect(() => {
    const handleGlobalKeys = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'B') {
        e.preventDefault();
        toggleRightPane();
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  useEffect(() => {
    return onOpenWidgetInRail(() => {
      openRightPaneTab('widget');
    });
  }, []);

  const handleToggleTool = (tab: RightRailTab) => {
    if (isRightPaneOpen && rightPanelTab === tab) {
      closeRightPane();
    } else {
      openRightPaneTab(tab);
    }
  };

  const handleReplyQuote = (text: string) => {
    setComposerPrompt(`> ${text}\n\n`);
  };

  const handleTriggerPick = () => {
    handleToggleTool('browser');
  };

  const handleOpenTerminal = () => {
    handleToggleTool('terminal');
  };

  const handleOpenFiles = () => {
    handleToggleTool('files');
  };

  const handleInspectToolCall = (_tool?: unknown) => {
    openRightPaneTab('changes');
  };

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingResize(true);
    const startX = e.clientX;
    const startW = rightPaneWidth;

    const onMouseMove = (moveEvt: MouseEvent) => {
      const delta = startX - moveEvt.clientX;
      const nextW = Math.min(Math.max(startW + delta, 360), 920);
      setRightPaneWidthAction(nextW);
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
      <div className="flex-1 h-full flex flex-col overflow-hidden min-w-[340px] relative">
        <div className="flex-1 flex overflow-hidden">
          {/* Primary Active Session Pane */}
          <div className="flex-1 h-full flex flex-col overflow-hidden">
            <ChatStreamView
              sessionId={activeSessionId}
              isSplitPane={false}
              onToggleSplit={handleToggleSplit}
              onToggleBrowser={() => handleToggleTool('browser')}
              isBrowserOpen={isRightPaneOpen && rightPanelTab === 'browser'}
              onToggleSession={() => handleToggleTool('session')}
              isSessionOpen={isRightPaneOpen && rightPanelTab === 'session'}
              onReplyText={handleReplyQuote}
              onOpenTerminal={handleOpenTerminal}
              onOpenFiles={handleOpenFiles}
              onInspectToolCall={handleInspectToolCall}
            />
          </div>

          {/* Secondary Split Session Pane */}
          {splitSessionId && (
            <div className="flex-1 h-full flex flex-col overflow-hidden border-l border-zv-line animate-in fade-in duration-150">
              <ChatStreamView
                sessionId={splitSessionId}
                isSplitPane={true}
                onCloseSplit={() => setSplitSession(null)}
                onToggleSplit={handleToggleSplit}
                onToggleBrowser={() => handleToggleTool('browser')}
                isBrowserOpen={isRightPaneOpen && rightPanelTab === 'browser'}
                onToggleSession={() => handleToggleTool('session')}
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

      {/* Right Tool Panel: Expands conditionally when isRightPaneOpen is true */}
      {isRightPaneOpen && (
        <div className="flex h-full shrink-0 select-none">
          {/* Resize Separator Handle */}
          <div
            data-testid="right-panel-resize-handle"
            onMouseDown={handleResizeStart}
            style={{ transition: 'none' }}
            className="w-px cursor-col-resize hover:w-1 hover:bg-zv-accent-solid/60 active:bg-zv-accent-solid transition-colors bg-zv-line/60 shrink-0 z-30"
            title="Drag to resize right panel"
          />

          <div
            style={{
              width: isMaximized ? '820px' : `${rightPaneWidth}px`,
              maxWidth: isMaximized ? '70vw' : '46vw',
              transition: 'none',
            }}
            className="h-full flex flex-col shrink-0 overflow-hidden"
          >
            <DevPreviewPane
              activeTab={rightPanelTab}
              onTabChange={openRightPaneTab}
              onClose={closeRightPane}
              onToggleExpand={handleToggleExpand}
              isMaximized={isMaximized}
              isDraggingParent={isDraggingResize}
            />
          </div>
        </div>
      )}

      {/* Persistent Right Icon Rail: Always accessible to open/close tools */}
      <aside
        data-testid="workspace-right-rail"
        className="w-11 h-full bg-zv-canvas border-l border-zv-line flex flex-col justify-between items-center py-2 shrink-0 select-none z-20"
      >
        <div className="flex flex-col items-center gap-1 w-full px-1">
          {/* Terminal */}
          <button
            type="button"
            data-testid="rail-btn-terminal"
            onClick={() => handleToggleTool('terminal')}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen && rightPanelTab === 'terminal'
                ? 'bg-zv-raised text-zv-accent border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={`${t('common.terminal')} (Ctrl+Shift+B)`}
            aria-label={t('common.terminal')}
          >
            <IconTerminal2 size={16} />
          </button>

          {/* Files */}
          <button
            type="button"
            data-testid="rail-btn-files"
            onClick={() => handleToggleTool('files')}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen && rightPanelTab === 'files'
                ? 'bg-zv-raised text-zv-accent border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('common.files')}
            aria-label={t('common.files')}
          >
            <IconFolder size={16} />
          </button>

          {/* Browser */}
          <button
            type="button"
            data-testid="rail-btn-browser"
            onClick={() => handleToggleTool('browser')}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen && rightPanelTab === 'browser'
                ? 'bg-zv-raised text-zv-accent border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('commandPalette.action.openBrowser')}
            aria-label={t('commandPalette.action.openBrowser')}
          >
            <IconWorld size={16} />
          </button>

          {/* Changes */}
          <button
            type="button"
            data-testid="rail-btn-changes"
            onClick={() => handleToggleTool('changes')}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen && rightPanelTab === 'changes'
                ? 'bg-zv-raised text-zv-accent border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('commandPalette.action.openChanges')}
            aria-label={t('commandPalette.action.openChanges')}
          >
            <IconGitBranch size={16} />
          </button>

          {/* Session Overview */}
          <button
            type="button"
            data-testid="rail-btn-session"
            onClick={() => handleToggleTool('session')}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen && rightPanelTab === 'session'
                ? 'bg-zv-raised text-zv-accent border border-zv-line shadow-xs'
                : 'text-zv-secondary hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('workspace.sessionDetails')}
            aria-label={t('workspace.sessionDetails')}
          >
            <IconLayoutSidebar size={16} />
          </button>
        </div>

        {/* Bottom Toggle Indicator */}
        <div className="flex flex-col items-center gap-1 w-full px-1">
          <button
            type="button"
            data-testid="rail-btn-toggle"
            onClick={toggleRightPane}
            className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen ? 'text-zv-accent hover:bg-zv-hover' : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('commandPalette.action.toggleRightPanel')}
            aria-label={t('commandPalette.action.toggleRightPanel')}
          >
            <IconLayoutColumns size={15} />
          </button>
        </div>
      </aside>
    </div>
  );
};
