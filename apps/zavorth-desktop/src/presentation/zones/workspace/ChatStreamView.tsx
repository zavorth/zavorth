import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCopy,
  IconCheck,
  IconShare,
  IconPencil,
  IconChevronDown,
  IconWorld,
  IconLayoutColumns,
  IconLayoutSidebar,
  IconX,
} from '@tabler/icons-react';
import {
  sessionsStore,
  botSessionsStore,
  botsStore,
  activeSessionIdStore,
  createNewSession,
  setActiveSession,
  isStreamingStore,
  approvePendingRequest,
  rejectPendingRequest,
  deferPendingRequest,
  openBotEditor,
} from '@/core/session/SessionBus';
import {
  activeGroupIdStore,
  activeGroupMembersStore,
  approvalsStore,
  botsStore as gatewayBotsStore,
  chatMessagesStore,
  chatStreamingStore,
  loadOlderGatewayMessages,
  gatewayGroupsStore,
  gatewaySessionsStore,
  resolveGatewayApproval,
  type ChatMessage,
} from '@/core/gateway/GatewayStores';
import { getRendererGatewayClient } from '@/core/gateway/RendererGatewayClient';
import { sendConversationMessage } from '@/core/conversation/DesktopConversationService';
import { assertConversationAccepted } from '@/core/conversation/ConversationService';
import {
  createDirectConversationTarget,
  selectedConversationStore,
} from '@/core/conversation/ConversationStore';
import {
  conversationHistoryKey,
  conversationHistoryStore,
} from '@/core/conversation/ConversationHistoryStore';
import {
  conversationTargetForSession,
  loadOlderSessionMessages,
} from '@/core/conversation/SessionConversationHistory';
import {
  ActionApprovalCard,
  TurnTokenomicsBadge,
  ChannelClusterAvatar,
  ConversationTabStrip,
  ensureTabOpen,
  closeConversationTab,
  MediaLightbox,
  ProceduralAvatar,
  SelectionActionsBar,
  useStreamingReveal,
  type ApprovalRequest,
  type BotSummary,
  type ConversationTabItem,
  type DecisionCardQuestion,
  type MediaLightboxItem,
  type SelectionActionSubmission,
} from '@zavorth/ui';
import { MarkdownRenderer } from './MarkdownRenderer';
import type { ToolCallExecution, WorkspaceMessage } from '@/core/session/types';
import { EmptySessionView } from './EmptySessionView';
import { SelectionToolbar } from './SelectionToolbar';
import { ThinkingTimeline } from './thinking/ThinkingTimeline';
import { ThinkingStep } from './thinking/ThinkingStepNode';
import { reasoningDisplayStore } from '@/core/settings/DomainRuntimeConsumers';
import { useTranslator } from '@zavorth/ui';

export interface ChatStreamViewProps {
  readonly sessionId?: string;
  readonly isSplitPane?: boolean;
  readonly onCloseSplit?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleBrowser?: () => void;
  readonly isBrowserOpen?: boolean;
  readonly onToggleSession?: () => void;
  readonly isSessionOpen?: boolean;
  readonly onReplyText?: (text: string) => void;
}

interface StreamMessage extends WorkspaceMessage {
  /** Session that authored a row in a group room. */
  readonly author?: string;
}

interface ResolvedGroupMember {
  readonly sessionId: string;
  readonly agentId?: string;
  readonly bot?: BotSummary;
  readonly name: string;
  readonly shape?: string;
  readonly color?: string;
}

const toElapsedSeconds = (durationMs?: number): number | undefined =>
  typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs >= 0
    ? durationMs / 1000
    : undefined;

const isToolCallExecution = (value: unknown): value is ToolCallExecution => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as Partial<ToolCallExecution>;
  return typeof candidate.id === 'string' && typeof candidate.toolName === 'string';
};

const toStreamMessage = (message: ChatMessage): StreamMessage => ({
  id: message.id,
  role: message.role,
  content: message.content,
  timestamp: message.timestamp,
  author: message.author,
  thoughts: message.thoughts,
  toolCalls: Array.isArray(message.toolCalls)
    ? message.toolCalls.filter(isToolCallExecution)
    : undefined,
});

