import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconTerminal,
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
  setSplitRatioAction,
  startHorizontalDrag,
  MIN_PANE_WIDTH,
  MAX_PANE_WIDTH,
  MIN_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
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
  const { isRightPaneOpen, rightPanelTab, rightPaneWidth, splitRatio } = layout;

  const [composerPrompt, setComposerPrompt] = useState('');
  const [isMaximized, setIsMaximized] = useState(false);
  const [isDraggingResize, setIsDraggingResize] = useState(false);
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const rightPaneContainerRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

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
    dragCleanupRef.current?.();
    setIsDraggingResize(true);
    const startW = rightPaneContainerRef.current?.getBoundingClientRect().width ?? rightPaneWidth;
    const workspaceWidth = workspaceRootRef.current?.getBoundingClientRect().width ?? 900;
    const maxAllowed = Math.min(MAX_PANE_WIDTH, Math.max(MIN_PANE_WIDTH, workspaceWidth - 290));
    dragCleanupRef.current = startHorizontalDrag(
      e.clientX,
      (deltaX) => {
        const nextW = Math.min(Math.max(startW - deltaX, MIN_PANE_WIDTH), maxAllowed);
        setRightPaneWidthAction(nextW);
      },
      () => {
        dragCleanupRef.current = null;
        setIsDraggingResize(false);
      },
    );
  };

  const handleSplitResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const containerWidth = splitContainerRef.current?.clientWidth ?? 0;
    if (containerWidth <= 0) return;
    dragCleanupRef.current?.();
    setIsDraggingResize(true);
    const startRatio = splitRatio;
    dragCleanupRef.current = startHorizontalDrag(
      e.clientX,
      (deltaX) => {
        const nextRatio = Math.min(
          Math.max(startRatio + deltaX / containerWidth, MIN_SPLIT_RATIO),
          MAX_SPLIT_RATIO,
        );
        setSplitRatioAction(nextRatio);
      },
      () => {
        dragCleanupRef.current = null;
        setIsDraggingResize(false);
      },
    );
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
    <div
      ref={workspaceRootRef}
      className="flex-1 min-w-0 h-full flex overflow-hidden bg-zv-canvas relative"
    >
      {/* Pointer-drag shield overlay when dragging splitter */}
      {isDraggingResize && (
        <div
          data-testid="workspace-horizontal-drag-shield"
          className="fixed inset-0 z-50 cursor-col-resize select-none pointer-events-auto"
        />
      )}

      {/* Central Area: Single Pane or Side-by-Side Dual Split Screen */}
      <div className="flex-1 min-w-[240px] h-full flex flex-col overflow-hidden relative">
        <div ref={splitContainerRef} className="flex-1 flex overflow-hidden">
          {/* Primary Active Session Pane */}
          <div
            style={splitSessionId ? { width: `${splitRatio * 100}%` } : undefined}
            className={
              splitSessionId
                ? 'h-full shrink-0 min-w-[200px] flex flex-col overflow-hidden'
                : 'flex-1 h-full flex flex-col overflow-hidden'
            }
          >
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
            <>
              <div
                role="separator"
                aria-orientation="vertical"
                data-testid="split-chat-resize-handle"
                onMouseDown={handleSplitResizeStart}
                className="group relative w-[7px] -ml-[3px] -mr-[3px] h-full cursor-col-resize flex items-stretch justify-center shrink-0 z-30 select-none"
              >
                <div className="w-px h-full bg-zv-line group-hover:w-[2px] group-hover:bg-zv-primary/50 group-active:w-[2px] group-active:bg-zv-primary/80 transition-all" />
              </div>
              <div className="flex-1 min-w-[200px] h-full flex flex-col overflow-hidden animate-in fade-in duration-150">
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
            </>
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
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            data-testid="right-panel-resize-handle"
            onMouseDown={handleResizeStart}
            style={{ transition: 'none' }}
            className="group relative w-[7px] -ml-[3px] -mr-[3px] h-full cursor-col-resize flex items-stretch justify-center shrink-0 z-30 select-none"
          >
            <div className="w-px h-full bg-zv-line group-hover:w-[2px] group-hover:bg-zv-primary/50 group-active:w-[2px] group-active:bg-zv-primary/80 transition-all" />
          </div>

          <div
            ref={rightPaneContainerRef}
            style={{
              width: isMaximized ? '75%' : `${rightPaneWidth}px`,
              maxWidth: isMaximized ? '75%' : 'calc(100% - 280px)',
              transition: 'none',
            }}
            className="flex h-full shrink-0 min-w-[240px] select-none overflow-hidden"
          >
            <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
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
        </>
      )}

      {/* Persistent Right Icon Rail: Slim, crisp, borderless icon navigation */}
      <aside
        data-testid="workspace-right-rail"
        className="w-10 h-full bg-zv-canvas border-l border-zv-line flex flex-col justify-between items-center py-2.5 shrink-0 select-none z-20"
      >
        <div className="flex flex-col items-center gap-1.5 w-full px-1">
          {(
            [
              {
                id: 'terminal' as RightRailTab,
                testId: 'rail-btn-terminal',
                label: `${t('common.terminal')} (Ctrl+Shift+B)`,
                aria: t('common.terminal'),
                Icon: IconTerminal,
              },
              {
                id: 'files' as RightRailTab,
                testId: 'rail-btn-files',
                label: t('common.files'),
                aria: t('common.files'),
                Icon: IconFolder,
              },
              {
                id: 'browser' as RightRailTab,
                testId: 'rail-btn-browser',
                label: t('commandPalette.action.openBrowser'),
                aria: t('commandPalette.action.openBrowser'),
                Icon: IconWorld,
              },
              {
                id: 'changes' as RightRailTab,
                testId: 'rail-btn-changes',
                label: t('commandPalette.action.openChanges'),
                aria: t('commandPalette.action.openChanges'),
                Icon: IconGitBranch,
              },
              {
                id: 'session' as RightRailTab,
                testId: 'rail-btn-session',
                label: t('workspace.sessionDetails'),
                aria: t('workspace.sessionDetails'),
                Icon: IconLayoutSidebar,
              },
            ] as const
          ).map(({ id, testId, label, aria, Icon }) => {
            const isActive = isRightPaneOpen && rightPanelTab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={testId}
                onClick={() => handleToggleTool(id)}
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-zv-raised text-zv-primary'
                    : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={label}
                aria-label={aria}
              >
                <Icon size={16} stroke={1.4} />
              </button>
            );
          })}
        </div>

        {/* Bottom Toggle Indicator */}
        <div className="flex flex-col items-center w-full px-1">
          <button
            type="button"
            data-testid="rail-btn-toggle"
            onClick={toggleRightPane}
            className={`w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isRightPaneOpen ? 'text-zv-primary hover:bg-zv-hover' : 'text-zv-muted/60 hover:text-zv-primary hover:bg-zv-hover'
            }`}
            title={t('commandPalette.action.toggleRightPanel')}
            aria-label={t('commandPalette.action.toggleRightPanel')}
          >
            <IconLayoutColumns size={15} stroke={1.4} />
          </button>
        </div>
      </aside>
    </div>
  );
};
