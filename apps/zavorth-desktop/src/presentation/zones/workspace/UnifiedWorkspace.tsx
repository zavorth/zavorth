import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { atom } from 'nanostores';
import { ChatStreamView } from './ChatStreamView';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { WorkspaceConversationsView } from '@/presentation/zones/conversations/WorkspaceConversationsView';
import { useConversationText } from '@/presentation/zones/conversations/conversationsI18n';
import { DevPreviewPane, type RightRailTab } from './DevPreviewPane';
import { TrajectoryInspectorDrawer } from './TrajectoryInspectorDrawer';
import type { ThinkingStep } from './thinking/ThinkingStepNode';
import type { ToolCallExecution, WorkspaceMessage } from '@/core/session/types';
import {
  $activeReasoningTelemetry,
  $sessionTokenomicsHistory,
  type ReasoningTelemetry,
  type TurnTokenomicsRecord,
} from '@/core/tokens/tokenomicsStore';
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
import { studioStateStore } from '@/core/studio/StudioGateway';
import {
  $workspaceLayout,
  toggleRightPane,
  openRightPaneTab as openWorkspaceRightPaneTab,
  closeRightPane as closeWorkspaceRightPane,
  openSecondaryRightPaneTab,
  closeSecondaryRightPane,
  setRightPaneWidthAction,
  setSplitRatioAction,
  setRightPaneSplitRatioAction,
  startHorizontalDrag,
  startVerticalDrag,
  MIN_PANE_WIDTH,
  MAX_PANE_WIDTH,
  MIN_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_RIGHT_PANE_SPLIT_RATIO,
  MAX_RIGHT_PANE_SPLIT_RATIO,
} from '@/core/workspace/workspaceLayoutStorage';

export const workspaceConversationModeStore = atom<'classic' | 'conversations'>('classic');

interface TrajectoryInspectorState {
  readonly isOpen: boolean;
  readonly turnId?: string;
  readonly toolCalls?: readonly ToolCallExecution[];
  readonly telemetry?: ReasoningTelemetry | null;
  readonly tokenomicsRecord?: TurnTokenomicsRecord | null;
}

function isThinkingStep(value: unknown): value is ThinkingStep {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof (value as { id?: unknown }).id === 'string' &&
    'label' in value &&
    typeof (value as { label?: unknown }).label === 'string'
  );
}

function isToolCallExecution(value: unknown): value is ToolCallExecution {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof (value as { id?: unknown }).id === 'string' &&
    'toolName' in value &&
    typeof (value as { toolName?: unknown }).toolName === 'string'
  );
}

function synthesizeRecordFromMessage(
  sessionId: string,
  msg: WorkspaceMessage,
): TurnTokenomicsRecord | null {
  if (!msg.tokenomics) return null;
  const inputTokens = msg.tokenomics.promptTokens ?? 0;
  const outputTokens = (msg.tokenomics.completionTokens ?? 0) + (msg.tokenomics.reasoningTokens ?? 0);
  const cacheReadTokens = msg.tokenomics.cacheReadTokens ?? 0;
  const totalTokens = inputTokens + outputTokens + cacheReadTokens;
  return {
    turnId: msg.id,
    sessionId,
    model: msg.tokenomics.modelName,
    usage: {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens: 0,
      totalTokens,
    },
    savings: {
      originalTokens: totalTokens,
      compactedTokens: totalTokens,
      savedTokens: 0,
      savingsPercentage: 0,
      compressionTechnique: 'none',
    },
    projections: {
      contextLimitTokens: 200_000,
      usedTokens: totalTokens,
      remainingTokens: Math.max(0, 200_000 - totalTokens),
      usagePercentage: Math.min(100, Math.round((totalTokens / 200_000) * 100)),
      exhaustionRisk: 'low',
    },
    costUsd: (msg.tokenomics.costCents ?? 0) / 100,
    durationMs: msg.tokenomics.durationMs ?? msg.thinkingDurationMs ?? 0,
    timestamp: msg.timestamp,
  };
}