const mapToolCallsToSteps = (toolCalls?: readonly ToolCallExecution[]): readonly ThinkingStep[] => {
  if (!toolCalls || toolCalls.length === 0) return [];
  return toolCalls.map((tc) => {
    let type: ThinkingStep['type'] = 'execute';
    if (tc.toolName.includes('search') || tc.toolName.includes('find')) {
      type = 'search';
    } else if (tc.toolName.includes('read') || tc.toolName.includes('inspect')) {
      type = 'read';
    } else if (tc.toolName.includes('edit') || tc.toolName.includes('modify')) {
      type = 'edit';
    } else if (tc.toolName.includes('create') || tc.toolName.includes('write')) {
      type = 'create';
    }
    const pathVal =
      typeof tc.args?.path === 'string'
        ? tc.args.path
        : typeof tc.args?.file === 'string'
          ? tc.args.file
          : undefined;
    const shortName = pathVal ? pathVal.split(/[/\\]/).pop() : tc.toolName;

    return {
      id: tc.id,
      type,
      label: `Used ${tc.toolName}`,
      shortName,
      path: pathVal,
      command: typeof tc.args?.command === 'string' ? tc.args.command : undefined,
      output: tc.result,
      status: tc.status === 'running' || tc.status === 'pending' ? 'running' : 'completed',
    };
  });
};

interface StreamingAssistantBodyProps {
  readonly content: string;
  readonly isStreaming: boolean;
  readonly onOpenLightbox: (item: MediaLightboxItem) => void;
}

const StreamingAssistantBody: React.FC<StreamingAssistantBodyProps> = React.memo(
  ({ content, isStreaming, onOpenLightbox }) => {
    const revealed = useStreamingReveal(content, isStreaming);
    return (
      <MarkdownRenderer
        content={revealed}
        isStreaming={isStreaming}
        onOpenLightbox={onOpenLightbox}
      />
    );
  },
);
StreamingAssistantBody.displayName = 'StreamingAssistantBody';

