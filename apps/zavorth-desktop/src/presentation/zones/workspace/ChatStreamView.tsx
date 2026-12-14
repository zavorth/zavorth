import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { formatSubagentDisplayName } from '@zavorth/core';
import {
  IconCopy,
  IconShare,
  IconPencil,
  IconChevronDown,
  IconChevronRight,
  IconSparkles,
  IconDots,
  IconCheck,
  IconLayoutColumns,
  IconLayoutSidebar,
  IconX,
  IconArrowDown,
  IconUpload,
  IconFileText,
  IconCode,
  IconTerminal,
  IconFolder,
  IconWorld,
  IconGitBranch,
  IconGitFork,
  IconHistory,
  IconRefresh,
  IconTable,
  IconVolume,
  IconDeviceDesktop,
  IconSearch,
  IconChevronUp,
  IconThumbUp,
  IconThumbDown,
  IconPlayerStop,
  IconExternalLink,
} from '@tabler/icons-react';
import type { RightRailTab } from './DevPreviewPane';
import {
  sessionsStore,
  botSessionsStore,
  botsStore,
  botGroupsStore,
  activeSessionIdStore,
  setSplitSession,
  createNewSession,
  branchSession,
  renameSession,
  isStreamingStore,
  approvePendingRequest,
  rejectPendingRequest,
  deferPendingRequest,
  feedbackPendingRequest,
  openBotInspector,
  retryFailedTurn,
  selectedModelStore,
} from '../../../core/session/SessionBus';
import { desktopBridge } from '../../../core/bridge/DesktopBridge';
import {
  IPC_CHANNELS,
  type ChatPopoutOpenPayload,
  type ChatPopoutOpenResult,
} from '../../../core/contracts/IpcContracts';
import {
  openRightPaneTab,
  toggleZenFocusMode,
} from '../../../core/workspace/workspaceLayoutStorage';
import {
  ActionApprovalCard,
  TurnTokenomicsBadge,
  ChannelClusterAvatar,
  ProceduralAvatar,
  resolveAvatarMoodForTool,
  type BotSummary,
  type BotGroupSummary,
  type MessageKey,
  triggerHaptic,
  useTranslator,
  useToast,
} from '@zavorth/ui';
import {
  createFollowIntentState,
  pauseFollowOnUserInput,
  reconcileFollowOnScroll,
  resumeFollowIntent,
  TURN_STREAM_HOLD_MS,
  type FollowIntentState,
} from '@zavorth/ui/features/chat';
import {
  formatSessionAsMarkdown,
  formatSessionAsJson,
  slugifyFilename,
  triggerFileDownload,
  type ExportableMessage,
} from '../../../core/session/sessionExportFormatter';
import {
  filterTranscriptMessages,
  type TranscriptContentFilter,
} from '../../../core/session/transcriptSearchFilter';
import { extractTurnMemories } from '../../../core/session/turnMemoryExtractor';
import { MemoryUsagePill } from './MemoryUsagePill';
import { MessageMoreMenu } from './MessageMoreMenu';
import {
  activeGroupIdStore,
  gatewayGroupsStore,
  gatewaySessionsStore,
  approvalsStore,
  resolveGatewayApproval,
} from '../../../core/gateway/GatewayStores';
import { roomPolicyLabel } from '../../../core/gateway/roomPolicyLabel';
import { useRoomMembers } from '../../../core/gateway/useRoomMembers';
import { useUnifiedChat, type UnifiedChatMessage } from '../../../core/gateway/useUnifiedChat';
import { refreshAssistantAvatar } from '../../../core/personalization/AssistantAvatarStore';
import {
  $agentReactionsByRow,
  applyPersistedReactions,
  isTapbackReaction,
  migrateLegacyReaction,
  persistedRowId,
  reactionRequestParams,
  readMessageReactResult,
  TAPBACK_DOWN,
  TAPBACK_REACTIONS,
  TAPBACK_UP,
  tapbackLabelKey,
  toggleUserReaction,
} from '../../../core/conversation/reactions';
import { getRendererGatewayClient } from '../../../core/gateway/RendererGatewayClient';
import { $sessionSlices, patchSessionSlice } from '../../../core/session/sessionSliceStore';
import { $activeReasoningTelemetry } from '../../../core/tokens/tokenomicsStore';
import type { MessageRole, ToolCallExecution, WorkspaceMessage, WorkspaceSession } from '../../../core/session/types';
import {
  THREAD_SCROLL_BOTTOM,
  getThreadScrollPosition,
  saveThreadScrollPosition,
  threadScrollStorageKey,
  threadScrollTargetTop,
  type ThreadScrollState,
} from '../../../core/session/threadScroll';
import {
  buildTurnOffsets,
  computeVirtualWindow,
} from '../../../core/session/transcriptVirtualization';
import { gatewayStatusStore } from '../../../core/shell/LayoutBus';

import { RoomRuleControls } from './RoomRuleControls';
import { RoomTranscriptView } from './RoomTranscriptView';
import { EmptySessionView } from './EmptySessionView';
import { SelectionToolbar } from './SelectionToolbar';
import { SideQueryCard } from './SideQueryCard';
import { ThinkingTimeline } from './thinking/ThinkingTimeline';
import { ConversationTimelineRail } from './ConversationTimelineRail';
import { ThinkingStep } from './thinking/ThinkingStepNode';
import { AegisMonochromeAvatar } from '../../components/AegisMonochromeAvatar';
import { inferErrorSurface } from '../../../core/failure/errorSurfaceInference';
import { TurnFailureCard } from './TurnFailureCard';
import { SharedTablesModal } from './SharedTablesModal';
import { extractMarkdownTablesFromMessages } from '../../../core/workspace/markdownTableExtractor';
import {
  playTurnCompletionCue,
  playTurnErrorCue,
  startThinkingCue,
  stopThinkingCue,
} from '@/core/motion/CompletionSoundBus';
import { readScopedSetting } from '@/core/settings/ScopedSettingsStore';
import {
  $voiceNarrationEnabled,
  $isSpeakingNarration,
  speakAssistantNarration,
  stopVoiceNarration,
  stripMarkdownForSpeech,
  $voiceAutoSpeak,
  shouldAutoNarrate,
} from '../../../core/voice/VoiceNarrationService';
import {
  chatDensityStore,
  reasoningDisplayStore,
} from '../../../core/settings/DomainRuntimeConsumers';
import { sendConversationMessage } from '../../../core/conversation/DesktopConversationService';
import { createDirectConversationTarget } from '../../../core/conversation/ConversationStore';
import { MarkdownRenderer } from './MarkdownRenderer';
import { RewindPickerModal } from './RewindPickerModal';
import { MediaLightbox, type MediaLightboxItem } from '@zavorth/ui/features/chat';
import {
  $lightboxRequest,
  openFileExternally,
  openFileInSidePanel,
  openMediaLightbox,
  openUrlExternally,
  openUrlInEmbeddedBrowser,
  injectComposerAttachment,
  openSourcesInRightRail,
  resolveFaviconDataUrl,
  setComposerQuote,
} from '../../../core/workspace/surfaceNavigationStore';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface ChatStreamViewProps {
  readonly sessionId?: string;
  readonly isSplitPane?: boolean;
  readonly compactSidebar?: boolean;
  readonly onCloseSplit?: () => void;
  readonly onToggleSplit?: () => void;
  readonly onToggleBrowser?: () => void;
  readonly isBrowserOpen?: boolean;
  readonly onToggleSession?: () => void;
  readonly isSessionOpen?: boolean;
  readonly activeRightTab?: RightRailTab | null;
  readonly isRightPaneOpen?: boolean;
  readonly onToggleRightTab?: (tab: RightRailTab) => void;
  readonly onReplyText?: (text: string) => void;
  readonly onOpenTerminal?: () => void;
  readonly onOpenFiles?: () => void;
  readonly onInspectToolCall?: (tool: unknown) => void;
}

export const DEFAULT_WINDOW_SIZE = 120;
export const WINDOW_INCREMENT_PAGE = 100;

/**
 * Builds the screen-reader announcement for a finished assistant turn:
 * the spoken preview of the last assistant message, or null when there is
 * nothing new to announce. Streaming tokens are never announced one by one.
 */
export function buildAssistantCompletionAnnouncement(
  messages: readonly { readonly role?: string; readonly content?: string }[],
): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role !== 'assistant' || !message.content?.trim()) continue;
    const preview = stripMarkdownForSpeech(message.content).trim();
    if (!preview) return null;
    return preview.length > 180 ? `${preview.slice(0, 177)}…` : preview;
  }
  return null;
}

/**
 * Pure windowing helper to slice large message transcripts (10,000+ items)
 * guaranteeing O(window) DOM nodes without UI freeze.
 */
export function computeTranscriptWindow<T>(
  messages: readonly T[],
  visibleCount: number
): {
  readonly visibleMessages: readonly T[];
  readonly hiddenCount: number;
  readonly startIndex: number;
} {
  const total = messages.length;
  const count = Math.max(1, visibleCount);
  const startIndex = Math.max(0, total - count);
  return {
    visibleMessages: messages.slice(startIndex),
    hiddenCount: startIndex,
    startIndex,
  };
}

const mapToolCallsToSteps = (
  toolCalls?: readonly (ToolCallExecution | unknown)[],
  sessionId = 'session-default',
): readonly ThinkingStep[] => {
  if (!toolCalls || toolCalls.length === 0) return [];
  return toolCalls.map((raw, idx) => {
    const tc = raw as ToolCallExecution;
    const toolName = tc.toolName ?? `tool_${idx + 1}`;
    const lowerTool = toolName.toLowerCase();
    let type: ThinkingStep['type'] = 'execute';
    if (
      lowerTool.includes('subagent') ||
      lowerTool.includes('delegate') ||
      lowerTool.includes('handoff') ||
      lowerTool.includes('spawn_agent') ||
      lowerTool.includes('bot')
    ) {
      type = 'handoff';
    } else if (lowerTool.includes('search') || lowerTool.includes('find')) {
      type = 'search';
    } else if (lowerTool.includes('read') || lowerTool.includes('inspect')) {
      type = 'read';
    } else if (lowerTool.includes('edit') || lowerTool.includes('modify')) {
      type = 'edit';
    } else if (lowerTool.includes('create') || lowerTool.includes('write')) {
      type = 'create';
    }
    const pathVal =
      typeof tc.args?.path === 'string'
        ? tc.args.path
        : typeof tc.args?.file === 'string'
        ? tc.args.file
        : undefined;
    const shortName = (pathVal ? pathVal.split(/[/\\]/).pop() : undefined) || toolName;
    const isBotDelegation =
      type === 'handoff' &&
      (lowerTool.includes('bot') ||
        tc.args?.kind === 'bot' ||
        typeof tc.args?.botName === 'string' ||
        typeof tc.args?.bot_name === 'string');
    const delegateKind: ThinkingStep['delegateKind'] =
      type === 'handoff' ? (isBotDelegation ? 'bot' : 'subagent') : undefined;
    const rawDelegateTarget =
      type === 'handoff'
        ? [
            tc.args?.botName,
            tc.args?.bot_name,
            tc.args?.name,
            tc.args?.role,
            tc.args?.agent,
            tc.args?.model,
            tc.args?.target,
          ].find((v): v is string => typeof v === 'string' && v.trim().length > 0) ?? toolName
        : undefined;
    const delegateTarget = rawDelegateTarget
      ? isBotDelegation
        ? rawDelegateTarget
        : formatSubagentDisplayName(
            rawDelegateTarget,
            sessionId,
            rawDelegateTarget.charAt(0).toUpperCase() + rawDelegateTarget.slice(1),
          )
      : undefined;
    const handoffSummary =
      type === 'handoff'
        ? [tc.args?.prompt, tc.args?.task, tc.args?.brief].find(
            (v): v is string => typeof v === 'string' && v.trim().length > 0,
          )
        : undefined;

    return {
      id: tc.id ?? `tc-${idx}-${toolName}`,
      type,
      label: shortName.replace(/[_-]+/g, ' '),
      shortName,
      delegateTarget,
      delegateKind,
      summary: handoffSummary,
      path: pathVal,
      command: typeof tc.args?.command === 'string' ? tc.args.command : undefined,
      output: tc.result,
      status: tc.status === 'running' || tc.status === 'pending' ? 'running' : 'completed',
    };
  });
};

interface UserMessageBubbleProps {
  readonly message: WorkspaceMessage | UnifiedChatMessage;
  readonly messageIndex: number;
  readonly isBotSession: boolean;
  readonly formatTime: (ts: number) => string;
  readonly onCopy: (id: string, text: string) => void;
  readonly onRewind: (index: number) => void;
  readonly onFork: (index: number) => void;
  readonly onOpenLightbox: (item: MediaLightboxItem) => void;
  readonly onOpenInFiles?: (filePath: string) => void;
  readonly onOpenFileExternal?: (filePath: string) => void;
  readonly onOpenUrl?: (url: string) => void;
  readonly onOpenExternalUrl?: (url: string) => void;
  readonly resolveFaviconUrl?: (url: string) => Promise<string | null>;
  readonly onWidgetIntent?: (prompt: string) => void;
  readonly onRetry?: (messageId: string) => void;
  readonly onEditPrefill?: (text: string) => void;
  readonly isCopied: boolean;
  readonly copyLabel: string;
  readonly hideWaiting?: boolean;
}