export const UnifiedWorkspace: React.FC = () => {
  const t = useTranslator();
  const activeSessionId = useStore(activeSessionIdStore);
  const splitSessionId = useStore(splitSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);
  void activeSession;

  const layout = useStore($workspaceLayout);
  const { secondaryRightPanelTab, splitRatio, rightPaneSplitRatio } = layout;
  const isRightPaneOpen = useStore(rightRailOpenStore);
  const rightPanelTab = useStore(rightRailTabStore);
  const rightPaneWidth = useStore(rightRailWidthStore);
  const isMaximized = useStore(rightRailMaximizedStore);
  const conversationMode = useStore(workspaceConversationModeStore);
  const convT = useConversationText();

  const [composerPrompt, setComposerPrompt] = useState('');
  const [isDraggingResize, setIsDraggingResize] = useState(false);
  const [isDraggingVerticalResize, setIsDraggingVerticalResize] = useState(false);
  const [trajectoryInspector, setTrajectoryInspector] = useState<TrajectoryInspectorState>({
    isOpen: false,
  });

  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const rightPaneContainerRef = useRef<HTMLElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const openRightPaneTab = (tab: RightRailTab): void => {
    rightRailTabStore.set(tab);
    setRightRailOpen(true);
    openWorkspaceRightPaneTab(tab);
  };

  const closeRightPane = (): void => {
    setRightRailOpen(false);
    closeWorkspaceRightPane();
  };

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  // Keep the original workspace shortcut bus and the shell rail bus in sync.
  useEffect(() => {
    setRightRailOpen(layout.isRightPaneOpen);
  }, [layout.isRightPaneOpen]);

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

  const studioState = useStore(studioStateStore);
  useEffect(() => {
    if (studioState.isOpen) {
      openRightPaneTab('studio');
    }
  }, [studioState.isOpen]);

  const handleToggleTool = (tab: RightRailTab) => {
    if (isRightPaneOpen && rightPanelTab === tab && !secondaryRightPanelTab) {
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

  const handleInspectToolCall = (tool?: unknown) => {
    const history = $sessionTokenomicsHistory.get();
    const activeTelemetry = $activeReasoningTelemetry.get();

    const stepId = isThinkingStep(tool)
      ? tool.id
      : isToolCallExecution(tool)
      ? tool.id
      : undefined;

    let matchedSessionId = activeSessionId;
    let matchedMessage: WorkspaceMessage | undefined;

    if (stepId) {
      for (const sess of allSessions) {
        for (const msg of sess.messages) {
          const calls = msg.toolCalls ?? [];
          const hasMatch = calls.some(
            (tc, idx) => (tc.id ?? `tc-${idx}-${tc.toolName}`) === stepId,
          );
          if (hasMatch) {
            matchedSessionId = sess.id;
            matchedMessage = msg;
            break;
          }
        }
        if (matchedMessage) break;
      }
    }

    if (!matchedMessage && activeSession) {
      for (let i = activeSession.messages.length - 1; i >= 0; i -= 1) {
        const candidate = activeSession.messages[i];
        if (candidate && candidate.role === 'assistant') {
          matchedMessage = candidate;
          break;
        }
      }
    }

    const turnId = matchedMessage?.id ?? activeTelemetry?.turnId;
    const resolvedRecord =
      (turnId ? history.find((rec) => rec.turnId === turnId) : undefined) ??
      (matchedMessage ? synthesizeRecordFromMessage(matchedSessionId, matchedMessage) : null) ??
      [...history].reverse().find((rec) => rec.sessionId === matchedSessionId) ??
      null;

    const resolvedTelemetry =
      activeTelemetry &&
      ((turnId && activeTelemetry.turnId === turnId) ||
        activeTelemetry.sessionId === matchedSessionId)
        ? activeTelemetry
        : null;

    let toolCalls: readonly ToolCallExecution[] = matchedMessage?.toolCalls ?? [];
    if (toolCalls.length === 0) {
      if (isToolCallExecution(tool)) {
        toolCalls = [tool];
      } else if (isThinkingStep(tool)) {
        const args: Record<string, unknown> = {};
        if (tool.path) args.path = tool.path;
        if (tool.command) args.command = tool.command;
        if (tool.query) args.query = tool.query;
        toolCalls = [
          {
            id: tool.id,
            toolName: tool.shortName ?? tool.label,
            args,
            status: tool.status === 'running' ? 'running' : 'success',
            result: tool.output,
          },
        ];
      }
    }

    setTrajectoryInspector({
      isOpen: true,
      turnId,
      toolCalls,
      telemetry: resolvedTelemetry,
      tokenomicsRecord: resolvedRecord,
    });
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
        setRightRailWidth(nextW);
      },
      () => {
        dragCleanupRef.current = null;
        setIsDraggingResize(false);
      },
    );
  };

  const handleVerticalSplitResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    const containerHeight = rightPaneContainerRef.current?.clientHeight ?? 0;
    if (containerHeight <= 0) return;
    dragCleanupRef.current?.();
    setIsDraggingVerticalResize(true);
    const startRatio = rightPaneSplitRatio;
    dragCleanupRef.current = startVerticalDrag(
      e.clientY,
      (deltaY) => {
        const nextRatio = Math.min(
          Math.max(startRatio + deltaY / containerHeight, MIN_RIGHT_PANE_SPLIT_RATIO),
          MAX_RIGHT_PANE_SPLIT_RATIO,
        );
        setRightPaneSplitRatioAction(nextRatio);
      },
      () => {
        dragCleanupRef.current = null;
        setIsDraggingVerticalResize(false);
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
    rightRailMaximizedStore.set(!isMaximized);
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
      {/* Pointer-drag shield overlay when dragging horizontal splitter */}
      {isDraggingResize && (
        <div
          data-testid="workspace-horizontal-drag-shield"
          className="fixed inset-0 z-50 cursor-col-resize select-none pointer-events-auto"
        />
      )}

      {/* Pointer-drag shield overlay when dragging vertical stacked pane splitter */}
      {isDraggingVerticalResize && (
        <div
          data-testid="workspace-vertical-drag-shield"
          className="fixed inset-0 z-50 cursor-row-resize select-none pointer-events-auto"
        />
      )}

      {/* Central Area: Classic Split View or Conversations View */}
      <div className="flex-1 min-w-[240px] h-full flex flex-col overflow-hidden relative">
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
              activeRightTab={!splitSessionId ? rightPanelTab : null}
              isRightPaneOpen={!splitSessionId && isRightPaneOpen}
              onToggleRightTab={!splitSessionId ? handleToggleTool : undefined}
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
                  activeRightTab={rightPanelTab}
                  isRightPaneOpen={isRightPaneOpen}
                  onToggleRightTab={handleToggleTool}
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
          </>
        )}
      </div>

      {/* Right Tool Panel: Expands conditionally when isRightPaneOpen is true */}
      {isRightPaneOpen && (
        <>
          <div
            role="separator"
            aria-orientation="vertical"
            data-testid="right-panel-resize-handle"
            onMouseDown={handleResizeStart}
            title={t('workspace.rightRail.resizeTooltip')}
            style={{ transition: 'none' }}
            className="group relative w-[7px] -ml-[3px] -mr-[3px] h-full cursor-col-resize flex items-stretch justify-center shrink-0 z-30 select-none"
          >
            <div className="w-px h-full bg-zv-line group-hover:w-[2px] group-hover:bg-zv-primary/50 group-active:w-[2px] group-active:bg-zv-primary/80 transition-all" />
          </div>

          <aside
            ref={rightPaneContainerRef}
            aria-label={t('workspace.rightRail.ariaLabel')}
            data-testid="desktop-right-rail"
            style={{
              width: isMaximized ? '75%' : `${rightPaneWidth}px`,
              maxWidth: isMaximized ? '75%' : 'calc(100% - 280px)',
              transition: 'none',
            }}
            className="flex flex-col h-full shrink-0 min-w-[240px] select-none overflow-hidden"
          >
            {secondaryRightPanelTab ? (
              <>
                {/* Top Stacked Pane */}
                <div
                  style={{ height: `${rightPaneSplitRatio * 100}%` }}
                  className="w-full shrink-0 min-h-[120px] flex flex-col overflow-hidden"
                >
                  <DevPreviewPane
                    activeTab={rightPanelTab}
                    onTabChange={openRightPaneTab}
                    onClose={() => {
                      // Top pane closed: promote secondary pane to primary
                      openRightPaneTab(secondaryRightPanelTab);
                      closeSecondaryRightPane();
                    }}
                    onToggleSplit={() => closeSecondaryRightPane()}
                    onToggleExpand={handleToggleExpand}
                    isMaximized={isMaximized}
                    isDraggingParent={isDraggingResize || isDraggingVerticalResize}
                    isStacked={true}
                  />
                </div>

                {/* Horizontal Drag Splitter separating top & bottom */}
                <div
                  role="separator"
                  aria-orientation="horizontal"
                  data-testid="right-pane-vertical-splitter"
                  onMouseDown={handleVerticalSplitResizeStart}
                  className="group relative h-[7px] -mt-[3px] -mb-[3px] w-full cursor-row-resize flex items-center justify-center shrink-0 z-30 select-none"
                >
                  <div className="h-px w-full bg-zv-line group-hover:h-[2px] group-hover:bg-zv-primary/50 group-active:h-[2px] group-active:bg-zv-primary/80 transition-all" />
                </div>

                {/* Bottom Stacked Pane */}
                <div className="flex-1 w-full min-h-[120px] flex flex-col overflow-hidden">
                  <DevPreviewPane
                    activeTab={secondaryRightPanelTab}
                    onTabChange={openSecondaryRightPaneTab}
                    onClose={() => closeSecondaryRightPane()}
                    onToggleSplit={() => closeSecondaryRightPane()}
                    isMaximized={false}
                    isDraggingParent={isDraggingResize || isDraggingVerticalResize}
                    isStacked={true}
                    isSecondaryPane={true}
                  />
                </div>
              </>
            ) : (
              <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
                <DevPreviewPane
                  activeTab={rightPanelTab}
                  onTabChange={openRightPaneTab}
                  onClose={closeRightPane}
                  onToggleSplit={() => {
                    const fallbackSecondary: RightRailTab =
                      rightPanelTab === 'browser' ? 'terminal' : 'browser';
                    openSecondaryRightPaneTab(fallbackSecondary);
                  }}
                  onToggleExpand={handleToggleExpand}
                  isMaximized={isMaximized}
                  isDraggingParent={isDraggingResize || isDraggingVerticalResize}
                  isStacked={false}
                />
              </div>
            )}
          </aside>
        </>
      )}

      <TrajectoryInspectorDrawer
        isOpen={trajectoryInspector.isOpen}
        onClose={() => setTrajectoryInspector((prev) => ({ ...prev, isOpen: false }))}
        turnId={trajectoryInspector.turnId}
        toolCalls={trajectoryInspector.toolCalls}
        telemetry={trajectoryInspector.telemetry}
        tokenomicsRecord={trajectoryInspector.tokenomicsRecord}
      />
    </div>
  );
};