export const ChatStreamView: React.FC<ChatStreamViewProps> = ({
  sessionId,
  isSplitPane = false,
  onCloseSplit,
  onToggleSplit,
  onToggleBrowser,
  isBrowserOpen = true,
  onToggleSession,
  isSessionOpen = true,
  onReplyText,
}) => {
  const t = useTranslator();
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = useMemo(() => [...sessions, ...botSessions], [sessions, botSessions]);
  const globalActiveSessionId = useStore(activeSessionIdStore);
  const targetSessionId = sessionId || globalActiveSessionId;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<MediaLightboxItem | null>(null);
  const [openTabs, setOpenTabs] = useState<readonly ConversationTabItem[]>([]);
  const sessionIsStreaming = useStore(isStreamingStore);
  const gatewayIsStreaming = useStore(chatStreamingStore);
  const showReasoning = useStore(reasoningDisplayStore);

  const bots = useStore(botsStore);
  const gatewayBots = useStore(gatewayBotsStore);
  const gatewayGroups = useStore(gatewayGroupsStore);
  const gatewaySessions = useStore(gatewaySessionsStore);
  const activeGroupId = useStore(activeGroupIdStore);
  const activeGroupMembers = useStore(activeGroupMembersStore);
  const gatewayMessages = useStore(chatMessagesStore);
  const selectedConversation = useStore(selectedConversationStore);
  const histories = useStore(conversationHistoryStore);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const prependScrollRef = useRef<{ key: string; scrollHeight: number } | null>(null);

  const activeSession = allSessions.find((session) => session.id === targetSessionId);
  const groupContextId =
    activeGroupId && (!sessionId || sessionId === activeGroupId) ? activeGroupId : null;
  const isGroupSession = groupContextId !== null;
  const historyTarget = isGroupSession
    ? selectedConversation?.kind === 'channel' ? selectedConversation : null
    : targetSessionId ? conversationTargetForSession(targetSessionId) : null;
  const currentHistoryKey = historyTarget ? conversationHistoryKey(historyTarget) : null;
  const historyState = currentHistoryKey ? histories[currentHistoryKey] : undefined;
  const activeGroup = useMemo(
    () =>
      groupContextId
        ? gatewayGroups.find((group) => group.id === groupContextId) ?? null
        : null,
    [gatewayGroups, groupContextId],
  );

  const resolveGroupBot = useMemo(() => {
    return (sessionId: string): BotSummary | undefined => {
      const session = gatewaySessions.find((candidate) => String(candidate.id) === sessionId);
      const agentId = session?.agentId ? String(session.agentId) : undefined;
      if (!agentId) return undefined;
      return gatewayBots.find((bot) => bot.id === agentId);
    };
  }, [gatewayBots, gatewaySessions]);

  const groupMembers = useMemo<readonly ResolvedGroupMember[]>(() => {
    const memberSessionIds = activeGroupMembers ?? activeGroup?.memberIds ?? [];
    return memberSessionIds.map((memberSessionId) => {
      const session = gatewaySessions.find((candidate) => String(candidate.id) === memberSessionId);
      const agentId = session?.agentId ? String(session.agentId) : undefined;
      const bot = resolveGroupBot(memberSessionId);
      return {
        sessionId: memberSessionId,
        agentId,
        bot,
        name: bot?.name ?? t('common.unknown'),
        shape: bot?.shape,
        color: bot?.color,
      };
    });
  }, [activeGroup?.memberIds, activeGroupMembers, gatewaySessions, resolveGroupBot, t]);

  const groupTitle = activeGroup?.title.trim() || t('common.unknown');
  const groupMemberNames = groupMembers.length
    ? groupMembers.map((member) => member.name).join(' · ')
    : t('statusbar.state.unavailable');
  const groupMetadataUnavailable =
    !activeGroup ||
    !activeGroup.title.trim() ||
    groupMembers.some((member) => !member.bot);

  const activeBot = useMemo(() => {
    if (activeSession?.botId) {
      return bots.find((bot: BotSummary) => bot.id === activeSession.botId);
    }
    return bots.find((bot: BotSummary) => bot.id === targetSessionId || `bot-session-${bot.id}` === targetSessionId);
  }, [bots, activeSession, targetSessionId]);

  const isBotSession = Boolean(activeBot || activeSession?.workspaceId === 'bots');
  const messages = useMemo<readonly StreamMessage[]>(
    () =>
      isGroupSession
        ? gatewayMessages.map(toStreamMessage)
        : (activeSession?.messages && activeSession.messages.length > 0
            ? activeSession.messages
            : gatewayMessages.map(toStreamMessage)),
    [activeSession?.messages, gatewayMessages, isGroupSession],
  );
  const isStreaming = isGroupSession ? gatewayIsStreaming : sessionIsStreaming;

  const gatewayApprovals = useStore(approvalsStore);
  const [resolvedGatewayApprovals, setResolvedGatewayApprovals] = useState<
    Readonly<Record<string, { readonly status: 'approved' | 'rejected'; readonly answers?: ApprovalRequest['answers'] }>>
  >({});

  const pendingGatewayApprovalRequests = useMemo<readonly ApprovalRequest[]>(() => {
    const result: ApprovalRequest[] = [];
    for (const raw of gatewayApprovals) {
      const id = String(raw.id ?? raw.approvalId ?? '').trim();
      if (!id) continue;
      const itemSessionId = typeof raw.sessionId === 'string' ? raw.sessionId : undefined;
      if (itemSessionId && targetSessionId && itemSessionId !== targetSessionId) continue;
      const riskRaw = raw.riskLevel;
      const riskLevel: ApprovalRequest['riskLevel'] =
        riskRaw === 'low' || riskRaw === 'medium' || riskRaw === 'high' || riskRaw === 'critical'
          ? riskRaw
          : 'medium';
      const localOverride = resolvedGatewayApprovals[id];
      const status: ApprovalRequest['status'] =
        localOverride?.status ??
        (raw.status === 'approved' || raw.status === 'rejected' || raw.status === 'deferred'
          ? raw.status
          : 'pending');
      const questions = Array.isArray(raw.questions)
        ? (raw.questions as readonly DecisionCardQuestion[])
        : undefined;
      result.push({
        id,
        toolName: typeof raw.toolName === 'string' ? raw.toolName : '',
        title: String(raw.title ?? raw.action ?? ''),
        ...(typeof raw.description === 'string' && raw.description.trim()
          ? { description: raw.description.trim() }
          : {}),
        commandOrDetails: typeof raw.commandOrDetails === 'string' ? raw.commandOrDetails : '',
        ...(typeof raw.diff === 'string' ? { diff: raw.diff } : {}),
        riskLevel,
        blastRadius: typeof raw.blastRadius === 'string' ? raw.blastRadius : '',
        status,
        ...(questions && questions.length > 0 ? { questions } : {}),
        ...(localOverride?.answers ? { answers: localOverride.answers } : {}),
      });
    }
    return result;
  }, [gatewayApprovals, resolvedGatewayApprovals, targetSessionId]);

  const handleGatewayApprove = (approvalId: string): void => {
    setResolvedGatewayApprovals((prev) => ({ ...prev, [approvalId]: { status: 'approved' } }));
    void resolveGatewayApproval(approvalId, 'approve', targetSessionId ?? undefined).catch((err) => {
      console.error('[ChatStreamView] Failed to approve gateway request:', err);
    });
  };

  const handleGatewayReject = (approvalId: string): void => {
    setResolvedGatewayApprovals((prev) => ({ ...prev, [approvalId]: { status: 'rejected' } }));
    void resolveGatewayApproval(approvalId, 'reject', targetSessionId ?? undefined).catch((err) => {
      console.error('[ChatStreamView] Failed to reject gateway request:', err);
    });
  };

  const handleGatewayAnswer = (
    approvalId: string,
    answers: readonly { readonly questionId: string; readonly selectedOptionIds: readonly string[]; readonly writeInText?: string }[],
  ): void => {
    setResolvedGatewayApprovals((prev) => ({
      ...prev,
      [approvalId]: { status: 'approved', answers },
    }));
    const client = getRendererGatewayClient();
    if (client?.answerDecision) {
      void client
        .answerDecision({ decisionId: approvalId, revision: 1, answers, deny: false })
        .catch(() => resolveGatewayApproval(approvalId, 'approve', targetSessionId ?? undefined))
        .catch((err) => {
          console.error('[ChatStreamView] Failed to submit decision answer:', err);
        });
    }
  };

  useLayoutEffect(() => {
    const pending = prependScrollRef.current;
    const container = messagesContainerRef.current;
    if (!pending || !container || pending.key !== currentHistoryKey || historyState?.loading) return;
    container.scrollTop += container.scrollHeight - pending.scrollHeight;
    prependScrollRef.current = null;
  }, [currentHistoryKey, historyState?.loading, messages.length]);

  const handleLoadOlder = async (): Promise<void> => {
    if (!historyTarget || !currentHistoryKey) return;
    const container = messagesContainerRef.current;
    if (container) {
      prependScrollRef.current = { key: currentHistoryKey, scrollHeight: container.scrollHeight };
    }
    if (isGroupSession && selectedConversation?.kind === 'channel') {
      await loadOlderGatewayMessages(selectedConversation);
      return;
    }
    await loadOlderSessionMessages(historyTarget.id);
  };

  const resolveGroupAuthor = (author?: string): { readonly name: string; readonly bot?: BotSummary } => {
    if (!author) return { name: t('common.unknown') };
    const bot = resolveGroupBot(author) ?? gatewayBots.find((candidate) => candidate.id === author);
    return { name: bot?.name ?? t('common.unknown'), bot };
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const formatTime = (timestamp: number): string => {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleApprovalFeedback = (approvalId: string, feedback: string) => {
    if (!targetSessionId) return;
    rejectPendingRequest(targetSessionId, approvalId, feedback);
    void sendConversationMessage({
      message: feedback,
      target: createDirectConversationTarget({ id: targetSessionId, backend: 'local' }),
    })
      .then(assertConversationAccepted)
      .catch((error: unknown) => {
        console.error('[ChatStreamView] Failed to send approval feedback:', error);
      });
  };

  const handleSelectionInstruction = (submission: SelectionActionSubmission) => {
    if (!targetSessionId) return;
    const composed = `${submission.instruction}\n\n> ${submission.selectedText.replaceAll('\n', '\n> ')}`;
    void sendConversationMessage({
      message: composed,
      target: createDirectConversationTarget({ id: targetSessionId, backend: 'local' }),
    })
      .then(assertConversationAccepted)
      .catch((error: unknown) => {
        console.error('[ChatStreamView] Failed to send selection instruction:', error);
      });
  };

  useEffect(() => {
    if (isSplitPane || !activeSession) return;
    setOpenTabs((prev) =>
      ensureTabOpen(prev, {
        id: activeSession.id,
        title: activeSession.title || t('sidebar.newChat'),
        isStreaming: Boolean(isStreaming),
      }),
    );
  }, [isSplitPane, activeSession, isStreaming, t]);

  const handleCloseTab = (tabId: string) => {
    const result = closeConversationTab(openTabs, targetSessionId ?? null, tabId);
    setOpenTabs(result.tabs);
    if (result.nextActiveId && result.nextActiveId !== targetSessionId) {
      setActiveSession(result.nextActiveId);
    }
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-zv-canvas overflow-hidden select-none">
      {!isSplitPane && openTabs.length > 0 && (
        <ConversationTabStrip
          tabs={openTabs}
          activeTabId={targetSessionId ?? null}
          onSelectTab={setActiveSession}
          onCloseTab={handleCloseTab}
          onNewTab={() => createNewSession()}
        />
      )}
      <header className="h-11 px-4 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-canvas">
        {isGroupSession ? (
          <div className="flex items-center gap-3 min-w-0" data-testid="group-chat-header">
            <ChannelClusterAvatar
              members={groupMembers.map((member) => ({
                id: member.sessionId,
                name: member.name,
                shape: member.shape,
                color: member.color,
              }))}
              size={28}
            />
            <div className="flex items-center gap-2 min-w-0">
              <h2
                className="text-[13.5px] font-semibold text-zv-primary tracking-tight truncate"
                data-testid="group-chat-title"
              >
                {groupTitle}
              </h2>
              <span
                className="text-[10.5px] text-zv-muted truncate max-w-[300px]"
                data-testid="group-chat-members"
              >
                {groupMemberNames}
              </span>
              {groupMetadataUnavailable && (
                <span className="text-[10.5px] text-zv-warning" data-testid="group-chat-unavailable">
                  {t('statusbar.state.unavailable')}
                </span>
              )}
            </div>
          </div>
        ) : isBotSession && activeBot ? (
          <div className="flex items-center gap-2.5 min-w-0" data-testid="bot-chat-header">
            <div className="relative shrink-0">
              <ProceduralAvatar
                size={28}
                name={activeBot.name}
                shape={activeBot.shape}
                color={activeBot.color}
                motion="idle"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-zv-success border-2 border-zv-canvas ring-1 ring-zv-success/40" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[13.5px] font-semibold text-zv-primary tracking-tight truncate">
                {activeBot.name}
              </h2>
              <span className="text-[10.5px] font-mono text-zv-muted">
                @{activeBot.id}
              </span>
              <span className="text-[11px] text-zv-muted truncate hidden sm:inline-block max-w-[280px]">
                · {activeBot.role || t('common.unknown')}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <h2 className="text-[12.5px] font-medium text-zv-primary truncate max-w-[380px]">
              {activeSession?.title ?? t('chat.thread.fallbackTitle')}
            </h2>
            <IconChevronDown size={12} className="text-zv-muted" />
          </div>
        )}

        {isGroupSession ? (
          <div className="flex items-center gap-1.5 text-zv-muted">
            {onToggleSession && (
              <button
                type="button"
                onClick={onToggleSession}
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  isSessionOpen
                    ? 'text-zv-accent bg-zv-overlay border border-zv-line'
                    : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.sessionDetails')}
                data-testid="group-header-overview"
              >
                <IconLayoutSidebar size={13} />
              </button>
            )}
            {onToggleSplit && (
              <button
                type="button"
                onClick={onToggleSplit}
                className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('workspace.splitEditorHint')}
              >
                <IconLayoutColumns size={13} />
              </button>
            )}
          </div>
        ) : isBotSession ? (
          <div className="flex items-center gap-1 text-zv-muted">
            {activeBot && (
              <button
                type="button"
                onClick={() => openBotEditor(activeBot)}
                className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
                title={t('bots.chat.edit')}
                data-testid="bot-header-edit"
              >
                <IconPencil size={11} />
                <span>{t('bots.chat.edit')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const text = activeBot ? `Agent: ${activeBot.name}` : '';
                if (text) void navigator.clipboard.writeText(text);
              }}
              className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
              title={t('bots.chat.share')}
            >
              <IconShare size={11} />
              <span>{t('bots.chat.share')}</span>
            </button>
            {onToggleSplit && (
              <button
                type="button"
                onClick={onToggleSplit}
                className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('workspace.splitEditorHint')}
              >
                <IconLayoutColumns size={13} />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-0.5 text-zv-muted">
            {isSplitPane ? (
              onCloseSplit && (
                <button
                  type="button"
                  onClick={onCloseSplit}
                  className="p-1.5 rounded text-zv-danger hover:bg-zv-danger-solid/15 transition-colors"
                  title={t('workspace.closeSplitPane')}
                >
                  <IconX size={13} />
                </button>
              )
            ) : (
              onToggleSplit && (
                <button
                  type="button"
                  onClick={onToggleSplit}
                  className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors"
                  title={t('workspace.splitEditorHint')}
                >
                  <IconLayoutColumns size={13} />
                </button>
              )
            )}
            {onToggleSession && (
              <button
                type="button"
                onClick={onToggleSession}
                className={`p-1.5 rounded transition-colors ${
                  isSessionOpen ? 'text-zv-accent bg-zv-raised' : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.sessionDetails')}
              >
                <IconLayoutSidebar size={13} />
              </button>
            )}
            {onToggleBrowser && (
              <button
                type="button"
                onClick={onToggleBrowser}
                className={`p-1.5 rounded transition-colors ${
                  isBrowserOpen ? 'text-zv-accent bg-zv-raised' : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.selection.devPreview')}
              >
                <IconWorld size={13} />
              </button>
            )}
          </div>
        )}
      </header>

      <div
        id="chat-messages-container"
        ref={messagesContainerRef}
        className="flex-1 overflow-y-auto px-6 py-5 scrollbar-none relative"
      >
        <SelectionToolbar
          onReply={onReplyText}
          onStartSideChat={(text) => createNewSession(`Side chat: ${text.slice(0, 18)}...`)}
        />

        {historyState && (historyState.hasMore || historyState.loading || historyState.error) && (
          <div className="max-w-[768px] mx-auto mb-5 flex flex-col items-center gap-2">
            {historyState.error && (
              <p className="text-[12px] text-zv-danger text-center" role="alert" data-testid="history-load-error">
                {t('chat.history.loadError')}
              </p>
            )}
            {(historyState.hasMore || historyState.loading) && (
              <button
                type="button"
                onClick={() => void handleLoadOlder()}
                disabled={historyState.loading}
                className="min-h-11 px-4 py-2 rounded-lg border border-zv-line bg-zv-raised/70 text-[12px] text-zv-secondary hover:text-zv-primary hover:bg-zv-hover disabled:opacity-60 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zv-accent"
                data-testid="history-load-older"
              >
                {historyState.loading
                  ? t('chat.history.loading')
                  : historyState.error
                    ? t('action.retry')
                    : t('chat.history.loadOlder')}
              </button>
            )}
          </div>
        )}

        {isGroupSession ? (
          messages.length === 0 ? (
            <div
              className="h-full flex items-center justify-center text-center text-zv-muted text-[12.5px]"
              data-testid="group-chat-empty"
            >
              {t('common.empty')}
            </div>
          ) : (
            <div className="max-w-[768px] mx-auto flex flex-col gap-6" data-testid="group-chat-message-stream">
              {messages.map((msg, index) => {
                const isLastAssistantMsg = msg.role === 'assistant' && index === messages.length - 1;
                const isActivelyStreaming = isStreaming && isLastAssistantMsg;
                const author = isGroupSession && msg.author ? resolveGroupAuthor(msg.author) : undefined;
                const showAuthor = isGroupSession && msg.role !== 'user' && Boolean(author);
                const useMessageBubble = isBotSession || isGroupSession;

                return (
                  <div key={msg.id} className="flex flex-col gap-2">
                    {msg.role === 'user' ? (
                      <div className={`flex flex-col ${useMessageBubble ? 'items-end ml-auto max-w-[80%]' : 'w-full'}`}>
                        <div className={`rounded-2xl bg-zv-raised border border-zv-line text-zv-primary transition-all group shadow-zv-sm select-text text-[13px] leading-relaxed ${
                          useMessageBubble ? 'rounded-tr-sm px-4 py-2.5' : 'p-3'
                        }`}>
                          {msg.content}
                        </div>
                        <div className="flex items-center gap-2 text-[10.5px] text-zv-muted pt-1 pr-1 select-none font-mono justify-end">
                          <span>{formatTime(msg.timestamp)}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
                            title={t('action.copy')}
                          >
                            {copiedId === msg.id ? (
                              <IconCheck size={10} className="text-zv-primary" />
                            ) : (
                              <IconCopy size={10} />
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className={`flex items-start gap-3 mr-auto w-full select-text ${useMessageBubble ? 'max-w-[88%]' : ''}`}>
                        {useMessageBubble && (author?.bot ?? (!isGroupSession ? activeBot : undefined)) && (
                          <div className="shrink-0 mt-1">
                            <ProceduralAvatar
                              size={26}
                              name={(author?.bot ?? activeBot)?.name ?? ''}
                              shape={(author?.bot ?? activeBot)?.shape}
                              color={(author?.bot ?? activeBot)?.color}
                              motion="idle"
                            />
                          </div>
                        )}
                        <div className="flex flex-col gap-2 flex-1 min-w-0">
                          {showAuthor && (
                            <span
                              className="text-[11.5px] font-semibold text-zv-secondary"
                              data-testid="group-message-author"
                            >
                              {author?.name}
                            </span>
                          )}
                          {((showReasoning && msg.thoughts) || (msg.toolCalls && msg.toolCalls.length > 0)) && (
                            <ThinkingTimeline
                              elapsedSeconds={toElapsedSeconds(msg.thinkingDurationMs)}
                              isCompleted={!isActivelyStreaming}
                              thinkingText={showReasoning ? msg.thoughts : undefined}
                              steps={mapToolCallsToSteps(msg.toolCalls)}
                            />
                          )}
                          {msg.content ? (
                            <div
                              data-selection-message-id={msg.id}
                              className={`text-[13px] leading-[22px] text-zv-primary flex flex-col gap-2 font-normal ${
                                useMessageBubble
                                  ? 'rounded-2xl rounded-tl-sm bg-zv-raised/70 border border-zv-line px-4 py-3 shadow-zv-sm'
                                  : ''
                              }`}
                            >
                              <StreamingAssistantBody
                                content={msg.content}
                                isStreaming={Boolean(isActivelyStreaming)}
                                onOpenLightbox={setLightboxItem}
                              />
                            </div>
                          ) : null}

                          {!isGroupSession && msg.approvalRequest && targetSessionId && (
                            <ActionApprovalCard
                              request={msg.approvalRequest}
                              onApprove={(id) => approvePendingRequest(targetSessionId, id)}
                              onReject={(id, reason) => rejectPendingRequest(targetSessionId, id, reason)}
                              onDefer={(id) => deferPendingRequest(targetSessionId, id)}
                              onFeedback={handleApprovalFeedback}
                            />
                          )}

                          {msg.tokenomics ? (
                            <div className="mt-1 pt-1 border-t border-zv-line flex items-center justify-between">
                              <TurnTokenomicsBadge tokenomics={msg.tokenomics} />
                            </div>
                          ) : !isActivelyStreaming && msg.content ? (
                            <div className="flex items-center gap-2.5 text-[10.5px] text-zv-disabled pt-1 select-none font-mono">
                              <button
                                type="button"
                                onClick={() => handleCopy(msg.id, msg.content)}
                                className="p-0.5 hover:text-zv-primary transition-colors"
                                title={t('chat.bubble.copyResponse')}
                              >
                                {copiedId === msg.id ? (
                                  <IconCheck size={11} className="text-zv-primary" />
                                ) : (
                                  <IconCopy size={11} />
                                )}
                              </button>
                              <span>{formatTime(msg.timestamp)}</span>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : messages.length === 0 ? (
          isBotSession && activeBot ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-[480px] mx-auto py-12 select-none" data-testid="bot-persona-hero">
              <div className="relative mb-3">
                <ProceduralAvatar
                  size={68}
                  name={activeBot.name}
                  shape={activeBot.shape}
                  color={activeBot.color}
                  interactive
                  motion="stage"
                />
              </div>
              <h3 className="text-[17px] font-semibold text-zv-primary tracking-tight mb-1">
                {activeBot.name}
              </h3>
              <p className="text-[12.5px] text-zv-muted leading-relaxed mb-6 max-w-[380px]">
                {activeBot.role || t('bots.chat.howCanIHelp')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 max-w-[440px]">
                {[
                  `Summarize latest activity for ${activeBot.name}`,
                  `Generate task breakdown`,
                  `Analyze dependencies`,
                ].map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => onReplyText?.(hint)}
                    className="px-3 py-1.5 rounded-full bg-zv-raised/70 hover:bg-zv-hover border border-zv-line text-[11.5px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer shadow-zv-sm"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <EmptySessionView onSelectSuggestion={onReplyText} />
          )
        ) : (
          <div className="max-w-[768px] mx-auto flex flex-col gap-6">
            {messages.map((msg, index) => {
              const isLastAssistantMsg = msg.role === 'assistant' && index === messages.length - 1;
              const isActivelyStreaming = isStreaming && isLastAssistantMsg;

              return (
                <div key={msg.id} className="flex flex-col gap-2">
                  {msg.role === 'user' ? (
                    <div className={`flex flex-col ${isBotSession ? 'items-end ml-auto max-w-[80%]' : 'w-full'}`}>
                      <div className={`rounded-2xl bg-zv-raised border border-zv-line text-zv-primary transition-all group shadow-zv-sm select-text text-[13px] leading-relaxed ${
                        isBotSession ? 'rounded-tr-sm px-4 py-2.5' : 'p-3'
                      }`}>
                        {msg.content}
                      </div>
                      <div className="flex items-center gap-2 text-[10.5px] text-zv-muted pt-1 pr-1 select-none font-mono justify-end">
                        <span>{formatTime(msg.timestamp)}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.content)}
                          className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
                          title={t('action.copy')}
                        >
                          {copiedId === msg.id ? (
                            <IconCheck size={10} className="text-zv-primary" />
                          ) : (
                            <IconCopy size={10} />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className={`flex items-start gap-3 mr-auto w-full select-text ${isBotSession ? 'max-w-[88%]' : ''}`}>
                      {isBotSession && activeBot && (
                        <div className="shrink-0 mt-1">
                          <ProceduralAvatar
                            size={26}
                            name={activeBot.name}
                            shape={activeBot.shape}
                            color={activeBot.color}
                            motion="idle"
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-2 flex-1 min-w-0">
                        {((showReasoning && msg.thoughts) || (msg.toolCalls && msg.toolCalls.length > 0)) && (
                          <ThinkingTimeline
                            elapsedSeconds={toElapsedSeconds(msg.thinkingDurationMs)}
                            isCompleted={!isActivelyStreaming}
                            thinkingText={showReasoning ? msg.thoughts : undefined}
                            steps={mapToolCallsToSteps(msg.toolCalls)}
                          />
                        )}
                        {msg.content ? (
                          <div
                            data-selection-message-id={msg.id}
                            className={`text-[13px] leading-[22px] text-zv-primary flex flex-col gap-2 font-normal ${
                              isBotSession
                                ? 'rounded-2xl rounded-tl-sm bg-zv-raised/70 border border-zv-line px-4 py-3 shadow-zv-sm'
                                : ''
                            }`}
                          >
                            <StreamingAssistantBody
                              content={msg.content}
                              isStreaming={Boolean(isActivelyStreaming)}
                              onOpenLightbox={setLightboxItem}
                            />
                          </div>
                        ) : null}

                        {msg.approvalRequest && targetSessionId && (
                          <ActionApprovalCard
                            request={msg.approvalRequest}
                            onApprove={(id) => approvePendingRequest(targetSessionId, id)}
                            onReject={(id, reason) => rejectPendingRequest(targetSessionId, id, reason)}
                            onDefer={(id) => deferPendingRequest(targetSessionId, id)}
                            onFeedback={handleApprovalFeedback}
                          />
                        )}

                        {msg.tokenomics ? (
                          <div className="mt-1 pt-1 border-t border-zv-line flex items-center justify-between">
                            <TurnTokenomicsBadge tokenomics={msg.tokenomics} />
                          </div>
                        ) : !isActivelyStreaming && msg.content ? (
                          <div className="flex items-center gap-2.5 text-[10.5px] text-zv-disabled pt-1 select-none font-mono">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="p-0.5 hover:text-zv-primary transition-colors"
                              title={t('chat.bubble.copyResponse')}
                            >
                              {copiedId === msg.id ? (
                                <IconCheck size={11} className="text-zv-primary" />
                              ) : (
                                <IconCopy size={11} />
                              )}
                            </button>
                            <span>{formatTime(msg.timestamp)}</span>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {pendingGatewayApprovalRequests.map((req) => (
              <div key={req.id} className="w-full max-w-2xl">
                <ActionApprovalCard
                  request={req}
                  onApprove={handleGatewayApprove}
                  onReject={handleGatewayReject}
                  onFeedback={handleApprovalFeedback}
                  onAnswer={handleGatewayAnswer}
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <SelectionActionsBar
        containerRef={messagesContainerRef}
        onSubmitInstruction={handleSelectionInstruction}
      />
      <MediaLightbox item={lightboxItem} onClose={() => setLightboxItem(null)} />
    </div>
  );
};