const UserMessageBubble: React.FC<UserMessageBubbleProps> = ({
  message,
  messageIndex,
  isBotSession,
  formatTime,
  onCopy,
  onRewind,
  onFork,
  onOpenLightbox,
  onOpenInFiles,
  onOpenFileExternal,
  onOpenUrl,
  onOpenExternalUrl,
  resolveFaviconUrl,
  onWidgetIntent,
  onRetry,
  onEditPrefill,
  isCopied,
  copyLabel,
  hideWaiting = false,
}) => {
  const t = useTranslator();
  const [isExpanded, setIsExpanded] = useState(false);
  const lineCount = useMemo(() => message.content.split('\n').length, [message.content]);
  const isFoldable = lineCount > 10 || message.content.length > 700;
  const msgAttachments = (message as WorkspaceMessage).attachments;
  const msgWidgetIds = (message as WorkspaceMessage).widgetIds;
  const deliveryStatus = (message as WorkspaceMessage).deliveryStatus;

  return (
    <div
      className="group chat-msg-enter flex flex-col items-end w-fit max-w-[74%] ml-auto"
      data-testid="user-message-row"
    >
      <div
        className={`rounded-[20px] bg-zv-sunken border border-transparent hover:border-zv-line/50 text-zv-primary transition-colors select-text text-[13.5px] leading-[22px] relative px-4 py-2.5 ${
          isBotSession ? 'rounded-tr-sm' : ''
        }`}
      >
        <div
          className={`${
            isFoldable && !isExpanded ? 'max-h-[220px] overflow-hidden relative' : ''
          } break-words`}
        >
          <MarkdownRenderer
            content={message.content}
            attachments={msgAttachments}
            widgetIds={msgWidgetIds}
            onOpenLightbox={onOpenLightbox}
            onOpenInFiles={onOpenInFiles}
            onOpenFileExternal={onOpenFileExternal}
            onOpenUrl={onOpenUrl}
            onOpenExternalUrl={onOpenExternalUrl}
            resolveFaviconUrl={resolveFaviconUrl}
            onWidgetIntent={onWidgetIntent}
          />
          {isFoldable && !isExpanded && (
            <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-zv-sunken to-transparent pointer-events-none" />
          )}
        </div>

        {isFoldable && (
          <div className="pt-1.5 flex justify-end">
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="text-[11px] text-zv-secondary hover:text-zv-primary font-medium cursor-pointer transition-colors"
              data-testid="user-prompt-fold-toggle"
            >
              {isExpanded ? t('chat.prompt.showLess') : t('chat.prompt.showMore')}
            </button>
          </div>
        )}
      </div>

      {/* Delivery status (always visible when waiting/failed, subtle otherwise) + 20px hover-reveal action row */}
      <div className="h-5 flex items-center gap-2.5 text-[10.5px] text-zv-muted pt-1 pr-1 select-none font-mono justify-end">
        {deliveryStatus && !(hideWaiting && (deliveryStatus === 'sending' || deliveryStatus === 'sent')) ? (
          <span
            data-testid="user-delivery-status"
            className={`text-[10px] ${
              deliveryStatus === 'failed'
                ? 'text-zv-danger font-medium'
                : deliveryStatus === 'sending' || deliveryStatus === 'sent'
                ? 'text-zv-muted'
                : 'text-zv-muted opacity-0 group-hover:opacity-100 transition-opacity'
            }`}
          >
            {deliveryStatus === 'failed'
              ? t('chat.delivery.failed')
              : deliveryStatus === 'read'
              ? t('chat.delivery.read')
              : t('chat.delivery.waiting')}
          </span>
        ) : null}
        {deliveryStatus === 'failed' && onRetry ? (
          <button
            type="button"
            onClick={() => onRetry(message.id)}
            className="p-0.5 text-zv-danger hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1"
            title={t('action.retry')}
            aria-label={t('action.retry')}
            data-testid="user-turn-retry"
          >
            <IconRefresh size={11} />
            <span className="text-[10px]">{t('action.retry')}</span>
          </button>
        ) : null}
        <div className="flex items-center gap-2.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <span>{formatTime(message.timestamp)}</span>
          <button
            type="button"
            onClick={() => onCopy(message.id, message.content)}
            className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
            title={copyLabel}
            aria-label={copyLabel}
          >
            {isCopied ? (
              <IconCheck size={11} className="text-zv-success" />
            ) : (
              <IconCopy size={11} />
            )}
          </button>
          {onEditPrefill && (
            <button
              type="button"
              data-testid="user-msg-edit-btn"
              onClick={() => onEditPrefill(message.content)}
              className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
              title={t('chat.action.editResend')}
              aria-label={t('chat.action.editResend')}
            >
              <IconPencil size={11} />
            </button>
          )}
          <button
            type="button"
            onClick={() => onRewind(messageIndex)}
            className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1"
            title={t('rewind.openButton')}
            aria-label={t('rewind.openButton')}
          >
            <IconHistory size={11} />
            <span className="text-[10px]">{t('rewind.openButton')}</span>
          </button>
          <button
            type="button"
            onClick={() => onFork(messageIndex)}
            className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer flex items-center gap-1"
            title={t('chat.action.branchTitle')}
            aria-label={t('chat.action.branchTitle')}
          >
            <IconGitBranch size={11} />
            <span className="text-[10px]">{t('chat.action.branch')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const ChatStreamView: React.FC<ChatStreamViewProps> = ({
  sessionId,
  isSplitPane = false,
  compactSidebar = false,
  onCloseSplit,
  onToggleSplit,
  onToggleBrowser,
  isBrowserOpen = true,
  onToggleSession,
  isSessionOpen = true,
  activeRightTab = null,
  isRightPaneOpen = false,
  onToggleRightTab,
  onReplyText,
  onOpenTerminal,
  onOpenFiles,
  onInspectToolCall,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const sessions = useStore(sessionsStore);
  const botSessions = useStore(botSessionsStore);
  const allSessions = useMemo(() => [...sessions, ...botSessions], [sessions, botSessions]);
  const globalActiveSessionId = useStore(activeSessionIdStore);
  const targetSessionId = sessionId || globalActiveSessionId;
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isTitleMenuOpen, setIsTitleMenuOpen] = useState(false);
  const [isRenamingTitle, setIsRenamingTitle] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [isGroupMenuOpen, setIsGroupMenuOpen] = useState(false);
  const [isBotMenuOpen, setIsBotMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const titleMenuRef = useRef<HTMLDivElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const groupMenuRef = useRef<HTMLDivElement | null>(null);
  const botMenuRef = useRef<HTMLDivElement | null>(null);
  const localIsStreaming = useStore(isStreamingStore);

  const [rewindTarget, setRewindTarget] = useState<{
    isOpen: boolean;
    messageIndex: number | null;
  }>({ isOpen: false, messageIndex: null });
  const [isTablesModalOpen, setIsTablesModalOpen] = useState(false);
  const voiceNarrationEnabled = useStore($voiceNarrationEnabled);
  const isSpeakingNarration = useStore($isSpeakingNarration);
  const lastNarratedMsgIdRef = useRef<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  // Screen-reader announcer: says the finished reply once, on the
  // streaming -> complete transition. Token-by-token live regions would
  // flood assistive tech, so this is deliberately completion-only.
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const wasStreamingRef = useRef(false);
  // Messages shown as exact raw source instead of rendered rich content
  // (the "ver bruto" toggle in each message's more-menu).
  const [rawViewMessageIds, setRawViewMessageIds] = useState<ReadonlySet<string>>(new Set());
  const toggleRawView = useCallback((messageId: string) => {
    setRawViewMessageIds((prev) => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isSpeakingNarration && speakingMessageId !== null) {
      setSpeakingMessageId(null);
    }
  }, [isSpeakingNarration, speakingMessageId]);
  const [reactionsEnabled] = useState<boolean>(() =>
    readScopedSetting('chat.reactions_enabled', true, { scope: 'global' }),
  );
  const agentReactionsByRow = useStore($agentReactionsByRow);
  // Durable row ids learned from `message.react` responses, so the second tap
  // on a live message addresses the persisted row directly instead of asking
  // the backend to guess the newest one.
  const rowIdByMessageIdRef = useRef(new Map<string, number>());
  const reactionSeqRef = useRef(new Map<string, number>());
  const [reactionsByMessageId, setReactionsByMessageId] = useState<Readonly<Record<string, string>>>(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('zavorth:message-reactions');
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, string>;
          const migrated: Record<string, string> = {};
          for (const [msgId, value] of Object.entries(parsed)) {
            // Legacy thumbs-only values migrate to their tapback glyphs.
            const glyph = migrateLegacyReaction(value);
            if (isTapbackReaction(glyph)) {
              migrated[msgId] = glyph;
            }
          }
          return migrated;
        }
      }
    } catch (error) { rendererLogger.debug('ignore storage failure', error); }
    return {};
  });
  const reactionsByMessageIdRef = useRef(reactionsByMessageId);
  reactionsByMessageIdRef.current = reactionsByMessageId;

  const persistLocalReactions = useCallback((next: Readonly<Record<string, string>>) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('zavorth:message-reactions', JSON.stringify(next));
      }
    } catch (error) { rendererLogger.debug('ignore storage failure', error); }
  }, []);

  const [isTranscriptSearchOpen, setIsTranscriptSearchOpen] = useState(false);
  const [isChatDragOver, setIsChatDragOver] = useState(false);
  const [activeTimelineTurnId, setActiveTimelineTurnId] = useState<string | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [transcriptFilter, setTranscriptFilter] = useState<TranscriptContentFilter>('all');
  const [activeSearchMatchIdx, setActiveSearchMatchIdx] = useState(0);
  const transcriptSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [lightboxItem, setLightboxItem] = useState<MediaLightboxItem | null>(null);
  const globalLightboxItem = useStore($lightboxRequest);
  const activeLightboxItem = lightboxItem ?? globalLightboxItem;

  // Unified Chat Hook (routes through gateway when live)
  const unifiedChat = useUnifiedChat(targetSessionId);
  const sessionSlices = useStore($sessionSlices);
  const currentSlice = targetSessionId ? sessionSlices[targetSessionId] : undefined;
  const rawIsStreaming = unifiedChat.isStreaming && (currentSlice ? currentSlice.busy : true);
  const [streamHoldActive, setStreamHoldActive] = useState(false);

  useEffect(() => {
    if (rawIsStreaming) {
      setStreamHoldActive(true);
      return;
    }
    const timer = setTimeout(() => {
      setStreamHoldActive(false);
    }, TURN_STREAM_HOLD_MS);
    return () => clearTimeout(timer);
  }, [rawIsStreaming]);

  const isStreaming = rawIsStreaming;
  const isStreamingOrHolding = rawIsStreaming || streamHoldActive;

  // Tokenomics & Gateway Stores
  const activeTelemetry = useStore($activeReasoningTelemetry);
  const approvals = useStore(approvalsStore);

  const bots = useStore(botsStore);
  const showReasoning = useStore(reasoningDisplayStore);
  const chatDensity = useStore(chatDensityStore);

  const densityContainerClass =
    chatDensity === 'compact'
      ? 'max-w-[720px] gap-4'
      : chatDensity === 'spacious'
        ? 'max-w-[840px] gap-8'
        : 'max-w-[768px] gap-6';
  const botGroups = useStore(botGroupsStore);
  const gatewayGroups = useStore(gatewayGroupsStore);
  const gatewaySessions = useStore(gatewaySessionsStore);
  const openRoomId = useStore(activeGroupIdStore);
  const activeSession = allSessions.find((s) => s.id === targetSessionId);

  // The room is a real gateway room: only the main pane renders its transcript
  const openRoom = openRoomId
    ? gatewayGroups.find((group) => group.id === openRoomId) ?? null
    : null;
  const isOpenRoom = Boolean(openRoomId) && !isSplitPane;

  const isGroupSession = Boolean(
    isOpenRoom ||
    activeSession?.workspaceId === 'group' ||
    (activeSession?.id && activeSession.id.startsWith('bot-group-')) ||
    botGroups.some((g: BotGroupSummary) => g.sessionId === targetSessionId || g.id === targetSessionId)
  );

  const isLegacyGroup = isGroupSession && !openRoomId;

  const activeGroup = useMemo(() => {
    if (!isGroupSession) return null;
    if (openRoomId) {
      return (
        botGroups.find((g: BotGroupSummary) => g.id === openRoomId) ??
        gatewayGroups.find((g: BotGroupSummary) => g.id === openRoomId) ??
        null
      );
    }
    return (
      botGroups.find(
        (g: BotGroupSummary) =>
          g.sessionId === targetSessionId ||
          g.id === targetSessionId ||
          g.id === activeSession?.id?.replace(/^bot-group-/, '')
      ) ??
      gatewayGroups.find((g: BotGroupSummary) => g.id === targetSessionId) ??
      null
    );
  }, [isGroupSession, openRoomId, botGroups, gatewayGroups, targetSessionId, activeSession]);

  const membersKnown = isOpenRoom ? Boolean(openRoom) : Boolean(activeGroup?.memberIds);
  const roomPolicy = openRoom?.routing ?? (isLegacyGroup ? activeGroup?.routing : undefined);
  const roomMembers = useRoomMembers(isOpenRoom ? openRoomId : null);

  const groupMembers = useMemo(() => {
    if (isOpenRoom) {
      if (!openRoom && roomMembers.members.length === 0) return [];
      const memberIds =
        openRoom && openRoom.memberIds.length > 0
          ? openRoom.memberIds
          : roomMembers.members.map((m) => m.sessionId);
      return memberIds.map((sessionId) => {
        const fromHook = roomMembers.bySessionId.get(sessionId);
        const gatewaySession = gatewaySessions.find((s) => s.id === sessionId);
        const fromBot = bots.find(
          (b: BotSummary) =>
            (gatewaySession?.agentId && b.id === gatewaySession.agentId) ||
            b.id === sessionId,
        );
        return {
          id: sessionId,
          name: fromBot?.name ?? fromHook?.displayName ?? t('common.unknown'),
          shape: fromBot?.shape,
          color: fromBot?.color,
        };
      });
    }
    const memberIds = activeGroup?.memberIds ?? [];
    return memberIds.map((id) => {
      const b = bots.find((bot: BotSummary) => bot.id === id);
      return {
        id,
        name: b?.name ?? id,
        shape: b?.shape,
        color: b?.color,
      };
    });
  }, [isOpenRoom, openRoom, roomMembers, activeGroup, bots, gatewaySessions, t]);
  const groupMemberNames =
    groupMembers.length > 0
      ? groupMembers.map((member) => member.name).join(' · ')
      : t('common.unknown');
  const groupTitle = openRoom?.title ?? activeGroup?.title ?? activeSession?.title ?? t('common.unknown');
  const groupMetadataUnavailable = isOpenRoom && !openRoom;

  const activeBot = useMemo(() => {
    if (activeSession?.botId) {
      return bots.find((b: BotSummary) => b.id === activeSession.botId);
    }
    return bots.find((b: BotSummary) => b.id === targetSessionId || `bot-session-${b.id}` === targetSessionId);
  }, [bots, activeSession, targetSessionId]);

  const isBotSession = Boolean(activeBot || activeSession?.workspaceId === 'bots');

  // Messages resolution: prioritize unified chat messages, fallback to local activeSession
  const rawMessages = useMemo(() => {
    if (unifiedChat.messages.length > 0) {
      return unifiedChat.messages;
    }
    return activeSession?.messages ?? [];
  }, [unifiedChat.messages, activeSession?.messages]);

  const hasSessionTables = useMemo(
    () => extractMarkdownTablesFromMessages(rawMessages).length > 0,
    [rawMessages],
  );

  /**
   * When the agent applies an avatar through `avatar_set`, the persona file
   * changed behind the store's back. Re-read it once per successful call so
   * the new face appears in this transcript without a relaunch.
   */
  const appliedAvatarCallRef = useRef<string | null>(null);
  useEffect(() => {
    let appliedCallId: string | null = null;
    for (const message of rawMessages) {
      for (const call of message.toolCalls ?? []) {
        if (call.toolName === 'avatar_set' && call.status === 'success') {
          appliedCallId = call.id;
        }
      }
    }
    if (!appliedCallId || appliedCallId === appliedAvatarCallRef.current) return;
    appliedAvatarCallRef.current = appliedCallId;
    void refreshAssistantAvatar();
  }, [rawMessages]);

  useEffect(() => {
    if (!shouldAutoNarrate({ narrationEnabled: voiceNarrationEnabled, autoSpeak: $voiceAutoSpeak.get() })) {
      stopVoiceNarration();
      return;
    }
    if (isStreaming) return;
    const latestAssistant = [...rawMessages]
      .reverse()
      .find((msg) => msg.role === 'assistant' && msg.content.trim().length > 0);
    if (!latestAssistant || latestAssistant.id === lastNarratedMsgIdRef.current) return;
    lastNarratedMsgIdRef.current = latestAssistant.id;
    speakAssistantNarration(latestAssistant.content);
  }, [isStreaming, rawMessages, voiceNarrationEnabled]);

  // Announce the finished reply to assistive tech exactly once per turn.
  useEffect(() => {
    const wasStreaming = wasStreamingRef.current;
    wasStreamingRef.current = isStreaming;
    if (!wasStreaming || isStreaming) return;
    const announcement = buildAssistantCompletionAnnouncement(rawMessages);
    if (!announcement) return;
    setLiveAnnouncement('');
    const frame = requestAnimationFrame(() => setLiveAnnouncement(announcement));
    return () => cancelAnimationFrame(frame);
  }, [isStreaming, rawMessages]);

  const wasStreamingCueRef = useRef(false);
  useEffect(() => {
    const wasStreaming = wasStreamingCueRef.current;
    wasStreamingCueRef.current = isStreaming;
    if (!wasStreaming && isStreaming) {
      startThinkingCue();
      return;
    }
    if (!wasStreaming || isStreaming) return;
    stopThinkingCue();
    const latestAssistant = [...rawMessages].reverse().find((msg) => msg.role === 'assistant');
    const latestFailed = Boolean(
      latestAssistant &&
        ((latestAssistant as WorkspaceMessage & { error?: string }).error ||
          (latestAssistant as WorkspaceMessage).deliveryStatus === 'failed'),
    );
    if (latestFailed) {
      playTurnErrorCue();
    } else if (latestAssistant) {
      playTurnCompletionCue();
    }
  }, [isStreaming, rawMessages]);

  // Windowing state: start with DEFAULT_WINDOW_SIZE (120). The per-session
  // reading position is restored by the scroll effect that lives beside the
  // scroll refs below, because it needs the persistence helpers.
  const [visibleCount, setVisibleCount] = useState<number>(DEFAULT_WINDOW_SIZE);

  const { visibleMessages, hiddenCount } = useMemo(
    () => computeTranscriptWindow(rawMessages, visibleCount),
    [rawMessages, visibleCount]
  );

  const handleOpenInFiles = useCallback(
    (filePath: string) => {
      if (filePath) {
        openFileInSidePanel(filePath);
        return;
      }
      onOpenFiles?.();
    },
    [onOpenFiles],
  );

  const handleOpenUrlInApp = useCallback((url: string) => {
    openUrlInEmbeddedBrowser(url);
  }, []);

  const handleOpenUrlExternal = useCallback((url: string) => {
    void openUrlExternally(url);
  }, []);

  const handleOpenFileExternal = useCallback((filePath: string) => {
    void openFileExternally(filePath);
  }, []);

  const handleRetryTurn = useCallback(
    (failedMessageId: string) => {
      if (!targetSessionId || !failedMessageId) return;
      void retryFailedTurn(targetSessionId, failedMessageId);
    },
    [targetSessionId],
  );

  const matchingTurnIds = useMemo(
    () => filterTranscriptMessages(visibleMessages, transcriptQuery, transcriptFilter),
    [transcriptFilter, transcriptQuery, visibleMessages],
  );

  const activeMatchTurnId =
    matchingTurnIds.length > 0
      ? matchingTurnIds[Math.min(activeSearchMatchIdx, matchingTurnIds.length - 1)]
      : null;

  useEffect(() => {
    setActiveSearchMatchIdx(0);
  }, [transcriptFilter, transcriptQuery, targetSessionId]);

  useEffect(() => {
    if (!activeMatchTurnId || !containerRef.current) return;
    const targetEl = containerRef.current.querySelector(
      `[data-turn-id="${activeMatchTurnId}"]`,
    ) as HTMLElement | null;
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeMatchTurnId]);

  useEffect(() => {
    const onGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        toggleZenFocusMode();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        if (isOpenRoom || isLegacyGroup) return;
        event.preventDefault();
        setIsTranscriptSearchOpen(true);
        requestAnimationFrame(() => transcriptSearchInputRef.current?.focus());
      } else if (event.key === 'Escape' && isTranscriptSearchOpen) {
        setIsTranscriptSearchOpen(false);
        setTranscriptQuery('');
        setTranscriptFilter('all');
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [isLegacyGroup, isOpenRoom, isTranscriptSearchOpen]);

  const stepSearchMatch = useCallback(
    (delta: number) => {
      if (matchingTurnIds.length === 0) return;
      setActiveSearchMatchIdx(
        (prev) => (prev + delta + matchingTurnIds.length) % matchingTurnIds.length,
      );
    },
    [matchingTurnIds.length],
  );

  const handleToggleMessageSpeak = useCallback(
    (msgId: string, content: string) => {
      if (speakingMessageId === msgId) {
        stopVoiceNarration();
        setSpeakingMessageId(null);
        return;
      }
      stopVoiceNarration();
      setSpeakingMessageId(msgId);
      speakAssistantNarration(content);
    },
    [speakingMessageId],
  );

  const toggleMessageReaction = useCallback(
    (msgId: string, reaction: string, role: MessageRole) => {
      const snapshot = reactionsByMessageIdRef.current;
      const previousEmoji = snapshot[msgId];
      const nextEmoji = toggleUserReaction(previousEmoji, reaction);

      const optimistic: Record<string, string> = { ...snapshot };
      if (nextEmoji) optimistic[msgId] = nextEmoji;
      else delete optimistic[msgId];
      reactionsByMessageIdRef.current = optimistic;
      setReactionsByMessageId(optimistic);
      persistLocalReactions(optimistic);

      const client = getRendererGatewayClient();
      if (!client || !targetSessionId || client.state !== 'connected') return;

      // One sequence per message: a slow answer from an earlier tap must never
      // overwrite the intent of a later one.
      const seq = (reactionSeqRef.current.get(msgId) ?? 0) + 1;
      reactionSeqRef.current.set(msgId, seq);

      const rowId = persistedRowId(msgId) ?? rowIdByMessageIdRef.current.get(msgId) ?? null;
      void client
        .reactToMessage(
          reactionRequestParams({
            sessionId: targetSessionId,
            rowId,
            ...(rowId === null
              ? { newestRole: role === 'user' ? ('user' as const) : ('assistant' as const) }
              : {}),
            emoji: nextEmoji,
            author: 'user',
          }),
        )
        .then((raw) => {
          if (reactionSeqRef.current.get(msgId) !== seq) return;
          const { rowId: confirmedRowId, reactions } = readMessageReactResult(raw);
          if (confirmedRowId === null) return;
          rowIdByMessageIdRef.current.set(msgId, confirmedRowId);
          const { userEmoji } = applyPersistedReactions(confirmedRowId, reactions);
          const authoritative: Record<string, string> = { ...reactionsByMessageIdRef.current };
          if (userEmoji) authoritative[msgId] = userEmoji;
          else delete authoritative[msgId];
          reactionsByMessageIdRef.current = authoritative;
          setReactionsByMessageId(authoritative);
          persistLocalReactions(authoritative);
        })
        .catch((error: unknown) => {
          if (reactionSeqRef.current.get(msgId) !== seq) return;
          const rollback: Record<string, string> = { ...reactionsByMessageIdRef.current };
          if (previousEmoji) rollback[msgId] = previousEmoji;
          else delete rollback[msgId];
          reactionsByMessageIdRef.current = rollback;
          setReactionsByMessageId(rollback);
          persistLocalReactions(rollback);
          rendererLogger.warn('[reactions] message.react failed', error);
          toast.error(t('chat.reaction.failed'));
        });
    },
    [persistLocalReactions, targetSessionId, t, toast],
  );

  const agentReactionsForMessage = useCallback(
    (msgId: string) => {
      const rowId = persistedRowId(msgId) ?? rowIdByMessageIdRef.current.get(msgId);
      return rowId ? (agentReactionsByRow[String(rowId)] ?? []) : [];
    },
    [agentReactionsByRow],
  );

  const handlePrefillComposer = useCallback((text: string) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('zavorth:prefill-composer', { detail: { text } }));
    }
  }, []);

  // Scroll management: input-intent auto-follow and smooth scrollTop preservation
  const containerRef = useRef<HTMLDivElement>(null);
  const followIntentRef = useRef<FollowIntentState>(createFollowIntentState());
  const isNearBottomRef = useRef(true);
  // Hot cache of each session's reading position; disk is the durable copy.
  const scrollBySessionRef = useRef(new Map<string, ThreadScrollState>());
  const targetSessionIdRef = useRef(targetSessionId);
  targetSessionIdRef.current = targetSessionId;
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const [isFollowPaused, setIsFollowPaused] = useState(false);


  // Scroll virtualization inside the window above: only turns near the
  // viewport are mounted; spacers preserve the full scroll height so every
  // scrollTop-based behavior (follow-tail, load-older anchoring, restore)
  // keeps working unchanged. Heights are measured after mount and cached.
  const turnHeightsRef = useRef(new Map<string, number>());
  const [turnHeightsVersion, setTurnHeightsVersion] = useState(0);
  const measureScheduleRef = useRef(false);
  const [scrollViewport, setScrollViewport] = useState<{ top: number; height: number }>({ top: 0, height: 0 });
  const scrollViewportFrameRef = useRef<number | null>(null);
  const [forcedTurnId, setForcedTurnId] = useState<string | null>(null);

  const measureTurnNode = useCallback((messageId: string) => (el: HTMLElement | null) => {
    if (!el) return;
    const height = el.offsetHeight;
    if (!(height > 0)) return;
    const previous = turnHeightsRef.current.get(messageId);
    if (previous !== undefined && Math.abs(previous - height) < 1) return;
    turnHeightsRef.current.set(messageId, height);
    if (!measureScheduleRef.current) {
      measureScheduleRef.current = true;
      requestAnimationFrame(() => {
        measureScheduleRef.current = false;
        setTurnHeightsVersion((version) => version + 1);
      });
    }
  }, []);

  const forcedTurnIndex = useMemo(() => {
    if (!forcedTurnId) return null;
    const index = visibleMessages.findIndex((message) => message.id === forcedTurnId);
    return index >= 0 ? index : null;
  }, [forcedTurnId, visibleMessages]);

  const virtualWindow = useMemo(() => {
    void turnHeightsVersion;
    const offsets = buildTurnOffsets(
      visibleMessages.map((message) => turnHeightsRef.current.get(message.id)),
    );
    return computeVirtualWindow({
      offsets,
      scrollTop: scrollViewport.top,
      viewportHeightPx: scrollViewport.height,
      followBottom: !isFollowPaused,
      forcedIndex: forcedTurnIndex,
    });
  }, [visibleMessages, turnHeightsVersion, scrollViewport, isFollowPaused, forcedTurnIndex]);

  const renderedMessages = useMemo(
    () => visibleMessages.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [visibleMessages, virtualWindow],
  );

  const currentScrollStorageKey = useCallback(
    () =>
      threadScrollStorageKey({
        mode: gatewayStatusStore.get().mode,
        profileName: gatewayStatusStore.get().profileName,
      }),
    [],
  );

  const readThreadScrollState = useCallback(
    (sessionId: string): ThreadScrollState => {
      const cached = scrollBySessionRef.current.get(sessionId);
      if (cached) return cached;
      const persisted = getThreadScrollPosition(sessionId, currentScrollStorageKey());
      if (persisted) {
        scrollBySessionRef.current.set(sessionId, persisted);
        return persisted;
      }
      return THREAD_SCROLL_BOTTOM;
    },
    [currentScrollStorageKey],
  );

  const scrollPersistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollWriteRef = useRef<{
    readonly sessionId: string;
    readonly state: ThreadScrollState;
    readonly storageKey: string;
  } | null>(null);

  // Writes coalesce; the storage key is captured with the state so a profile
  // switch between scroll and flush cannot file the position under the wrong
  // profile.
  const flushScrollPersist = useCallback(() => {
    if (scrollPersistTimerRef.current !== null) {
      clearTimeout(scrollPersistTimerRef.current);
      scrollPersistTimerRef.current = null;
    }
    const pending = pendingScrollWriteRef.current;
    pendingScrollWriteRef.current = null;
    if (pending) {
      saveThreadScrollPosition(pending.sessionId, pending.state, pending.storageKey);
    }
  }, []);

  useEffect(() => flushScrollPersist, [flushScrollPersist]);

  // Reset window size on session change and restore this session's reading
  // position after layout settles. Flushing first files the outgoing session's
  // last scroll under its own key before the incoming one can replace it.
  useEffect(() => {
    flushScrollPersist();
    turnHeightsRef.current.clear();
    setForcedTurnId(null);
    setVisibleCount(DEFAULT_WINDOW_SIZE);
    if (!targetSessionId) return;
    const saved = readThreadScrollState(targetSessionId);
    const frame = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container) return;
      container.scrollTop = threadScrollTargetTop(saved, container);
      if (saved.kind === 'bottom') {
        followIntentRef.current = resumeFollowIntent();
        isNearBottomRef.current = true;
        setIsFollowPaused(false);
        setShowJumpToBottom(false);
      } else {
        followIntentRef.current = pauseFollowOnUserInput(createFollowIntentState(), 'user-scroll');
        isNearBottomRef.current = false;
        setIsFollowPaused(true);
        setShowJumpToBottom(rawMessages.length > 0);
      }
    });
    return () => cancelAnimationFrame(frame);
    // rawMessages intentionally excluded: restore runs once per switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetSessionId, flushScrollPersist, readThreadScrollState]);

  const handleJumpToTurn = useCallback((turnId: string) => {
    const container = containerRef.current;
    if (!container) return;
    const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(turnId) : turnId;
    const targetEl = container.querySelector(`[data-turn-id="${escapedId}"]`);
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // The turn is virtualized out of the mounted slice: force its range to
    // mount, then the effect below scrolls to it once it exists.
    setForcedTurnId(turnId);
  }, []);

  useEffect(() => {
    if (!forcedTurnId) return;
    const container = containerRef.current;
    const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(forcedTurnId) : forcedTurnId;
    const targetEl = container?.querySelector(`[data-turn-id="${escapedId}"]`);
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [forcedTurnId, renderedMessages]);

  useEffect(() => {
    const onFocusMessage = (event: Event): void => {
      const detail = (event as CustomEvent<{ readonly sessionId?: string; readonly messageId?: string }>).detail;
      if (!detail?.messageId) return;
      if (detail.sessionId && detail.sessionId !== targetSessionId) return;
      requestAnimationFrame(() => handleJumpToTurn(detail.messageId!));
    };
    window.addEventListener('zavorth:focus-message', onFocusMessage);
    return () => window.removeEventListener('zavorth:focus-message', onFocusMessage);
  }, [handleJumpToTurn, targetSessionId]);

  const pauseAutoFollow = useCallback((reason: 'user-scroll' | 'selection') => {
    const next = pauseFollowOnUserInput(followIntentRef.current, reason);
    if (next !== followIntentRef.current) {
      followIntentRef.current = next;
      isNearBottomRef.current = false;
      setIsFollowPaused(true);
      setShowJumpToBottom(rawMessages.length > 0);
    }
  }, [rawMessages.length]);

  const handleContainerWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    setForcedTurnId(null);
    if (e.deltaY < 0) {
      pauseAutoFollow('user-scroll');
    }
  }, [pauseAutoFollow]);

  const handleContainerTouchStart = useCallback(() => {
    setForcedTurnId(null);
    pauseAutoFollow('user-scroll');
  }, [pauseAutoFollow]);

  const handleContainerKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'PageUp' || e.key === 'ArrowUp' || e.key === 'Home') {
      pauseAutoFollow('user-scroll');
    }
  }, [pauseAutoFollow]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (scrollViewportFrameRef.current === null) {
      scrollViewportFrameRef.current = requestAnimationFrame(() => {
        scrollViewportFrameRef.current = null;
        setScrollViewport((prev) =>
          prev.top === el.scrollTop && prev.height === el.clientHeight
            ? prev
            : { top: el.scrollTop, height: el.clientHeight },
        );
      });
    }
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const next = reconcileFollowOnScroll(followIntentRef.current, distanceToBottom);
    followIntentRef.current = next;
    isNearBottomRef.current = next.following;
    setIsFollowPaused(!next.following);
    setShowJumpToBottom(!next.following && rawMessages.length > 0);
    const sessionId = targetSessionIdRef.current;
    if (sessionId) {
      const state: ThreadScrollState = next.following
        ? THREAD_SCROLL_BOTTOM
        : { kind: 'offset', fromBottom: Math.max(0, distanceToBottom) };
      scrollBySessionRef.current.set(sessionId, state);
      pendingScrollWriteRef.current = {
        sessionId,
        state,
        storageKey: currentScrollStorageKey(),
      };
      if (scrollPersistTimerRef.current !== null) {
        clearTimeout(scrollPersistTimerRef.current);
      }
      scrollPersistTimerRef.current = setTimeout(flushScrollPersist, 250);
    }
  }, [rawMessages.length, currentScrollStorageKey, flushScrollPersist]);

  const scrollToBottom = useCallback(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
      followIntentRef.current = resumeFollowIntent();
      isNearBottomRef.current = true;
      setIsFollowPaused(false);
      setShowJumpToBottom(false);
      const sessionId = targetSessionIdRef.current;
      if (sessionId) {
        scrollBySessionRef.current.set(sessionId, THREAD_SCROLL_BOTTOM);
        pendingScrollWriteRef.current = {
          sessionId,
          state: THREAD_SCROLL_BOTTOM,
          storageKey: currentScrollStorageKey(),
        };
        flushScrollPersist();
      }
    }
  }, [currentScrollStorageKey, flushScrollPersist]);

  // Stick to bottom on new messages if following
  useEffect(() => {
    if (followIntentRef.current.following && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [rawMessages.length, rawMessages[rawMessages.length - 1]?.content]);

  // Backward loading handler preserving scrollTop position
  const handleLoadOlder = useCallback(() => {
    const container = containerRef.current;
    if (!container) {
      setVisibleCount((prev) => prev + WINDOW_INCREMENT_PAGE);
      return;
    }

    const previousScrollHeight = container.scrollHeight;
    const previousScrollTop = container.scrollTop;

    setVisibleCount((prev) => prev + WINDOW_INCREMENT_PAGE);

    requestAnimationFrame(() => {
      if (containerRef.current) {
        const heightDelta = containerRef.current.scrollHeight - previousScrollHeight;
        containerRef.current.scrollTop = previousScrollTop + heightDelta;
      }
    });
  }, []);

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const formatTime = (ts: number): string => {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleForkSession = useCallback(
    async (messageIndex: number) => {
      try {
        const sessionTitle = activeSession?.title ?? t('chat.thread.fallbackTitle');
        const messagesToFork = rawMessages.slice(0, messageIndex + 1);
        const newTitle = `${sessionTitle} (Fork)`;
        const newSessionId = await createNewSession(newTitle);

        const clonedMessages: WorkspaceMessage[] = messagesToFork.map((msg, i) => {
          const wm = msg as WorkspaceMessage;
          return {
            id: `fork-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            role: msg.role as 'user' | 'assistant' | 'system',
            content: msg.content,
            timestamp: msg.timestamp,
            thoughts: wm.thoughts,
            thinkingDurationMs: wm.thinkingDurationMs,
            tokenomics: wm.tokenomics,
            toolCalls: wm.toolCalls ? [...wm.toolCalls] : undefined,
            attachments: wm.attachments ? [...wm.attachments] : undefined,
            widgetIds: wm.widgetIds ? [...wm.widgetIds] : undefined,
            codeCitations: wm.codeCitations ? [...wm.codeCitations] : undefined,
          };
        });

        sessionsStore.set(
          sessionsStore.get().map((s) =>
            s.id === newSessionId
              ? {
                  ...s,
                  messages: clonedMessages,
                  parentSessionId: targetSessionId,
                  branchKind: 'fork' as const,
                  updatedAt: Date.now(),
                }
              : s
          )
        );
        patchSessionSlice(newSessionId, { messages: clonedMessages });
        toast.success(t('toast.success.sessionDuplicated'));
      } catch (error) {
        const errorMsg = error instanceof Error ? error.message : 'Failed to fork session';
        rendererLogger.error('[ChatStreamView] Failed to fork session:', error);
        toast.error(errorMsg);
      }
    },
    [activeSession?.title, rawMessages, t, toast]
  );

  const handleOpenSecondOpinion = useCallback(
    async (messageIndex: number) => {
      try {
        const sessionTitle = activeSession?.title ?? t('chat.thread.fallbackTitle');
        const messagesToCompare = rawMessages.slice(0, messageIndex + 1);
        const newSessionId = await createNewSession(`${sessionTitle} · Split`);
        const clonedMessages: WorkspaceMessage[] = messagesToCompare.map((msg, i) => {
          const wm = msg as WorkspaceMessage;
          return {
            id: `compare-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            role: msg.role as 'user' | 'assistant' | 'system',
            content: msg.content,
            timestamp: msg.timestamp,
            thoughts: wm.thoughts,
            thinkingDurationMs: wm.thinkingDurationMs,
            tokenomics: wm.tokenomics,
            toolCalls: wm.toolCalls ? [...wm.toolCalls] : undefined,
            attachments: wm.attachments ? [...wm.attachments] : undefined,
            widgetIds: wm.widgetIds ? [...wm.widgetIds] : undefined,
            codeCitations: wm.codeCitations ? [...wm.codeCitations] : undefined,
          };
        });
        sessionsStore.set(
          sessionsStore.get().map((s) =>
            s.id === newSessionId
              ? {
                  ...s,
                  messages: clonedMessages,
                  parentSessionId: targetSessionId,
                  branchKind: 'fork' as const,
                  updatedAt: Date.now(),
                }
              : s,
          ),
        );
        patchSessionSlice(newSessionId, { messages: clonedMessages });
        if (targetSessionId) {
          activeSessionIdStore.set(targetSessionId);
        }
        setSplitSession(newSessionId);
      } catch (error) {
        rendererLogger.error('[ChatStreamView] Failed to open split comparison:', error);
      }
    },
    [activeSession?.title, rawMessages, t, targetSessionId],
  );

  const handleApproval = useCallback(
    async (approvalId: string, decision: 'approve' | 'reject', reason?: string) => {
      if (!targetSessionId) return;
      try {
        await resolveGatewayApproval(approvalId, decision, targetSessionId);
      } catch (error) { rendererLogger.debug('Fallback to local session bus', error); }
      if (decision === 'approve') {
        triggerHaptic('success');
        approvePendingRequest(targetSessionId, approvalId);
      } else {
        triggerHaptic('cancel');
        rejectPendingRequest(targetSessionId, approvalId, reason);
      }
    },
    [targetSessionId]
  );

  useEffect(() => {
    setIsTitleMenuOpen(false);
    setIsRenamingTitle(false);
    setIsGroupMenuOpen(false);
    setIsBotMenuOpen(false);
  }, [targetSessionId]);

  useEffect(() => {
    if (isRenamingTitle) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus();
        renameInputRef.current?.select();
      });
    }
  }, [isRenamingTitle]);

  useEffect(() => {
    const anyMenuOpen = isExportMenuOpen || isTitleMenuOpen || isGroupMenuOpen || isBotMenuOpen;
    if (!anyMenuOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setIsExportMenuOpen(false);
      }
      if (titleMenuRef.current && !titleMenuRef.current.contains(target)) {
        setIsTitleMenuOpen(false);
        setIsRenamingTitle(false);
      }
      if (groupMenuRef.current && !groupMenuRef.current.contains(target)) {
        setIsGroupMenuOpen(false);
      }
      if (botMenuRef.current && !botMenuRef.current.contains(target)) {
        setIsBotMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExportMenuOpen(false);
        setIsTitleMenuOpen(false);
        setIsRenamingTitle(false);
        setIsGroupMenuOpen(false);
        setIsBotMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isExportMenuOpen, isTitleMenuOpen, isGroupMenuOpen, isBotMenuOpen]);

  const handleCommitRename = useCallback(() => {
    const trimmed = renameDraft.trim();
    if (!trimmed || !targetSessionId) {
      setIsRenamingTitle(false);
      return;
    }
    renameSession(targetSessionId, trimmed);
    toast.success(t('toast.success.sessionRenamed'));
    setIsRenamingTitle(false);
    setIsTitleMenuOpen(false);
  }, [renameDraft, targetSessionId, t, toast]);

  const buildExportMessages = useCallback((): readonly ExportableMessage[] => {
    return rawMessages.map((m) => {
      const wm = m as WorkspaceMessage;
      return {
        id: m.id,
        role: m.role,
        content: m.content,
        timestamp: m.timestamp,
        model: wm.tokenomics?.modelName,
        thinkingText: wm.thoughts,
      };
    });
  }, [rawMessages]);

  const handleExportMarkdown = useCallback(() => {
    const title = activeSession?.title ?? t('chat.thread.fallbackTitle');
    const md = formatSessionAsMarkdown(title, buildExportMessages());
    triggerFileDownload(`${slugifyFilename(title)}.md`, md, 'text/markdown;charset=utf-8');
    toast.success(t('toast.success.sessionExported'));
    setIsExportMenuOpen(false);
  }, [activeSession?.title, buildExportMessages, t, toast]);

  const handleExportJson = useCallback(() => {
    const title = activeSession?.title ?? t('chat.thread.fallbackTitle');
    const json = formatSessionAsJson(title, targetSessionId || 'session', buildExportMessages());
    triggerFileDownload(`${slugifyFilename(title)}.json`, json, 'application/json;charset=utf-8');
    toast.success(t('toast.success.sessionExported'));
    setIsExportMenuOpen(false);
  }, [activeSession?.title, buildExportMessages, targetSessionId, t, toast]);

  const handleCopyMarkdown = useCallback(() => {
    const title = activeSession?.title ?? t('chat.thread.fallbackTitle');
    const md = formatSessionAsMarkdown(title, buildExportMessages());
    void navigator.clipboard.writeText(md);
    toast.success(t('chat.export.copiedSuccess'));
    setIsExportMenuOpen(false);
  }, [activeSession?.title, buildExportMessages, t, toast]);

  return (
    <div
      className={
        compactSidebar
          ? 'flex-1 h-full flex flex-col bg-transparent overflow-hidden select-none'
          : 'flex-1 h-full flex flex-col bg-zv-canvas overflow-hidden select-none'
      }
    >
      {/* Window header */}
      {!compactSidebar && (
      <header className="h-11 px-4 border-b border-zv-line flex items-center justify-between shrink-0 bg-zv-canvas">
        {/* Title / Tabs Group */}
        {isGroupSession ? (
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0" data-testid="group-chat-header">
              <ChannelClusterAvatar members={groupMembers} size={28} />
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
                  <span className="text-[10.5px] text-zv-warning shrink-0" data-testid="group-chat-unavailable">
                    {t('statusbar.state.unavailable')}
                  </span>
                )}
                {membersKnown && (
                  <span
                    className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-muted shrink-0"
                    data-testid="room-member-count"
                  >
                    {t(
                      groupMembers.length === 1
                        ? 'room.header.memberCount.one'
                        : 'room.header.memberCount.many',
                      { count: groupMembers.length }
                    )}
                  </span>
                )}
              </div>
            </div>
            {isOpenRoom && openRoom ? (
              <RoomRuleControls
                roomId={openRoom.id}
                routing={openRoom.routing ?? 'everyone'}
                leaderSessionId={openRoom.leaderId ?? null}
              />
            ) : roomPolicy && !isLegacyGroup ? (
              <span
                className="text-[10px] px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-secondary shrink-0"
                data-testid="room-routing-policy"
                role="note"
                title={roomPolicy === 'auto' ? t('room.policy.auto.hint') : undefined}
                aria-label={
                  roomPolicy === 'auto'
                    ? `${t(roomPolicyLabel(roomPolicy))}: ${t('room.policy.auto.hint')}`
                    : t(roomPolicyLabel(roomPolicy))
                }
              >
                {t(roomPolicyLabel(roomPolicy))}
              </span>
            ) : null}
            {isLegacyGroup && (
              <span
                className="text-[10px] px-2 py-0.5 rounded-full bg-zv-raised border border-zv-line text-zv-warning shrink-0"
                data-testid="room-preview-badge"
                role="note"
                title={t('room.header.previewHint')}
                aria-label={`${t('room.header.preview')}: ${t('room.header.previewHint')}`}
              >
                {t('room.header.preview')}
              </span>
            )}
          </div>
        ) : isBotSession && activeBot ? (
          <div
            className="flex items-center gap-2.5 min-w-0"
            data-testid="bot-chat-header"
            title={activeBot.role ?? t('bots.chat.defaultRole')}
          >
            <div className="shrink-0">
              <ProceduralAvatar
                size={26}
                name={activeBot.name}
                shape={activeBot.shape}
                color={activeBot.color}
                motion="idle"
                mood={resolveAvatarMoodForTool({
                  isStreaming,
                  activeToolName: rawMessages[rawMessages.length - 1]?.toolCalls?.find(
                    (tc) => tc.status === 'running',
                  )?.toolName,
                })}
                interactive
              />
            </div>
            <h2 className="text-[13.5px] font-semibold text-zv-primary tracking-tight truncate">
              {activeBot.name}
            </h2>
          </div>
        ) : (
          <div className="relative min-w-0 flex-1 pr-2" ref={titleMenuRef}>
            <button
              type="button"
              data-testid="session-title-menu-btn"
              onClick={() => {
                setIsTitleMenuOpen((prev) => {
                  const next = !prev;
                  if (!next) setIsRenamingTitle(false);
                  return next;
                });
              }}
              aria-expanded={isTitleMenuOpen}
              aria-haspopup="menu"
              className="flex items-center gap-1.5 min-w-0 max-w-full px-1.5 py-1 -ml-1.5 rounded-md hover:bg-zv-hover transition-colors cursor-pointer text-left"
            >
              <h2 className="text-[12.5px] font-medium text-zv-primary truncate">
                {activeSession?.title ?? t('chat.thread.fallbackTitle')}
              </h2>
              <IconChevronDown
                size={12}
                className={`text-zv-muted shrink-0 transition-transform duration-150 ${
                  isTitleMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isTitleMenuOpen && (
              <div
                role="menu"
                data-testid="session-title-menu"
                className="absolute left-0 top-9 z-50 w-64 rounded-xl border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1.5 shadow-xl text-[12px] flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
              >
                {isRenamingTitle ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleCommitRename();
                    }}
                    className="flex items-center gap-1 p-1"
                    data-testid="session-rename-form"
                  >
                    <input
                      ref={renameInputRef}
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setIsRenamingTitle(false);
                        }
                      }}
                      placeholder={t('chat.header.renamePlaceholder')}
                      data-testid="session-rename-input"
                      className="flex-1 min-w-0 bg-zv-canvas border border-zv-line focus:border-zv-line-strong rounded-md px-2 py-1 text-[12px] text-zv-primary placeholder-zv-muted outline-none"
                    />
                    <button
                      type="submit"
                      data-testid="session-rename-save"
                      className="p-1.5 rounded-md bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary cursor-pointer transition-colors"
                      title={t('action.save')}
                      aria-label={t('action.save')}
                    >
                      <IconCheck size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRenamingTitle(false)}
                      className="p-1.5 rounded-md hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer transition-colors"
                      title={t('action.cancel')}
                      aria-label={t('action.cancel')}
                    >
                      <IconX size={12} />
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="session-title-rename"
                    onClick={() => {
                      setRenameDraft(activeSession?.title ?? t('chat.thread.fallbackTitle'));
                      setIsRenamingTitle(true);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconPencil size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.header.rename')}</span>
                  </button>
                )}

                {rawMessages.length > 0 && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="session-title-fork"
                      onClick={() => {
                        setIsTitleMenuOpen(false);
                        void handleForkSession(rawMessages.length - 1);
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconGitBranch size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('chat.action.branchTitle')}</span>
                    </button>

                    <div className="border-t border-zv-line my-0.5" />

                    <button
                      type="button"
                      role="menuitem"
                      data-testid="session-title-export-md"
                      onClick={() => {
                        setIsTitleMenuOpen(false);
                        handleExportMarkdown();
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconFileText size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('chat.export.markdown')}</span>
                      <span className="ml-auto text-[10px] font-mono text-zv-muted/70">.md</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      data-testid="session-title-export-json"
                      onClick={() => {
                        setIsTitleMenuOpen(false);
                        handleExportJson();
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconCode size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('chat.export.json')}</span>
                      <span className="ml-auto text-[10px] font-mono text-zv-muted/70">.json</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* Action icons group */}
        {isGroupSession ? (
          <div className="flex items-center gap-1.5 text-zv-muted">
            {onToggleSession && (
              <button
                type="button"
                onClick={onToggleSession}
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  isSessionOpen
                    ? 'text-zv-primary bg-zv-overlay border border-zv-line'
                    : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.sessionDetails')}
                aria-label={t('workspace.sessionDetails')}
                data-testid="group-header-overview"
              >
                <IconLayoutSidebar size={13} />
              </button>
            )}
            <button
              type="button"
              onClick={onToggleSplit}
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.splitEditorHint')}
              aria-label={t('workspace.splitEditorHint')}
            >
              <IconLayoutColumns size={13} />
            </button>
            <div className="relative" ref={groupMenuRef}>
              <button
                type="button"
                data-testid="group-more-menu-btn"
                onClick={() => setIsGroupMenuOpen((prev) => !prev)}
                aria-expanded={isGroupMenuOpen}
                aria-haspopup="menu"
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  isGroupMenuOpen
                    ? 'bg-zv-raised text-zv-primary'
                    : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.selection.more')}
                aria-label={t('workspace.selection.more')}
              >
                <IconDots size={13} />
              </button>

              {isGroupMenuOpen && (
                <div
                  role="menu"
                  data-testid="group-more-menu"
                  className="absolute right-0 top-8 z-50 w-56 rounded-xl border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1.5 shadow-xl text-[12px] flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
                >
                  {onToggleSession && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsGroupMenuOpen(false);
                        onToggleSession();
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconLayoutSidebar size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('workspace.sessionDetails')}</span>
                    </button>
                  )}
                  {onToggleSplit && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsGroupMenuOpen(false);
                        onToggleSplit();
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconLayoutColumns size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('workspace.splitPane')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const groupTitle = activeGroup?.title ?? activeSession?.title ?? t('room.header.fallbackTitle');
                      void navigator.clipboard.writeText(groupTitle);
                      toast.success(t('action.copied'));
                      setIsGroupMenuOpen(false);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconCopy size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.header.copyTitle')}</span>
                  </button>
                  <div className="border-t border-zv-line my-0.5" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsGroupMenuOpen(false);
                      handleExportMarkdown();
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconFileText size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.export.markdown')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsGroupMenuOpen(false);
                      handleExportJson();
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconCode size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.export.json')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : isBotSession ? (
          <div className="flex items-center gap-1 text-zv-muted">
            {activeBot && (
              <>
                <button
                  type="button"
                  onClick={() => openRightPaneTab('screen')}
                  className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
                  title={t('bots.inspector.screen')}
                  data-testid="bot-header-screen"
                >
                  <IconDeviceDesktop size={11.5} />
                  <span>{t('screen.tabLabel')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openBotInspector(activeBot.id)}
                  className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
                  title={t('bots.inspector.open')}
                  data-testid="bot-header-edit"
                >
                  <IconPencil size={11} />
                  <span>{t('bots.chat.edit')}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const text = activeBot ? `Agent: ${activeBot.name}` : (activeGroup?.title ? `Group: ${activeGroup.title}` : activeSession?.title || 'Chat');
                void navigator.clipboard.writeText(text);
                toast.success(t('bots.chat.shared'));
              }}
              className="h-6 px-2 rounded-md text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover border border-zv-line transition-colors flex items-center gap-1 cursor-pointer"
              title={t('bots.chat.share')}
            >
              <IconShare size={11} />
              <span>{t('bots.chat.share')}</span>
            </button>
            <button
              type="button"
              onClick={onToggleSplit}
              className="p-1.5 rounded hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('workspace.splitEditorHint')}
            >
              <IconLayoutColumns size={13} />
            </button>
            <div className="relative" ref={botMenuRef}>
              <button
                type="button"
                data-testid="bot-more-menu-btn"
                onClick={() => setIsBotMenuOpen((prev) => !prev)}
                aria-expanded={isBotMenuOpen}
                aria-haspopup="menu"
                className={`p-1.5 rounded transition-colors cursor-pointer ${
                  isBotMenuOpen
                    ? 'bg-zv-raised text-zv-primary'
                    : 'hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('workspace.selection.more')}
                aria-label={t('workspace.selection.more')}
              >
                <IconDots size={13} />
              </button>

              {isBotMenuOpen && (
                <div
                  role="menu"
                  data-testid="bot-more-menu"
                  className="absolute right-0 top-8 z-50 w-56 rounded-xl border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1.5 shadow-xl text-[12px] flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
                >
                  {activeBot && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsBotMenuOpen(false);
                        openBotInspector(activeBot.id);
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconPencil size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('bots.sidebar.edit')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      const text = activeBot ? `Agent: ${activeBot.name}` : (activeGroup?.title ? `Group: ${activeGroup.title}` : activeSession?.title || 'Chat');
                      void navigator.clipboard.writeText(text);
                      toast.success(t('bots.chat.shared'));
                      setIsBotMenuOpen(false);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconShare size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('bots.chat.share')}</span>
                  </button>
                  {onToggleSplit && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsBotMenuOpen(false);
                        onToggleSplit();
                      }}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      <IconLayoutColumns size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                      <span>{t('workspace.splitPane')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsBotMenuOpen(false);
                      void handleForkSession(rawMessages.length - 1);
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconGitBranch size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.action.branchTitle')}</span>
                  </button>
                  <div className="border-t border-zv-line my-0.5" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsBotMenuOpen(false);
                      handleExportMarkdown();
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconFileText size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.export.markdown')}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsBotMenuOpen(false);
                      handleExportJson();
                    }}
                    className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                  >
                    <IconCode size={13} stroke={1.4} className="text-zv-muted shrink-0" />
                    <span>{t('chat.export.json')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1 text-zv-muted shrink-0">
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                data-testid="chat-export-btn"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  isExportMenuOpen
                    ? 'bg-zv-raised text-zv-primary'
                    : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
                }`}
                title={t('chat.export.button')}
                aria-label={t('chat.export.button')}
              >
                <IconDots size={15} stroke={1.5} />
              </button>

              {isExportMenuOpen && (
                <div
                  data-testid="chat-export-menu"
                  className="absolute right-0 top-8 z-50 w-max min-w-[230px] whitespace-nowrap rounded-xl border border-zv-line bg-zv-overlay/95 backdrop-blur-md p-1.5 shadow-xl text-[12px] flex flex-col gap-0.5 animate-in fade-in zoom-in-95 duration-100"
                >
                  {onToggleRightTab && (
                    <>
                      {(
                        [
                          { id: 'session' as RightRailTab, testId: 'rail-btn-session', label: t('workspace.sessionDetails'), Icon: IconLayoutSidebar },
                          { id: 'terminal' as RightRailTab, testId: 'rail-btn-terminal', label: t('common.terminal'), Icon: IconTerminal },
                          { id: 'changes' as RightRailTab, testId: 'rail-btn-changes', label: t('commandPalette.action.openChanges'), Icon: IconGitBranch },
                          { id: 'browser' as RightRailTab, testId: 'rail-btn-browser', label: t('commandPalette.action.openBrowser'), Icon: IconWorld },
                          { id: 'files' as RightRailTab, testId: 'rail-btn-files', label: t('common.files'), Icon: IconFolder },
                        ] as const
                      ).map(({ id, testId, label, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          data-testid={testId}
                          onClick={() => {
                            setIsExportMenuOpen(false);
                            onToggleRightTab(id);
                          }}
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                        >
                          <Icon size={14} stroke={1.4} className="text-zv-muted shrink-0" />
                          <span>{label}</span>
                        </button>
                      ))}
                      <div className="border-t border-zv-line/80 my-1" />
                    </>
                  )}
                  {rawMessages.length > 0 && (
                    <>
                      <button
                        type="button"
                        data-testid="chat-branch-session"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          void branchSession(activeSession?.id);
                        }}
                        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <IconGitFork size={14} stroke={1.4} className="text-zv-secondary shrink-0" />
                        <span>{t('composer.branchConversation')}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-open-popout"
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          const sessionId = activeSession?.id ?? '';
                          if (!desktopBridge.isElectron) {
                            if (typeof window !== 'undefined') {
                              const params = new URLSearchParams();
                              params.set('popout', '1');
                              if (sessionId) params.set('session', sessionId);
                              const targetUrl = `${window.location.origin}${window.location.pathname}?${params.toString()}`;
                              window.open(
                                targetUrl,
                                `zavorth-popout-${sessionId || 'chat'}`,
                                'width=540,height=780,noopener',
                              );
                            }
                            return;
                          }
                          void desktopBridge
                            .sendIpc<ChatPopoutOpenResult, ChatPopoutOpenPayload>(
                              IPC_CHANNELS.SESSION_OPEN_POPOUT,
                              { sessionId },
                            )
                            .then((result) => {
                              if (!result?.ok) toast.error(t('common.error'));
                            })
                            .catch(() => toast.error(t('common.error')));
                        }}
                        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <IconExternalLink size={14} stroke={1.4} className="text-zv-secondary shrink-0" />
                        <span>{t('chat.context.openPopout')}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-export-md"
                        onClick={handleExportMarkdown}
                        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <IconFileText size={14} stroke={1.4} className="text-zv-secondary shrink-0" />
                        <span>{t('chat.export.markdown')}</span>
                        <span className="ml-auto pl-3 text-[10px] font-mono text-zv-muted/70">.md</span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-export-json"
                        onClick={handleExportJson}
                        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <IconCode size={14} stroke={1.4} className="text-zv-secondary shrink-0" />
                        <span>{t('chat.export.json')}</span>
                        <span className="ml-auto pl-3 text-[10px] font-mono text-zv-muted/70">.json</span>
                      </button>
                      <button
                        type="button"
                        data-testid="chat-export-copy"
                        onClick={handleCopyMarkdown}
                        className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      >
                        <IconCopy size={14} stroke={1.4} className="text-zv-secondary shrink-0" />
                        <span>{t('chat.export.copyMarkdown')}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {!isOpenRoom && !isLegacyGroup && (
              <>
                <button
                  type="button"
                  data-testid="chat-search-btn"
                  onClick={() => {
                    setIsTranscriptSearchOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        requestAnimationFrame(() => transcriptSearchInputRef.current?.focus());
                      }
                      return next;
                    });
                  }}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    isTranscriptSearchOpen
                      ? 'text-zv-accent bg-zv-accent-soft'
                      : 'hover:text-zv-primary hover:bg-zv-hover'
                  }`}
                  title={t('chat.search.open')}
                  aria-label={t('chat.search.open')}
                >
                  <IconSearch size={15} stroke={1.5} />
                </button>
                {hasSessionTables && (
                  <button
                    type="button"
                    data-testid="chat-tables-btn"
                    onClick={() => setIsTablesModalOpen(true)}
                    className="p-1.5 rounded-md hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                    title={t('workspace.tables.title')}
                    aria-label={t('workspace.tables.title')}
                  >
                    <IconTable size={15} stroke={1.5} />
                  </button>
                )}
              </>
            )}

            {isSplitPane ? (
              <button
                type="button"
                onClick={onCloseSplit}
                className="p-1.5 rounded-md text-zv-danger hover:bg-zv-danger-solid/15 transition-colors cursor-pointer"
                title={t('workspace.closeSplitPane')}
                aria-label={t('workspace.closeSplitPane')}
              >
                <IconX size={15} stroke={1.5} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onToggleSplit}
                className="p-1.5 rounded-md hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('workspace.splitEditorHint')}
                aria-label={t('workspace.splitEditorHint')}
              >
                <IconLayoutColumns size={15} stroke={1.5} />
              </button>
            )}
          </div>
        )}
      </header>
      )}

      {/* Message stream canvas + ConversationTimelineRail */}
      <div
        className="relative flex-1 min-h-0 flex flex-col"
        onDragOver={(event) => {
          if (event.dataTransfer?.types?.includes('Files')) {
            event.preventDefault();
            if (!isChatDragOver) setIsChatDragOver(true);
          }
        }}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) {
            setIsChatDragOver(false);
          }
        }}
        onDrop={(event) => {
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (files.length === 0) return;
          event.preventDefault();
          setIsChatDragOver(false);
          for (const file of files) {
            const reader = new FileReader();
            const isImage = file.type.startsWith('image/');
            reader.onload = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              injectComposerAttachment({
                attachment: {
                  id: `drop-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  name: file.name,
                  kind: isImage ? 'image' : 'file',
                  mimeType: file.type || 'application/octet-stream',
                  sizeBytes: file.size,
                  dataUrl: isImage ? result : undefined,
                  previewText: !isImage ? result.slice(0, 240) : undefined,
                },
                rawText: isImage ? '' : result,
                lineCount: isImage ? 1 : Math.max(1, result.split('\n').length),
              });
            };
            if (isImage) {
              reader.readAsDataURL(file);
            } else {
              reader.readAsText(file);
            }
          }
        }}
      >
      {isChatDragOver && (
        <div
          data-testid="chat-stream-drop-overlay"
          className="pointer-events-none absolute inset-3 z-40 rounded-2xl border-2 border-dashed border-zv-accent/70 bg-zv-surface/85 backdrop-blur-sm flex items-center justify-center"
        >
          <div className="flex items-center gap-2 rounded-full border border-zv-line bg-zv-raised px-4 py-2 text-[12.5px] font-medium text-zv-primary shadow-zv-md">
            <IconUpload size={15} className="text-zv-accent" />
            <span>{t('composer.attachHint')}</span>
          </div>
        </div>
      )}
      {isTranscriptSearchOpen && (
        <div
          data-testid="chat-transcript-search-bar"
          className="mx-5 mt-2 mb-1 px-3 py-1.5 rounded-xl border border-zv-line bg-zv-surface/95 backdrop-blur-md shadow-zv-sm flex items-center gap-2 text-xs z-20"
        >
          <IconSearch size={14} className="text-zv-muted shrink-0" />
          <input
            ref={transcriptSearchInputRef}
            type="text"
            data-testid="chat-transcript-search-input"
            value={transcriptQuery}
            onChange={(e) => setTranscriptQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                stepSearchMatch(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                setIsTranscriptSearchOpen(false);
                setTranscriptQuery('');
                setTranscriptFilter('all');
              }
            }}
            placeholder={t('chat.search.placeholder')}
            className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12px] text-zv-primary placeholder:text-zv-muted"
          />
          <div className="hidden sm:flex items-center gap-0.5 shrink-0" data-testid="chat-transcript-search-filters">
            {(
              [
                { id: 'all', label: t('common.all') },
                { id: 'code', label: t('chat.embed.code') },
                { id: 'widgets', label: t('chat.embed.preview') },
                { id: 'sources', label: t('chat.sources.label') },
              ] as const
            ).map((option) => {
              const isActive = transcriptFilter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  data-testid={`chat-transcript-filter-${option.id}`}
                  onClick={() => setTranscriptFilter(option.id)}
                  className={`rounded-full px-2 py-0.5 text-[10.5px] transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-zv-accent-soft text-zv-accent font-medium'
                      : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] font-mono text-zv-muted tabular-nums shrink-0" data-testid="chat-transcript-search-count">
            {transcriptQuery.trim() || transcriptFilter !== 'all'
              ? matchingTurnIds.length > 0
                ? t('chat.search.counter', {
                    current: Math.min(activeSearchMatchIdx, matchingTurnIds.length - 1) + 1,
                    total: matchingTurnIds.length,
                  })
                : t('chat.search.empty')
              : ''}
          </span>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => stepSearchMatch(-1)}
              disabled={matchingTurnIds.length === 0}
              className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary disabled:opacity-40 cursor-pointer"
              title={t('chat.search.prev')}
              aria-label={t('chat.search.prev')}
            >
              <IconChevronUp size={13} />
            </button>
            <button
              type="button"
              onClick={() => stepSearchMatch(1)}
              disabled={matchingTurnIds.length === 0}
              className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary disabled:opacity-40 cursor-pointer"
              title={t('chat.search.next')}
              aria-label={t('chat.search.next')}
            >
              <IconChevronDown size={13} />
            </button>
            <button
              type="button"
              data-testid="chat-transcript-search-close"
              onClick={() => {
                setIsTranscriptSearchOpen(false);
                setTranscriptQuery('');
                setTranscriptFilter('all');
              }}
              className="p-1 rounded hover:bg-zv-hover text-zv-muted hover:text-zv-primary cursor-pointer"
              title={t('chat.search.close')}
              aria-label={t('chat.search.close')}
            >
              <IconX size={13} />
            </button>
          </div>
        </div>
      )}
      {!compactSidebar && visibleMessages.length >= 2 && (
        <ConversationTimelineRail
          sessionTitle={activeSession?.title || t('chat.thread.fallbackTitle')}
          messages={visibleMessages}
          activeMessageId={activeTimelineTurnId}
          onJumpToMessage={(messageId) => {
            setActiveTimelineTurnId(messageId);
            handleJumpToTurn(messageId);
          }}
        />
      )}
      <div
        id="chat-messages-container"
        ref={containerRef}
        data-find-scope="chat"
        onScroll={handleScroll}
        onWheel={handleContainerWheel}
        onTouchStart={handleContainerTouchStart}
        onKeyDown={handleContainerKeyDown}
        style={
          rawMessages.length > 0
            ? {
                maskImage: 'linear-gradient(to bottom, transparent 0, #000 6px)',
                WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 6px)',
              }
            : undefined
        }
        className={
          compactSidebar
            ? 'flex-1 flex flex-col overflow-y-auto px-2 pt-3 pb-6 scrollbar-none relative zv-scroll-fade-y'
            : 'flex-1 overflow-y-auto px-5 pt-6 pb-8 scrollbar-none relative zv-scroll-fade-y'
        }
      >
        <div
          aria-live="polite"
          aria-atomic="true"
          role="status"
          data-testid="chat-live-announcer"
          className="sr-only"
        >
          {liveAnnouncement}
        </div>
        <SideQueryCard />
        {/* Floating Contextual Selection Toolbar */}
        <SelectionToolbar
          onReply={onReplyText}
          sourceSessionTitle={activeSession?.title}
          onStartSideChat={(text) => {
            const snippet = text.trim();
            const sourceTitle = activeSession?.title || t('chat.thread.fallbackTitle');
            const title = `Side chat: ${snippet.slice(0, 24)}${snippet.length > 24 ? '…' : ''}`;
            const now = Date.now();
            const sideContext = {
              sourceSessionTitle: sourceTitle,
              selectedText: snippet,
            };
            const openLocalSideSession = () => {
              const localId = `side-${now}`;
              const current = sessionsStore.get();
              sessionsStore.set([
                ...current,
                {
                  id: localId,
                  title,
                  isPinned: false,
                  parentSessionId: targetSessionId,
                  branchKind: 'side',
                  sideContext,
                  messages: [],
                  subagents: [],
                  activeTasks: [],
                  createdAt: now,
                  updatedAt: now,
                } as WorkspaceSession,
              ]);
              setSplitSession(localId);
              setComposerQuote({ text: snippet, sourceTitle });
            };

            void createNewSession(title)
              .then((newId) => {
                const updated = sessionsStore.get().map((s) =>
                  s.id === newId
                    ? {
                        ...s,
                        parentSessionId: targetSessionId,
                        branchKind: 'side' as const,
                        sideContext,
                      }
                    : s,
                );
                sessionsStore.set(updated);
                setSplitSession(newId);
                setComposerQuote({ text: snippet, sourceTitle });
              })
              .catch(() => {
                openLocalSideSession();
              });
          }}
          onBranchSelection={(text) => {
            const snippet = text.trim();
            const sourceTitle = activeSession?.title || t('chat.thread.fallbackTitle');
            const title = `${t('chat.selection.branch')}: ${snippet.slice(0, 28)}${snippet.length > 28 ? '…' : ''}`;
            const now = Date.now();
            void createNewSession(title)
              .then((newId) => {
                const updated = sessionsStore.get().map((s) =>
                  s.id === newId
                    ? {
                        ...s,
                        parentSessionId: targetSessionId,
                        branchKind: 'fork' as const,
                      }
                    : s,
                );
                sessionsStore.set(updated);
                setComposerQuote({ text: snippet, sourceTitle });
              })
              .catch(() => {
                const localId = `branch-${now}`;
                sessionsStore.set([
                  ...sessionsStore.get(),
                  {
                    id: localId,
                    title,
                    isPinned: false,
                    parentSessionId: targetSessionId,
                    branchKind: 'fork',
                    messages: [],
                    subagents: [],
                    activeTasks: [],
                    createdAt: now,
                    updatedAt: now,
                  } as WorkspaceSession,
                ]);
                setSplitSession(localId);
                setComposerQuote({ text: snippet, sourceTitle });
              });
          }}
        />

        {isOpenRoom && openRoomId ? (
          <RoomTranscriptView roomId={openRoomId} />
        ) : isLegacyGroup ? (
          <div
            className="flex-1 flex items-center justify-center px-6 py-12"
            data-testid="room-not-routed"
          >
            <p className="max-w-[480px] text-center text-[12.5px] leading-relaxed text-zv-warning">
              {t('room.legacy.notRouted')}
            </p>
          </div>
        ) : rawMessages.length === 0 ? (
          isBotSession && activeBot ? (
            <div
              className="h-full flex flex-col items-center justify-center text-center max-w-[480px] mx-auto py-12 select-none"
              data-testid="bot-persona-hero"
            >
              <div className="relative mb-3">
                <ProceduralAvatar
                  size={68}
                  name={activeBot.name}
                  shape={activeBot.shape}
                  color={activeBot.color}
                  motion="stage"
                />
              </div>
              <h3 className="text-[17px] font-semibold text-zv-primary tracking-tight mb-1">
                {activeBot.name}
              </h3>
              <p className="text-[12.5px] text-zv-muted leading-relaxed mb-6 max-w-[380px]">
                {activeBot.role ?? t('bots.chat.howCanIHelp')}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 max-w-[440px]">
                {[
                  t('bots.chat.suggestion.summary', { name: activeBot.name }),
                  t('bots.chat.suggestion.breakdown'),
                  t('bots.chat.suggestion.dependencies'),
                ].map((hint, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onReplyText?.(hint)}
                    className="px-3 py-1.5 rounded-full bg-zv-raised/70 hover:bg-zv-hover border border-zv-line text-[11.5px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer shadow-zv-sm"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            </div>
          ) : activeSession?.sideContext ? (
            <div
              data-testid="side-chat-context-empty-state"
              className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center select-none"
            >
              <p className="text-[12.5px] text-zv-muted/80 max-w-[320px] leading-relaxed">
                {t('workspace.sideChat.hint')}
              </p>
            </div>
          ) : compactSidebar ? (
            <div
              data-testid="ide-unified-chat-empty-state"
              className="flex min-h-full flex-1 flex-col justify-between px-3.5 py-5 select-none"
            >
              <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center px-2">
                <div className="flex size-8 items-center justify-center rounded-lg bg-white/[0.04] text-[#9E9EA6] mb-1">
                  <IconSparkles size={15} stroke={1.5} />
                </div>
                <p className="text-[12.5px] font-medium text-[#E4E4E7]">
                  Zavorth Agent
                </p>
                <p className="text-[11px] leading-relaxed text-[#6E6E77] max-w-[240px]">
                  Use @ for file context or Ctrl+K inline in the editor.
                </p>
              </div>
              <div className="flex flex-col gap-0.5 pt-2">
                {[
                  'Explain the active file and its architecture',
                  'Find potential bugs or edge cases',
                  'Refactor for cleaner types and readability',
                ].map((promptText) => (
                  <button
                    key={promptText}
                    type="button"
                    onClick={() => onReplyText?.(promptText)}
                    className="group flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[11.5px] text-[#8E8E96] transition-colors hover:bg-white/[0.04] hover:text-[#E4E4E7] cursor-pointer"
                  >
                    <span className="truncate">{promptText}</span>
                    <IconChevronRight size={12} className="shrink-0 opacity-0 transition-opacity group-hover:opacity-70" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <EmptySessionView onSelectSuggestion={onReplyText} />
          )
        ) : (
          /* Centered chat prose column matching unified composer width */
          <div className={`mx-auto w-full flex flex-col chat-thread-enter ${densityContainerClass}`}>
            {/* Backward load button when hidden messages exist in huge transcripts */}
            {hiddenCount > 0 && (
              <div className="flex justify-center py-2 shrink-0">
                <button
                  type="button"
                  onClick={handleLoadOlder}
                  className="px-3 py-1.5 rounded-full bg-zv-raised hover:bg-zv-hover border border-zv-line text-[11.5px] text-zv-secondary hover:text-zv-primary transition-all cursor-pointer shadow-zv-sm flex items-center gap-1.5"
                  data-testid="load-older-messages"
                >
                  <span>
                    {t('chat.streaming.loadOlder', {
                      count: Math.min(WINDOW_INCREMENT_PAGE, hiddenCount),
                    })}
                  </span>
                </button>
              </div>
            )}

            {virtualWindow.topSpacerPx > 0 && (
              <div aria-hidden="true" style={{ height: `${virtualWindow.topSpacerPx}px` }} />
            )}
            {renderedMessages.map((msg, sliceIdx) => {
              const idx = virtualWindow.startIndex + sliceIdx;
              const isLastAssistantMsg =
                msg.role === 'assistant' && idx === visibleMessages.length - 1;
              const isActivelyStreaming = isStreaming && isLastAssistantMsg;
              const msgLiveSteps =
                (msg as WorkspaceMessage).liveSteps ??
                (isLastAssistantMsg ? (currentSlice?.liveSteps ?? null) : null);
              const msgToolCalls = (msg as WorkspaceMessage).toolCalls ?? msg.toolCalls;
              const msgThoughts = showReasoning
                ? ((msg as WorkspaceMessage).thoughts ??
                  msg.thoughts ??
                  (isActivelyStreaming ? currentSlice?.thinking || activeTelemetry?.thinkingContent : undefined))
                : undefined;
              const thinkingDuration =
                (msg as WorkspaceMessage).thinkingDurationMs !== undefined
                  ? (msg as WorkspaceMessage).thinkingDurationMs! / 1000
                  : isActivelyStreaming && activeTelemetry
                  ? activeTelemetry.elapsedMs / 1000
                  : undefined;
              const msgAttachments = (msg as WorkspaceMessage).attachments;
              const msgWidgetIds = (msg as WorkspaceMessage).widgetIds;
              const hasAssistantBody = Boolean(
                msg.content ||
                  (msgAttachments && msgAttachments.length > 0) ||
                  (msgWidgetIds && msgWidgetIds.length > 0),
              );

              const precedingUserMsg = (() => {
                for (let j = idx - 1; j >= 0; j -= 1) {
                  const candidate = visibleMessages[j];
                  if (candidate?.role === 'user') return candidate;
                }
                return undefined;
              })();
              const isAssistantTurnFailed =
                msg.role === 'assistant' &&
                !isActivelyStreaming &&
                Boolean(
                  (msg as WorkspaceMessage & { error?: string }).error ||
                    (msg as WorkspaceMessage).deliveryStatus === 'failed' ||
                    (precedingUserMsg as WorkspaceMessage | undefined)?.deliveryStatus === 'failed',
                );
              const retryTargetId =
                (msg as WorkspaceMessage).deliveryStatus === 'failed'
                  ? msg.id
                  : precedingUserMsg?.id;
              const rawMsgError = (msg as WorkspaceMessage & { error?: string }).error;
              const inferredRawSurface =
                isAssistantTurnFailed && msg.content && msg.content.trim().length < 400
                  ? inferErrorSurface({ errorText: msg.content })
                  : undefined;
              const suppressRedundantRawErrorBody =
                isAssistantTurnFailed &&
                !(msgAttachments && msgAttachments.length > 0) &&
                !(msgWidgetIds && msgWidgetIds.length > 0);

              const isActiveSearchMatch = activeMatchTurnId === msg.id;
              return (
                <div
                  key={msg.id}
                  ref={measureTurnNode(msg.id)}
                  data-turn-id={msg.id}
                  className={`flex flex-col gap-2 transition-colors ${
                    isActiveSearchMatch
                      ? 'rounded-2xl bg-zv-accent-soft/20 ring-1 ring-zv-accent-solid/40 p-2 -mx-2'
                      : ''
                  }`}
                >
                  {msg.role === 'user' ? (
                    <UserMessageBubble
                      message={msg}
                      messageIndex={idx}
                      isBotSession={isBotSession}
                      formatTime={formatTime}
                      onCopy={handleCopy}
                      onRewind={(i) => setRewindTarget({ isOpen: true, messageIndex: i })}
                      onFork={(i) => void handleForkSession(i)}
                      onOpenLightbox={setLightboxItem}
                      onOpenInFiles={handleOpenInFiles}
                      onOpenFileExternal={handleOpenFileExternal}
                      onOpenUrl={handleOpenUrlInApp}
                      onOpenExternalUrl={handleOpenUrlExternal}
                      resolveFaviconUrl={resolveFaviconDataUrl}
                      onWidgetIntent={onReplyText}
                      onRetry={handleRetryTurn}
                      onEditPrefill={handlePrefillComposer}
                      isCopied={copiedId === msg.id}
                      copyLabel={t('action.copy')}
                      hideWaiting={isStreaming}
                    />
                  ) : (
                    <div
                      className={`group flex items-start gap-3 mr-auto w-full select-text ${
                        isBotSession ? 'max-w-[88%]' : ''
                      }`}
                    >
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
                      {!isBotSession && (
                        <div className="shrink-0 mt-0.5" data-testid="assistant-message-avatar">
                          <AegisMonochromeAvatar
                            size={26}
                            active={isActivelyStreaming}
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-2 flex-1 min-w-0">
                        {/* Thinking Process Timeline */}
                        {(msgThoughts || (msgToolCalls && msgToolCalls.length > 0) || Boolean(msgLiveSteps)) && (
                          <ThinkingTimeline
                            elapsedSeconds={thinkingDuration}
                            isCompleted={!isActivelyStreaming}
                            activeStatusText={t('chat.thinking.active')}
                            thinkingText={msgThoughts}
                            steps={mapToolCallsToSteps(msgToolCalls, targetSessionId || 'session-default')}
                            liveSteps={msgLiveSteps}
                            onInspectToolCall={onInspectToolCall}
                          />
                        )}

                        {/* Structured Markdown + Rich Media + Inline PrismUI Body */}
                        {hasAssistantBody && !suppressRedundantRawErrorBody ? (
                          rawViewMessageIds.has(msg.id) ? (
                            <pre
                              data-testid="chat-msg-raw"
                              className="max-h-[480px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-zv-line-subtle bg-zv-code px-3 py-2 font-mono text-[11.5px] leading-[18px] text-zv-code-plain select-text"
                            >
                              {msg.content}
                            </pre>
                          ) : (
                          <div
                            className={`text-[13px] leading-[22px] text-zv-primary flex flex-col gap-2 font-normal ${
                              isBotSession
                                ? 'rounded-2xl rounded-tl-sm bg-zv-raised/70 border border-zv-line px-4 py-3 shadow-zv-sm'
                                : ''
                            }`}
                          >
                            <MarkdownRenderer
                              content={msg.content}
                              attachments={msgAttachments}
                              widgetIds={msgWidgetIds}
                              isStreaming={isActivelyStreaming}
                              onOpenLightbox={setLightboxItem}
                              onOpenInFiles={handleOpenInFiles}
                              onOpenFileExternal={handleOpenFileExternal}
                              onOpenUrl={handleOpenUrlInApp}
                              onOpenSources={openSourcesInRightRail}
                              onOpenExternalUrl={handleOpenUrlExternal}
                              resolveFaviconUrl={resolveFaviconDataUrl}
                              onWidgetIntent={onReplyText}
                            />
                          </div>
                          )
                        ) : null}

                        {/* Action Approval Card */}
                        {(msg as WorkspaceMessage).approvalRequest && targetSessionId && (
                          <ActionApprovalCard
                            request={(msg as WorkspaceMessage).approvalRequest!}
                            onApprove={(id) => handleApproval(id, 'approve')}
                            onReject={(id, reason) => handleApproval(id, 'reject', reason)}
                            onDefer={(id) => deferPendingRequest(targetSessionId, id)}
                            onAnswer={(id, answers) => {
                              void resolveGatewayApproval(id, 'approve', targetSessionId, { answers }).catch(
                                (err: unknown) => {
                                  rendererLogger.error('[ChatStreamView] Failed to submit approval answers:', err);
                                },
                              );
                            }}
                            onFeedback={(id, fb) => {
                              rejectPendingRequest(targetSessionId, id, fb);
                              void sendConversationMessage({
                                message: fb,
                                target: createDirectConversationTarget({
                                  id: targetSessionId,
                                  backend: unifiedChat.isUsingGateway ? 'gateway' : 'local',
                                }),
                              }).catch((err: unknown) => {
                                rendererLogger.error('[ChatStreamView] Failed to send approval feedback:', err);
                              });
                            }}
                          />
                        )}

                        {/* Turn Tokenomics & Telemetry Pill: STRICTLY REAL METRICS ONLY */}
                        {(msg as WorkspaceMessage).tokenomics && (
                          <div className="mt-0.5 flex items-center">
                            <TurnTokenomicsBadge
                              tokenomics={(msg as WorkspaceMessage).tokenomics!}
                            />
                          </div>
                        )}

                        {/* Structured recovery card on failed assistant/error turns */}
                        {isAssistantTurnFailed ? (
                          <TurnFailureCard
                            errorText={
                              (msg as WorkspaceMessage & { error?: string }).error ||
                              msg.content ||
                              undefined
                            }
                            rawSurface={(msg as unknown as { errorSurface?: unknown }).errorSurface}
                            provider={selectedModelStore.get()?.provider}
                            model={selectedModelStore.get()?.id}
                            onRetry={retryTargetId ? () => handleRetryTurn(retryTargetId) : undefined}
                            onCompress={() => onReplyText?.('/compact')}
                            onEditLastPrompt={
                              precedingUserMsg?.content
                                ? () => handlePrefillComposer(precedingUserMsg.content)
                                : undefined
                            }
                          />
                        ) : null}

                        {/* Visible memory usage indicator (when memories informed this turn) */}
                        {!isActivelyStreaming && (() => {
                          const turnMemories = extractTurnMemories(msg as WorkspaceMessage);
                          if (turnMemories.length === 0) return null;
                          return (
                            <div className="pt-1 flex items-center gap-2">
                              <MemoryUsagePill
                                memories={turnMemories}
                                onForgetMemory={(memory) => {
                                  if (targetSessionId) {
                                    sessionsStore.set(
                                      sessionsStore.get().map((s) =>
                                        s.id !== targetSessionId
                                          ? s
                                          : {
                                              ...s,
                                              messages: s.messages.map((m) =>
                                                m.id !== msg.id || !m.recalledMemories
                                                  ? m
                                                  : {
                                                      ...m,
                                                      recalledMemories: m.recalledMemories.filter(
                                                        (ref) => ref.id !== memory.id,
                                                      ),
                                                    },
                                              ),
                                            },
                                      ),
                                    );
                                  }
                                  void fetch(`/api/web/memory/${encodeURIComponent(memory.id)}`, {
                                    method: 'DELETE',
                                  }).catch((err: unknown) => {
                                    rendererLogger.debug(
                                      '[ChatStreamView] Background memory forget request skipped',
                                      err,
                                    );
                                  });
                                }}
                              />
                            </div>
                          );
                        })()}

                        {/* Clean 20px hover-reveal action row */}
                        {!isActivelyStreaming && msg.content && !suppressRedundantRawErrorBody ? (
                          <div className="h-5 flex items-center gap-2 text-[10.5px] text-zv-muted pt-1 select-none font-mono opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <span>{formatTime(msg.timestamp)}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
                              title={t('chat.bubble.copyResponse')}
                              aria-label={t('chat.bubble.copyResponse')}
                            >
                              {copiedId === msg.id ? (
                                <IconCheck size={11} className="text-zv-success" />
                              ) : (
                                <IconCopy size={11} />
                              )}
                            </button>
                            <button
                              type="button"
                              data-testid="chat-msg-speak"
                              onClick={() => handleToggleMessageSpeak(msg.id, msg.content)}
                              className={`p-0.5 transition-colors cursor-pointer ${
                                speakingMessageId === msg.id
                                  ? 'text-zv-accent'
                                  : 'hover:text-zv-primary'
                              }`}
                              title={
                                speakingMessageId === msg.id
                                  ? t('chat.action.stopSpeaking')
                                  : t('chat.action.speak')
                              }
                              aria-label={
                                speakingMessageId === msg.id
                                  ? t('chat.action.stopSpeaking')
                                  : t('chat.action.speak')
                              }
                            >
                              {speakingMessageId === msg.id ? (
                                <IconPlayerStop size={11} />
                              ) : (
                                <IconVolume size={11} />
                              )}
                            </button>
                            {precedingUserMsg?.content && (
                              <button
                                type="button"
                                data-testid="chat-msg-regenerate"
                                onClick={() => {
                                  if (retryTargetId && precedingUserMsg.deliveryStatus === 'failed') {
                                    handleRetryTurn(retryTargetId);
                                  } else {
                                    onReplyText?.(precedingUserMsg.content);
                                  }
                                }}
                                className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
                                title={t('chat.action.regenerate')}
                                aria-label={t('chat.action.regenerate')}
                              >
                                <IconRefresh size={11} />
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid="chat-msg-branch"
                              onClick={() => void handleForkSession(idx)}
                              className="p-0.5 hover:text-zv-primary transition-colors cursor-pointer"
                              title={t('chat.action.branchTitle')}
                              aria-label={t('chat.action.branchTitle')}
                            >
                              <IconGitBranch size={11} />
                            </button>
                            <MessageMoreMenu
                              content={msg.content}
                              sessionTitle={activeSession?.title}
                              onRewind={() => setRewindTarget({ isOpen: true, messageIndex: idx })}
                              isRawView={rawViewMessageIds.has(msg.id)}
                              onToggleRawView={() => toggleRawView(msg.id)}
                            />
                            <span className="w-px h-3 bg-zv-line mx-0.5" aria-hidden="true" />
                            {reactionsEnabled &&
                              TAPBACK_REACTIONS.map((reaction, reactionIndex) => {
                                const isActive = reactionsByMessageId[msg.id] === reaction;
                                const labelKey = tapbackLabelKey(reaction);
                                const label = labelKey ? t(labelKey) : reaction;
                                return (
                                  <button
                                    key={reaction}
                                    type="button"
                                    data-testid={
                                      reaction === TAPBACK_UP
                                        ? 'chat-msg-reaction-up'
                                        : reaction === TAPBACK_DOWN
                                          ? 'chat-msg-reaction-down'
                                          : `chat-msg-reaction-${reactionIndex}`
                                    }
                                    onClick={() => toggleMessageReaction(msg.id, reaction, msg.role)}
                                    className={`p-0.5 transition-colors cursor-pointer text-[11px] leading-none ${
                                      isActive ? 'text-zv-accent' : 'hover:text-zv-primary'
                                    }`}
                                    title={label}
                                    aria-label={label}
                                    aria-pressed={isActive}
                                  >
                                    {reaction === TAPBACK_UP ? (
                                      <IconThumbUp size={11} />
                                    ) : reaction === TAPBACK_DOWN ? (
                                      <IconThumbDown size={11} />
                                    ) : (
                                      reaction
                                    )}
                                  </button>
                                );
                              })}
                            {agentReactionsForMessage(msg.id).map((entry) => (
                              <span
                                key={`agent-reaction-${entry.emoji}`}
                                data-testid="chat-msg-agent-reaction"
                                title={entry.emoji}
                                className="px-1 text-[11px] leading-none text-zv-accent"
                              >
                                {entry.emoji}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {virtualWindow.bottomSpacerPx > 0 && (
              <div aria-hidden="true" style={{ height: `${virtualWindow.bottomSpacerPx}px` }} />
            )}

            {isStreaming && visibleMessages[visibleMessages.length - 1]?.role !== 'assistant' && (
              <div
                className="flex items-start gap-3 mr-auto w-full"
                data-testid="assistant-streaming-mascot"
              >
                <div className="shrink-0 mt-0.5">
                  <AegisMonochromeAvatar size={26} active={true} />
                </div>
                <div className="flex flex-col gap-2 flex-1 min-w-0">
                  <ThinkingTimeline
                    elapsedSeconds={activeTelemetry ? activeTelemetry.elapsedMs / 1000 : undefined}
                    isCompleted={false}
                    activeStatusText={t('chat.thinking.active')}
                    thinkingText={currentSlice?.thinking}
                    steps={mapToolCallsToSteps(currentSlice?.toolCalls, targetSessionId || 'session-default')}
                    liveSteps={currentSlice?.liveSteps ?? null}
                    onInspectToolCall={onInspectToolCall}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Floating Scroll to Bottom Button: pinned cleanly above composer */}
      </div>
      {showJumpToBottom && (
        <div className="pointer-events-none absolute bottom-2.5 inset-x-0 flex justify-center z-20">
          {isFollowPaused && isStreamingOrHolding ? (
            <button
              type="button"
              onClick={scrollToBottom}
              title={t('chat.streaming.scrollPaused')}
              aria-label={t('chat.streaming.scrollPaused')}
              className="pointer-events-auto h-7 px-3 rounded-full bg-zv-raised/95 backdrop-blur-md hover:bg-zv-hover border border-zv-line text-[11px] font-medium text-zv-secondary hover:text-zv-primary shadow-zv-md flex items-center gap-1.5 transition-all cursor-pointer"
              data-testid="jump-to-bottom"
            >
              <IconArrowDown size={13} stroke={1.8} />
              <span>{t('chat.streaming.scrollPaused')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={scrollToBottom}
              title={t('chat.streaming.jumpingToBottom')}
              aria-label={t('chat.streaming.jumpingToBottom')}
              className="pointer-events-auto size-8 rounded-full bg-zv-raised/95 backdrop-blur-md hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary shadow-zv-md flex items-center justify-center transition-all cursor-pointer"
              data-testid="jump-to-bottom"
            >
              <IconArrowDown size={14} stroke={1.8} />
            </button>
          )}
        </div>
      )}
      </div>

      {/* Rewind Picker Modal */}
      <RewindPickerModal
        sessionId={targetSessionId}
        isOpen={rewindTarget.isOpen}
        anchoredMessageIndex={rewindTarget.messageIndex}
        onClose={() => setRewindTarget({ isOpen: false, messageIndex: null })}
      />

      {/* Shared Tables Modal */}
      <SharedTablesModal
        isOpen={isTablesModalOpen}
        onClose={() => setIsTablesModalOpen(false)}
        messages={rawMessages.map((msg) => ({
          id: msg.id,
          content: msg.content,
        }))}
      />

      {/* Media Lightbox Overlay */}
      <MediaLightbox
        item={activeLightboxItem}
        onClose={() => {
          setLightboxItem(null);
          openMediaLightbox(null);
        }}
        onOpenUrl={handleOpenUrlInApp}
        onOpenExternalUrl={handleOpenUrlExternal}
      />
    </div>
  );
};
