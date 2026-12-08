import React, { useState, useEffect, useMemo, useRef } from 'react';
import { atom } from 'nanostores';
import { useStore } from '@nanostores/react';

export const workspaceConversationModeStore = atom<'classic' | 'conversations'>('classic');
import { ChatStreamView } from './ChatStreamView';
import { TurnProgressPill } from './TurnProgressPill';
import { ZavorthMascot } from '@/presentation/components/ZavorthMascot';
import { TwoLineComposer } from '@/presentation/zones/composer/TwoLineComposer';
import { DevPreviewPane, type RightRailTab } from './DevPreviewPane';
import { TrajectoryInspectorDrawer } from './TrajectoryInspectorDrawer';
import { WorkspaceConversationsView } from '@/presentation/zones/conversations/WorkspaceConversationsView';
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
  isStreamingStore,
} from '@/core/session/SessionBus';
import { chatMessagesStore, chatSessionIdStore, chatStreamingStore } from '@/core/gateway/GatewayStores';
import { onOpenWidgetInRail } from '@/core/prism/widgetsStore';
import { studioStateStore } from '@/core/studio/StudioGateway';
import { $composerContextInjection, setComposerQuote } from '@/core/workspace/surfaceNavigationStore';
import {
  setActiveSidePanelState,
  type AmbientSurfaceKind,
} from '@/core/workspace/ambientPanelContext';
import {
  $workspaceLayout,
  toggleRightPane,
  openRightPaneTab,
  closeRightPane,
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
  const conversationMode = useStore(workspaceConversationModeStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const splitSessionId = useStore(splitSessionIdStore);
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = [...sessions, ...botSessions];
  const activeSession = allSessions.find((s) => s.id === activeSessionId);
  const gatewayMessages = useStore(chatMessagesStore);
  const gatewaySessionId = useStore(chatSessionIdStore);
  const isSessionStreaming = useStore(isStreamingStore);
  const isChatStreaming = useStore(chatStreamingStore) || isSessionStreaming;
  const activeSpecialistCount = (activeSession?.subagents ?? []).filter(
    (subagent) => subagent.status === 'running' || subagent.status === 'spawning',
  ).length;
  const activeStepLabel = useMemo(() => {
    const messages = activeSession?.messages ?? [];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const msg = messages[i];
      if (msg && msg.role === 'assistant') {
        const runningTool = msg.toolCalls?.find((tc) => tc.status === 'running');
        return runningTool?.toolName;
      }
    }
    return undefined;
  }, [activeSession?.messages]);

  const activeMessageCount =
    gatewaySessionId === activeSessionId && gatewayMessages.length > 0
      ? gatewayMessages.length
      : (activeSession?.messages.length ?? 0);
  const isChatEmpty = activeMessageCount === 0;

  const [mascotPhase, setMascotPhase] = useState<'visible' | 'exiting' | 'hidden'>(
    isChatEmpty ? 'visible' : 'hidden',
  );
  const prevEmptyRef = useRef<{ sessionId: string | null; empty: boolean }>({
    sessionId: activeSessionId,
    empty: isChatEmpty,
  });

  useEffect(() => {
    const prev = prevEmptyRef.current;
    prevEmptyRef.current = { sessionId: activeSessionId, empty: isChatEmpty };

    if (isChatEmpty) {
      setMascotPhase('visible');
      return;
    }

    if (prev.sessionId === activeSessionId && prev.empty && !isChatEmpty) {
      setMascotPhase('exiting');
      const timer = window.setTimeout(() => {
        setMascotPhase('hidden');
      }, 660);
      return () => window.clearTimeout(timer);
    }

    setMascotPhase('hidden');
    return undefined;
  }, [activeSessionId, isChatEmpty]);

  const layout = useStore($workspaceLayout);
  const {
    isRightPaneOpen,
    rightPanelTab,
    secondaryRightPanelTab,
    rightPaneWidth,
    splitRatio,
    rightPaneSplitRatio,
  } = layout;

  const [composerPrompt, setComposerPrompt] = useState('');
  const [focusedChatPane, setFocusedChatPane] = useState<'primary' | 'split'>('primary');
  const [isMaximized, setIsMaximized] = useState(false);
  const [isDraggingResize, setIsDraggingResize] = useState(false);
  const [isDraggingVerticalResize, setIsDraggingVerticalResize] = useState(false);
  const [trajectoryInspector, setTrajectoryInspector] = useState<TrajectoryInspectorState>({
    isOpen: false,
  });

  useEffect(() => {
    const handleOpenTrajectory = (): void => {
      setTrajectoryInspector((prev) => ({ ...prev, isOpen: true }));
    };
    window.addEventListener('zavorth:open-trajectory-inspector', handleOpenTrajectory);
    return () => {
      window.removeEventListener('zavorth:open-trajectory-inspector', handleOpenTrajectory);
    };
  }, []);

  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const rightPaneContainerRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const normalized: AmbientSurfaceKind | null =
      rightPanelTab === 'feed'
        ? 'browser'
        : rightPanelTab === 'browser' ||
            rightPanelTab === 'studio' ||
            rightPanelTab === 'files' ||
            rightPanelTab === 'changes' ||
            rightPanelTab === 'terminal' ||
            rightPanelTab === 'sources' ||
            rightPanelTab === 'widget'
          ? rightPanelTab
          : null;
    setActiveSidePanelState({
      isOpen: isRightPaneOpen,
      activeTab: isRightPaneOpen ? normalized : null,
    });
  }, [isRightPaneOpen, rightPanelTab]);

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

  const studioState = useStore(studioStateStore);
  useEffect(() => {
    if (studioState.isOpen) {
      openRightPaneTab('studio');
    }
  }, [studioState.isOpen]);

  const composerInjection = useStore($composerContextInjection);
  useEffect(() => {
    if (!composerInjection) return;
    setComposerPrompt((prev) => {
      const base = prev.trim();
      return base ? `${composerInjection.text}\n\n${base}` : `${composerInjection.text}\n\n`;
    });
    const input = document.querySelector('[data-testid="composer-input"]');
    if (input instanceof HTMLElement) {
      input.focus();
    }
  }, [composerInjection]);

  const handleToggleTool = (tab: RightRailTab) => {
    if (isRightPaneOpen && rightPanelTab === tab && !secondaryRightPanelTab) {
      closeRightPane();
    } else {
      openRightPaneTab(tab);
    }
  };

  const handleReplyQuote = (text: string) => {
    setComposerQuote({ text });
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
    setIsMaximized((prev) => !prev);
  };

  useEffect(() => {
    if (splitSessionId) {
      setFocusedChatPane('split');
    } else {
      setFocusedChatPane('primary');
    }
  }, [splitSessionId]);

  const effectiveComposerSessionId =
    focusedChatPane === 'split' && splitSessionId ? splitSessionId : activeSessionId;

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

  if (conversationMode === 'conversations') {
    return (
      <div
        ref={workspaceRootRef}
        data-testid="workspace-conversations-root"
        className="flex-1 min-w-0 h-full flex overflow-hidden bg-zv-canvas relative"
      >
        <WorkspaceConversationsView />
      </div>
    );
  }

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

      {/* Central Area: Single Pane or Side-by-Side Dual Split Screen */}
      <div className="flex-1 min-w-[240px] h-full flex flex-col overflow-hidden relative">
        <div ref={splitContainerRef} className="flex-1 flex overflow-hidden">
          {/* Primary Active Session Pane */}
          <div
            onMouseDown={() => setFocusedChatPane('primary')}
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
              <div
                onMouseDown={() => setFocusedChatPane('split')}
                data-testid="split-side-chat-column"
                className="flex-1 min-w-[260px] h-full flex flex-col overflow-hidden animate-in fade-in duration-150"
              >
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

        {/* Single Centered Composer with green ZavorthMascot only on empty new chats */}
        <div className="relative w-full">
          {mascotPhase !== 'hidden' && (
            <div
              data-testid="composer-mascot-slot"
              data-mascot-phase={mascotPhase}
              className={`pointer-events-none mx-auto flex w-full max-w-[780px] justify-end px-6 ${
                mascotPhase === 'exiting' ? 'relative z-0' : 'relative z-20'
              }`}
            >
              <style>{`
                @keyframes zvMascotDiveBehindComposer {
                  0% { transform: translateY(0px) scale(1, 1) rotate(0deg); opacity: 1; }
                  16% { transform: translateY(2px) scale(1.08, 0.90) rotate(0deg); opacity: 1; }
                  44% { transform: translateY(-18px) scale(0.94, 1.08) rotate(-6deg); opacity: 1; }
                  78% { transform: translateY(34px) scale(0.92, 0.96) rotate(4deg); opacity: 0.72; }
                  100% { transform: translateY(48px) scale(0.84, 0.84) rotate(6deg); opacity: 0; }
                }
                @media (prefers-reduced-motion: reduce) {
                  .zv-composer-mascot-exiting { animation: none !important; opacity: 0 !important; }
                }
              `}</style>
              <div
                className={`pointer-events-auto -mb-2 mr-1 ${
                  mascotPhase === 'exiting' ? 'zv-composer-mascot-exiting pointer-events-none' : ''
                }`}
                style={{
                  transformOrigin: '50% 100%',
                  animation:
                    mascotPhase === 'exiting'
                      ? 'zvMascotDiveBehindComposer 640ms cubic-bezier(0.22, 1, 0.36, 1) forwards'
                      : undefined,
                }}
              >
                <ZavorthMascot size={30} interactive={mascotPhase === 'visible'} />
              </div>
            </div>
          )}
          <TurnProgressPill
            visible={isChatStreaming}
            activeStepLabel={activeStepLabel}
            activeSpecialistCount={activeSpecialistCount}
          />
          <div className="relative z-10">
            <TwoLineComposer
              initialPrompt={composerPrompt}
              onTriggerPick={handleTriggerPick}
              targetSessionId={splitSessionId ? effectiveComposerSessionId : undefined}
            />
          </div>
        </div>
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
              maxWidth: isMaximized ? '75%' : 'min(460px, calc(100% - 420px))',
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
          </div>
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
