import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconAlertCircle,
  IconCheck,
  IconChecks,
  IconChevronDown,
  IconCopy,
  IconCornerUpLeft,
  IconMessageCircle,
  IconPencil,
  IconPhoto,
  IconPlayerStop,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslator, type BotSummary } from '@zavorth/ui';
import type { ChatAttachment } from '@zavorth/ui/features/chat';
import type { SessionLiveSteps } from '@/core/session/sessionSliceStore';
import { ThinkingTimeline } from '../workspace/thinking/ThinkingTimeline';
import type { ThinkingStep } from '../workspace/thinking/ThinkingStepNode';
import type {
  Channel,
  ChannelViewMode,
  ConversationTarget,
  Message,
  MessageId,
} from '@zavorth/gateway-client-core';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import type { ConversationService, ConversationServiceSendResult } from '@/core/conversation/ConversationService';
import { botsStore } from '@/core/session/SessionBus';
import {
  openFileExternally,
  openFileInSidePanel,
  openMediaLightbox,
  openSourcesInRightRail,
  openUrlExternally,
  openUrlInEmbeddedBrowser,
  resolveFaviconDataUrl,
} from '@/core/workspace/surfaceNavigationStore';
import { UnifiedComposer, type QuotedComposerMessage } from '../composer/UnifiedComposer';
import { MarkdownRenderer } from '../workspace/MarkdownRenderer';
import { ApprovalCard } from './ApprovalCard';
import { AwaitingRepliesBar, type AwaitingReplyItem } from './AwaitingRepliesBar';
import { BotExchangeMarker, extractBotExchange } from './BotExchangeMarker';
import { ChatScrollRail, type ScrollRailTurn } from './ChatScrollRail';
import { ConversationAvatar, resolveAuthorPresentation } from './ConversationAvatar';
import {
  ConversationHeader,
  type ActiveRoomViewMode,
  type ChatLookMode,
  type MentionInboxItem,
} from './ConversationHeader';
import { RoomSharedTablesView } from './RoomSharedTablesView';
import { RoomFileLibraryView } from './RoomFileLibraryView';
import {
  ChannelWelcomeHero,
  DayDivider,
  formatDayKey,
  MessageThreadLine,
  ScrollToLatestButton,
} from './ConversationStreamParts';
import { useConversationText } from './conversationsI18n';
import type { MentionOption } from './MentionAutocomplete';
import { ReactionBar, ReactionPickerButton, type ReactionEntry } from './MessageReactions';
import { PinButton } from './PinButton';
import { SideQuestionPanel } from './SideQuestionPanel';
import { TypingIndicator } from './TypingIndicator';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export function extractMessageWidgets(metadata: Readonly<Record<string, unknown>> | undefined): readonly string[] | undefined {
  if (!metadata || !Array.isArray(metadata.widgetIds)) return undefined;
  const ids = metadata.widgetIds.filter((item): item is string => typeof item === 'string' && item.length > 0);
  return ids.length > 0 ? ids : undefined;
}

export function extractMessageAttachments(
  metadata: Readonly<Record<string, unknown>> | undefined,
): readonly ChatAttachment[] | undefined {
  if (!metadata || !Array.isArray(metadata.attachments)) return undefined;
  const items = metadata.attachments.filter(
    (item): item is ChatAttachment =>
      typeof item === 'object' && item !== null && 'name' in item && 'mimeType' in item,
  );
  return items.length > 0 ? items : undefined;
}

const GROUP_WINDOW_MS = 5 * 60 * 1000;

export interface LiveDelegatedAgentStatus {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly modelLabel?: string | null;
}

export interface LiveConversationAgentRun {
  readonly agentId: string;
  readonly agentName: string;
  readonly modelLabel?: string | null;
  readonly bot?: BotSummary;
  readonly thinkingText?: string;
  readonly activeStatusText?: string;
  readonly steps?: readonly ThinkingStep[];
  readonly liveSteps?: SessionLiveSteps | null;
  readonly delegatedTo?: readonly LiveDelegatedAgentStatus[];
}

export interface ActiveConversationProps {
  readonly channel: Channel | null;
  readonly target: ConversationTarget | null;
  readonly messages: readonly Message[];
  readonly pinnedMessageIds?: ReadonlySet<MessageId>;
  readonly followedThreadIds?: ReadonlySet<MessageId>;
  readonly threadReplyCounts?: ReadonlyMap<MessageId, number>;
  readonly activeThreadRootId?: MessageId | null;
  readonly reactionsByMessage?: Readonly<Record<string, readonly ReactionEntry[]>>;
  readonly onToggleReaction?: (messageId: MessageId, emoji: string) => void;
  readonly mentions?: readonly MentionInboxItem[];
  readonly onMarkMentionRead?: (notificationId: string) => void;
  readonly memberCount?: number;
  readonly showContextPanel?: boolean;
  readonly onToggleContextPanel?: () => void;
  readonly onOpenSettings?: () => void;
  readonly approvals?: readonly ConversationApprovalItem[];
  readonly busyApprovalIds?: ReadonlySet<string>;
  readonly typers?: readonly string[];
  readonly liveAgentRun?: LiveConversationAgentRun | null;
  readonly awaitingReplies?: readonly AwaitingReplyItem[];
  readonly mentionOptions?: readonly MentionOption[];
  readonly service: Pick<ConversationService, 'send'>;
  readonly loading?: boolean;
  readonly hasMore?: boolean;
  readonly reconnecting?: boolean;
  readonly error?: string | null;
  readonly onLoadOlder?: () => void;
  readonly onOpenThread?: (message: Message) => void;
  readonly onTogglePin?: (messageId: MessageId) => void;
  readonly onEditMessage?: (messageId: MessageId, body: string) => Promise<void> | void;
  readonly onDeleteMessage?: (messageId: MessageId) => Promise<void> | void;
  readonly onTypingChange?: (typing: boolean) => void;
  readonly onStopAgentRun?: (agentId?: string) => void;
  readonly onSelectBot?: (botId: string) => void;
  readonly onApprove?: (approvalId: string) => void;
  readonly onReject?: (approvalId: string) => void;
  readonly onAnswerDecision?: (
    decisionId: string,
    answers: readonly { readonly questionId: string; readonly selectedOptionIds: readonly string[]; readonly writeInText?: string }[],
    deny?: boolean,
  ) => void;
  readonly onReconcile?: (approvalId: string, outcome: 'succeeded' | 'failed') => void;
  readonly onSent?: (result: ConversationServiceSendResult) => void;
}

export const ActiveConversation: React.FC<ActiveConversationProps> = ({
  channel,
  target,
  messages,
  pinnedMessageIds = new Set(),
  followedThreadIds = new Set(),
  threadReplyCounts = new Map(),
  activeThreadRootId = null,
  reactionsByMessage: externalReactions,
  onToggleReaction,
  mentions = [],
  onMarkMentionRead,
  memberCount = 0,
  showContextPanel = true,
  onToggleContextPanel,
  onOpenSettings,
  approvals = [],
  busyApprovalIds = new Set(),
  typers = [],
  liveAgentRun = null,
  awaitingReplies = [],
  mentionOptions = [],
  service,
  loading = false,
  hasMore = false,
  reconnecting = false,
  error = null,
  onLoadOlder,
  onOpenThread,
  onTogglePin,
  onEditMessage,
  onDeleteMessage,
  onTypingChange,
  onStopAgentRun,
  onSelectBot,
  onApprove,
  onReject,
  onAnswerDecision,
  onReconcile,
  onSent,
}) => {
  const t = useConversationText();
  const translate = useTranslator();
  const bots = useStore(botsStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<MessageId | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [highlightedApprovalId, setHighlightedApprovalId] = useState<string | null>(null);
  const [flashedMessageId, setFlashedMessageId] = useState<MessageId | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    readonly x: number;
    readonly y: number;
    readonly msg: Message;
    readonly authorName: string;
    readonly isPinned: boolean;
  } | null>(null);
  const [showToLatest, setShowToLatest] = useState(false);
  const [thinkingStepsExpanded, setThinkingStepsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<ActiveRoomViewMode>(channel?.defaultView ?? 'stream');
  useEffect(() => {
    setViewMode(channel?.defaultView ?? 'stream');
  }, [channel?.id, channel?.defaultView]);
  const [lookMode, setLookMode] = useState<ChatLookMode>(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem('zavorth.conversations.look') : null;
      if (saved === 'compact' || saved === 'bubbles' || saved === 'comfortable') return saved;
    } catch (error) { rendererLogger.debug('Ignore storage read failure in restricted environments.', error); }
    return 'comfortable';
  });

  const handleChangeLookMode = (mode: ChatLookMode): void => {
    setLookMode(mode);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('zavorth.conversations.look', mode);
      }
    } catch (error) { rendererLogger.debug('Ignore storage write failure.', error); }
  };
  const [quotedMessage, setQuotedMessage] = useState<QuotedComposerMessage | null>(null);
  const [sideQuestionsOpen, setSideQuestionsOpen] = useState(false);
  const [localReactions, setLocalReactions] = useState<Record<string, readonly ReactionEntry[]>>({});
  const reactionsByMessage = externalReactions ?? localReactions;
  const scrollerRef = useRef<HTMLDivElement>(null);

  const toggleReaction = (messageId: MessageId, emoji: string): void => {
    if (onToggleReaction) {
      onToggleReaction(messageId, emoji);
      return;
    }
    setLocalReactions((prev) => {
      const current = prev[messageId] ?? [];
      const existing = current.find((entry) => entry.emoji === emoji);
      let next: ReactionEntry[];
      if (existing) {
        next = existing.reacted
          ? current
              .map((entry) =>
                entry.emoji === emoji ? { ...entry, count: entry.count - 1, reacted: false } : entry,
              )
              .filter((entry) => entry.count > 0)
          : current.map((entry) =>
              entry.emoji === emoji ? { ...entry, count: entry.count + 1, reacted: true } : entry,
            );
      } else {
        next = [...current, { emoji, count: 1, reacted: true }];
      }
      return { ...prev, [messageId]: next };
    });
  };

  const pendingApprovals = approvals.filter((a) => a.status === 'pending' && a.humanWaiting);

  const pinnedMessages = useMemo(
    () => messages.filter((msg) => pinnedMessageIds.has(msg.id)),
    [messages, pinnedMessageIds],
  );

  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter((msg) => msg.body.toLowerCase().includes(q));
  }, [messages, searchQuery]);

  const handleCopy = (msg: Message): void => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(msg.body);
    }
    setCopiedId(msg.id);
    window.setTimeout(() => {
      setCopiedId((current) => (current === msg.id ? null : current));
    }, 1400);
  };

  const handleStartEdit = (msg: Message): void => {
    setEditingMessageId(msg.id);
    setEditingDraft(msg.body);
  };

  const handleCancelEdit = (): void => {
    setEditingMessageId(null);
    setEditingDraft('');
  };

  const handleCommitEdit = async (messageId: MessageId): Promise<void> => {
    if (!onEditMessage || savingEdit) return;
    const clean = editingDraft.trim();
    if (!clean) return;
    setSavingEdit(true);
    try {
      await onEditMessage(messageId, clean);
      setEditingMessageId(null);
      setEditingDraft('');
    } finally {
      setSavingEdit(false);
    }
  };

  const renderMessageHoverActions = (
    msg: Message,
    authorName: string,
    isPinned: boolean,
  ): React.ReactNode => (
    <div
      className="pointer-events-none absolute -top-3 right-3 z-20 flex items-center gap-0.5 rounded-full border border-zv-line/90 bg-zv-canvas/95 px-1.5 py-0.5 opacity-0 shadow-[0_4px_14px_rgba(0,0,0,0.08)] backdrop-blur-md transition-all duration-150 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
    >
      <ReactionPickerButton onPick={(emoji) => toggleReaction(msg.id, emoji)} />
      <button
        type="button"
        onClick={() =>
          setQuotedMessage({
            authorName,
            excerpt: msg.body.slice(0, 140),
          })
        }
        aria-label="Reply with quote"
        title="Reply with quote"
        className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
      >
        <IconCornerUpLeft size={13.5} stroke={1.7} />
      </button>
      <button
        type="button"
        onClick={() => handleCopy(msg)}
        aria-label={translate('chat.bubble.copyMessage')}
        title={translate('chat.bubble.copyMessage')}
        className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
      >
        {copiedId === msg.id ? (
          <IconCheck size={13.5} stroke={2} className="text-zv-success" />
        ) : (
          <IconCopy size={13.5} stroke={1.7} />
        )}
      </button>
      {msg.author.type === 'person' && (onEditMessage || onDeleteMessage) ? (
        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-zv-line/80" />
      ) : null}
      {msg.author.type === 'person' && onEditMessage ? (
        <button
          type="button"
          onClick={() => handleStartEdit(msg)}
          aria-label={translate('bots.chat.edit')}
          title={translate('bots.chat.edit')}
          className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
        >
          <IconPencil size={13.5} stroke={1.7} />
        </button>
      ) : null}
      {msg.author.type === 'person' && onDeleteMessage ? (
        <button
          type="button"
          onClick={() => void onDeleteMessage(msg.id)}
          aria-label={translate('schedule.delete')}
          title={translate('schedule.delete')}
          className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-danger-soft hover:text-zv-danger"
        >
          <IconTrash size={13.5} stroke={1.7} />
        </button>
      ) : null}
      {(onTogglePin || onOpenThread) ? (
        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-zv-line/80" />
      ) : null}
      {onTogglePin ? (
        <PinButton pinned={isPinned} onToggle={() => onTogglePin(msg.id)} />
      ) : null}
      {onOpenThread ? (
        <button
          type="button"
          onClick={() => onOpenThread(msg)}
          aria-label={t('conversations.threadTitle')}
          title={t('conversations.threadTitle')}
          className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-full text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
        >
          <IconMessageCircle size={13.5} stroke={1.7} aria-hidden="true" />
          <span className="sr-only">{t('conversations.threadTitle')}</span>
        </button>
      ) : null}
    </div>
  );

  const handleJumpToMessage = (messageId: MessageId): void => {
    const node = scrollerRef.current?.querySelector(`[data-message-id="${messageId}"]`);
    if (node instanceof HTMLElement && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setFlashedMessageId(messageId);
    window.setTimeout(() => {
      setFlashedMessageId((curr) => (curr === messageId ? null : curr));
    }, 1450);
  };

  const scrollRailTurns = useMemo<readonly ScrollRailTurn[]>(
    () =>
      visibleMessages.map((msg) => {
        const author = resolveAuthorPresentation(msg, bots);
        return {
          id: msg.id,
          authorName: author.displayName,
          isAgent: author.isAgent,
          excerpt: msg.body.replace(/\s+/g, ' ').trim().slice(0, 80) || '…',
        };
      }),
    [visibleMessages, bots],
  );

  const effectiveAwaitingReplies = useMemo<readonly AwaitingReplyItem[]>(() => {
    if (awaitingReplies.length > 0) return awaitingReplies;
    if (!liveAgentRun?.delegatedTo || liveAgentRun.delegatedTo.length === 0) return [];
    return liveAgentRun.delegatedTo.map((sub) => ({
      id: sub.id,
      agentId: sub.id,
      agentName: sub.name,
      status:
        sub.status === 'running' || sub.status === 'in_progress'
          ? 'working'
          : sub.status === 'spawning' || sub.status === 'queued'
            ? 'queued'
            : sub.status === 'failed'
              ? 'failed'
              : 'replied',
      modelLabel: sub.modelLabel,
    }));
  }, [awaitingReplies, liveAgentRun]);

  const handleJumpToApproval = (): void => {
    const targetApproval = pendingApprovals[0] ?? approvals[0];
    if (!targetApproval) return;
    const node = scrollerRef.current?.querySelector(`[data-approval-id="${targetApproval.id}"]`);
    if (node instanceof HTMLElement && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setHighlightedApprovalId(targetApproval.id);
    window.setTimeout(() => {
      setHighlightedApprovalId((curr) => (curr === targetApproval.id ? null : curr));
    }, 1500);
  };

  const handleScroll = (): void => {
    const el = scrollerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowToLatest(distanceFromBottom > 220);
  };

  const scrollToLatest = (): void => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  if (!channel || !target) {
    return (
      <main
        data-testid="active-conversation"
        className="flex flex-1 items-center justify-center bg-zv-canvas p-6 text-sm text-zv-muted"
      >
        {t('conversations.selectPrompt')}
      </main>
    );
  }

  const dmBot =
    channel.kind === 'dm'
      ? bots.find(
          (b) =>
            (channel.sessionId && b.id === channel.sessionId) ||
            b.name.toLowerCase() === channel.name.toLowerCase(),
        )
      : undefined;

  return (
    <div className="flex min-w-0 flex-1 overflow-hidden">
    <main
      data-testid="active-conversation"
      className="flex min-w-0 flex-1 flex-col bg-zv-canvas text-zv-primary"
    >
      <ConversationHeader
        channel={channel}
        dmBot={dmBot}
        bots={bots}
        pendingApprovalCount={pendingApprovals.length}
        pinnedMessages={pinnedMessages}
        mentions={mentions}
        searchQuery={searchQuery}
        searchMatchCount={visibleMessages.length}
        memberCount={memberCount}
        showContextPanel={showContextPanel}
        sideQuestionsOpen={sideQuestionsOpen}
        onToggleSideQuestions={() => setSideQuestionsOpen((prev) => !prev)}
        viewMode={viewMode}
        onChangeViewMode={channel.kind === 'channel' ? setViewMode : undefined}
        lookMode={lookMode}
        onChangeLookMode={handleChangeLookMode}
        onSearchChange={setSearchQuery}
        onJumpToMessage={handleJumpToMessage}
        onJumpToApproval={pendingApprovals.length > 0 ? handleJumpToApproval : undefined}
        onMarkMentionRead={onMarkMentionRead}
        onToggleContextPanel={onToggleContextPanel}
        onOpenSettings={onOpenSettings}
      />

      {reconnecting ? (
        <div role="status" className="border-b border-zv-line bg-zv-sunken px-6 py-1.5 text-xs text-zv-secondary">
          {t('conversations.reconnecting')}
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="border-b border-zv-line-danger bg-zv-danger-soft px-6 py-1.5 text-xs text-zv-danger">
          {t('conversations.errorPrefix')} {error}
        </div>
      ) : null}

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-6 py-5"
        >
          <div
            key={channel.id}
            className="mx-auto flex w-full max-w-[780px] flex-col motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
          >
            {hasMore ? (
              <div className="flex justify-center pb-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={onLoadOlder}
                  className="rounded-full border border-zv-line px-3.5 py-1 text-xs font-medium text-zv-secondary transition-colors hover:bg-zv-hover disabled:opacity-50"
                >
                  {t('conversations.loadOlder')}
                </button>
              </div>
            ) : null}

            {loading && messages.length === 0 ? (
              <div className="px-2 py-6 text-xs text-zv-muted">{t('conversations.loading')}</div>
            ) : null}

            {!loading && visibleMessages.length === 0 && viewMode !== 'tables' && viewMode !== 'files' ? (
              <ChannelWelcomeHero
                channel={channel}
                dmBot={dmBot}
                onOpenSettings={onOpenSettings}
                onQuickPrompt={(text) => void service.send({ target, message: text })}
              />
            ) : null}

            {viewMode === 'tables' ? (
              <RoomSharedTablesView channelId={channel.id} channelName={channel.name} />
            ) : null}

            {viewMode === 'files' ? (
              <RoomFileLibraryView
                channelId={channel.id}
                channelName={channel.name}
                messages={visibleMessages}
              />
            ) : null}

            {viewMode === 'gallery' && visibleMessages.length > 0 ? (() => {
              const mediaItems: {
                readonly id: string;
                readonly kind: 'image' | 'video';
                readonly src: string;
                readonly title: string;
                readonly author: string;
                readonly messageId: MessageId;
              }[] = [];
              for (const msg of visibleMessages) {
                const author = resolveAuthorPresentation(msg, bots).displayName;
                const atts = extractMessageAttachments(msg.metadata) ?? [];
                for (const att of atts) {
                  const src = att.dataUrl ?? att.url ?? '';
                  if (!src) continue;
                  if (att.mimeType.startsWith('image/')) {
                    mediaItems.push({ id: `${msg.id}:${att.id}`, kind: 'image', src, title: att.name, author, messageId: msg.id });
                  } else if (att.mimeType.startsWith('video/')) {
                    mediaItems.push({ id: `${msg.id}:${att.id}`, kind: 'video', src, title: att.name, author, messageId: msg.id });
                  }
                }
                const videoMatches = msg.body.matchAll(/!\[([^\]]*)\]\(([^)]+\.(?:webm|mp4|mov))\)/gi);
                let idx = 0;
                for (const m of videoMatches) {
                  mediaItems.push({
                    id: `${msg.id}:vid:${idx++}`,
                    kind: 'video',
                    src: m[2],
                    title: m[1] || 'Video',
                    author,
                    messageId: msg.id,
                  });
                }
              }
              return (
                <div data-testid="channel-gallery-view" className="py-2">
                  {mediaItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-14 text-center text-zv-muted">
                      <IconPhoto size={28} stroke={1.4} className="mb-2 opacity-60" />
                      <p className="text-xs">{translate('conversations.ui.no_media_shared_in_this_channel_yet')}</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {mediaItems.map((item) => (
                        <div
                          key={item.id}
                          className="group overflow-hidden rounded-xl border border-zv-line/80 bg-zv-surface/50 transition-all hover:border-zv-line-strong hover:shadow-sm"
                        >
                          {item.kind === 'image' ? (
                            <button
                              type="button"
                              onClick={() => openMediaLightbox({ src: item.src, alt: item.title, name: item.title })}
                              className="block aspect-video w-full overflow-hidden bg-zv-sunken"
                            >
                              <img src={item.src} alt={item.title} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
                            </button>
                          ) : (
                            <div className="aspect-video w-full overflow-hidden bg-black">
                              <video src={item.src} controls className="h-full w-full object-cover" />
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px]">
                            <span className="truncate font-medium text-zv-primary">{item.title}</span>
                            <span className="shrink-0 text-zv-muted">{item.author}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })() : null}

            {viewMode === 'topics' && visibleMessages.length > 0 ? (() => {
              const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const uiT = useTranslator();
              const topicRoots = visibleMessages.filter((m) => !extractBotExchange(m.metadata));
              return (
                <div data-testid="channel-topics-view" className="space-y-2 py-2">
                  {topicRoots.map((msg) => {
                    const author = resolveAuthorPresentation(msg, bots);
                    const replies = threadReplyCounts.get(msg.id) ?? 0;
                    const firstLine = msg.body.split('\n')[0]?.replace(/[#*_`]/g, '').trim() || msg.body.slice(0, 80);
                    return (
                      <button
                        key={msg.id}
                        type="button"
                        onClick={() => onOpenThread?.(msg)}
                        className="flex w-full items-start justify-between gap-3 rounded-xl border border-zv-line/80 bg-zv-surface/35 px-4 py-3 text-left transition-colors hover:border-zv-line-strong hover:bg-zv-hover/50"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <ConversationAvatar kind={author.isAgent ? 'agent' : 'person'} name={author.displayName} size={28} bot={author.bot} className="mt-0.5" />
                          <div className="min-w-0">
                            <div className="truncate text-[13.5px] font-semibold text-zv-primary">{firstLine}</div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-zv-muted">
                              <span>{author.displayName}</span>
                              <span>·</span>
                              <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            </div>
                          </div>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zv-surface px-2.5 py-1 text-[11px] font-medium text-zv-secondary ring-1 ring-zv-line/70">
                          <IconMessageCircle size={12} stroke={1.8} />
                          <span>{replies > 0 ? `${replies} ${isPt ? (replies === 1 ? 'resposta' : 'respostas') : (replies === 1 ? 'reply' : 'replies')}` : uiT('action.open')}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })() : null}

            {viewMode === 'stream' && visibleMessages.map((msg, index) => {
              const prev = index > 0 ? visibleMessages[index - 1] : null;
              const currentDay = Number.isFinite(msg.createdAt) ? formatDayKey(msg.createdAt) : null;
              const prevDay = prev && Number.isFinite(prev.createdAt) ? formatDayKey(prev.createdAt) : null;
              const showDayDivider = currentDay !== null && currentDay !== prevDay;

              const grouped =
                !showDayDivider &&
                prev !== null &&
                prev.author.type === msg.author.type &&
                prev.author.id === msg.author.id &&
                Math.abs(msg.createdAt - prev.createdAt) < GROUP_WINDOW_MS;
              const author = resolveAuthorPresentation(msg, bots);
              const botExchange = extractBotExchange(msg.metadata);
              const isPinned = pinnedMessageIds.has(msg.id);
              const hasThreadLine =
                Boolean(onOpenThread) &&
                ((threadReplyCounts.get(msg.id) ?? 0) > 0 ||
                  followedThreadIds.has(msg.id) ||
                  activeThreadRootId === msg.id);
              const timeLabel = Number.isFinite(msg.createdAt)
                ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '';

              return (
                <React.Fragment key={msg.id}>
                  {showDayDivider ? <DayDivider timestamp={msg.createdAt} /> : null}
                  {botExchange ? (
                    <BotExchangeMarker
                      exchange={botExchange}
                      bots={bots}
                      onSelectBot={onSelectBot}
                    />
                  ) : null}
                  <article
                    data-message-id={msg.id}
                    data-author-type={msg.author.type}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      setContextMenu({
                        x: event.clientX,
                        y: event.clientY,
                        msg,
                        authorName: author.displayName,
                        isPinned,
                      });
                    }}
                    className={`zv-msg-enter group relative flex items-start gap-3.5 rounded-xl px-3 transition-colors hover:bg-zv-hover/45 ${
                      flashedMessageId === msg.id ? 'zv-reply-flash ' : ''
                    }${
                      lookMode === 'compact'
                        ? grouped
                          ? 'py-0.5'
                          : 'mt-1 py-1 first:mt-0'
                        : grouped
                          ? 'py-1'
                          : 'mt-2.5 py-2 first:mt-0'
                    }`}
                  >
                    {grouped ? (
                      <div className="flex w-9 shrink-0 items-center justify-end pt-1">
                        {timeLabel ? (
                          <time className="text-[10.5px] tabular-nums text-zv-muted opacity-0 transition-opacity group-hover:opacity-100">
                            {timeLabel}
                          </time>
                        ) : null}
                      </div>
                    ) : (
                      <ConversationAvatar
                        kind={author.isAgent ? 'agent' : 'person'}
                        name={author.displayName}
                        size={36}
                        bot={author.bot}
                        className="mt-0.5"
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      {!grouped ? (
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-semibold tracking-tight text-zv-primary">
                              {author.displayName}
                            </span>
                            {author.isAgent ? (
                              <>
                                <span className="sr-only">{t('conversations.authorAgent')}</span>
                                {author.modelLabel ? (
                                  <span className="rounded-md border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[10px] font-normal text-zv-muted">
                                    {author.modelLabel}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="sr-only">{t('conversations.authorHuman')}</span>
                            )}
                            {timeLabel ? (
                              <time className="text-[11px] tabular-nums text-zv-muted">{timeLabel}</time>
                            ) : null}
                            {msg.updatedAt > msg.createdAt ? (
                              <span className="text-[10.5px] text-zv-muted/80">
                                ({(typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt') ? 'editado' : 'edited'})
                              </span>
                            ) : null}
                            {msg.author.type === 'person' ? (
                              (() => {
                                const deliveryState =
                                  typeof msg.metadata?.deliveryState === 'string'
                                    ? msg.metadata.deliveryState
                                    : msg.metadata?.readAt
                                      ? 'read'
                                      : 'sent';
                                if (deliveryState === 'failed') {
                                  return <IconAlertCircle size={11.5} stroke={1.8} className="text-zv-danger" aria-label={translate('chat.delivery.failed')} />;
                                }
                                if (deliveryState === 'sending') {
                                  return <span className="inline-block h-1.5 w-1.5 rounded-full bg-zv-muted animate-pulse" aria-label="Sending" />;
                                }
                                if (deliveryState === 'read') {
                                  return <IconChecks size={12} stroke={1.8} className="text-zv-accent" aria-label={translate('chat.delivery.read')} />;
                                }
                                return <IconCheck size={11.5} stroke={1.8} className="text-zv-muted/75" aria-label="Sent" />;
                              })()
                            ) : null}
                          </div>
                          {renderMessageHoverActions(msg, author.displayName, isPinned)}
                        </div>
                      ) : (
                        renderMessageHoverActions(msg, author.displayName, isPinned)
                      )}

                      <div
                        onDoubleClick={() => {
                          if (msg.author.type === 'person' && onEditMessage && editingMessageId !== msg.id) {
                            handleStartEdit(msg);
                          }
                        }}
                        className={`${grouped ? '' : 'mt-0.5'} text-[14px] leading-[1.6] text-zv-primary ${
                          lookMode === 'bubbles'
                            ? msg.author.type === 'person'
                              ? 'inline-block max-w-full rounded-2xl rounded-tl-[4px] border border-zv-line/75 bg-zv-surface/75 px-3.5 py-2'
                              : 'inline-block max-w-full rounded-2xl rounded-tl-[4px] border border-zv-line/65 bg-zv-canvas px-3.5 py-2 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                            : ''
                        }`}
                      >
                        {author.isAgent &&
                        (typeof msg.metadata?.thinking === 'string' || Boolean(msg.metadata?.liveSteps)) ? (
                          <div className="mb-1.5">
                            <ThinkingTimeline
                              isCompleted={true}
                              thinkingText={typeof msg.metadata?.thinking === 'string' ? msg.metadata.thinking : ''}
                              liveSteps={(msg.metadata?.liveSteps as SessionLiveSteps | undefined) ?? null}
                            />
                          </div>
                        ) : null}
                        {editingMessageId === msg.id ? (
                          <div className="space-y-2 rounded-lg border border-zv-line bg-zv-surface p-2">
                            <textarea
                              value={editingDraft}
                              onChange={(event) => setEditingDraft(event.target.value)}
                              onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                  event.preventDefault();
                                  handleCancelEdit();
                                } else if (event.key === 'Enter' && !event.shiftKey) {
                                  event.preventDefault();
                                  void handleCommitEdit(msg.id);
                                }
                              }}
                              rows={2}
                              aria-label={translate('bots.chat.edit')}
                              className="w-full resize-none rounded border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-sm text-zv-primary focus:outline-none focus:ring-1 focus:ring-zv-accent"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={handleCancelEdit}
                                className="rounded-md border border-zv-line px-2.5 py-1 text-xs font-medium text-zv-secondary hover:bg-zv-hover"
                              >
                                {translate('action.cancel')}
                              </button>
                              <button
                                type="button"
                                disabled={savingEdit || !editingDraft.trim()}
                                onClick={() => void handleCommitEdit(msg.id)}
                                className="rounded-md bg-zv-accent px-2.5 py-1 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
                              >
                                {translate('action.save')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <MarkdownRenderer
                            content={msg.body}
                            attachments={extractMessageAttachments(msg.metadata)}
                            widgetIds={extractMessageWidgets(msg.metadata)}
                            isStreaming={Boolean(
                              liveAgentRun && index === visibleMessages.length - 1 && author.isAgent,
                            )}
                            onOpenLightbox={openMediaLightbox}
                            onOpenInFiles={openFileInSidePanel}
                            onOpenFileExternal={openFileExternally}
                            onOpenUrl={openUrlInEmbeddedBrowser}
                            onOpenExternalUrl={openUrlExternally}
                            onOpenSources={openSourcesInRightRail}
                            resolveFaviconUrl={resolveFaviconDataUrl}
                            onWidgetIntent={(prompt) => {
                              if (target) {
                                void service.send({ target, message: prompt });
                              }
                            }}
                          />
                        )}
                      </div>

                      <ReactionBar
                        reactions={reactionsByMessage[msg.id] ?? []}
                        onToggle={(emoji) => toggleReaction(msg.id, emoji)}
                      />

                      {hasThreadLine && onOpenThread ? (
                        <MessageThreadLine
                          active={activeThreadRootId === msg.id}
                          replyCount={threadReplyCounts.get(msg.id) ?? 0}
                          onClick={() => onOpenThread(msg)}
                        />
                      ) : null}
                    </div>
                  </article>
                </React.Fragment>
              );
            })}

            {approvals.length > 0 ? (
              <div className="mt-3 space-y-2.5">
                {approvals.map((approval) => {
                  const requesterName = approval.requestedByDisplayName ?? t('conversations.authorAgent');
                  const requesterBot = bots.find(
                    (b) =>
                      b.id === approval.requestedBy ||
                      b.name.toLowerCase() === requesterName.toLowerCase(),
                  );
                  return (
                    <div
                      key={approval.id}
                      data-approval-id={approval.id}
                      className={`flex items-start gap-3.5 rounded-2xl px-3 py-1.5 transition-all ${
                        approval.status !== 'pending' ? 'opacity-80' : ''
                      } ${highlightedApprovalId === approval.id ? 'ring-2 ring-zv-accent/35 bg-zv-accent/5' : ''}`}
                    >
                      <ConversationAvatar
                        kind="agent"
                        name={requesterBot?.name ?? requesterName}
                        size={36}
                        bot={requesterBot}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 max-w-[540px] flex-1 [&>*]:!rounded-2xl [&>*]:!rounded-tl-[4px] [&>*]:!border-zv-line/80 [&>*]:!bg-zv-surface/55 [&>*]:!shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                        <ApprovalCard
                          approval={approval}
                          busy={busyApprovalIds.has(approval.id)}
                          onApprove={(id) => onApprove?.(id)}
                          onReject={(id) => onReject?.(id)}
                          onAnswerDecision={onAnswerDecision}
                          onReconcile={onReconcile}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            {liveAgentRun ? (
              <div
                data-testid="live-agent-run"
                className="group/thinking mt-2 px-3 py-1.5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ConversationAvatar
                      kind="agent"
                      name={liveAgentRun.agentName}
                      size={24}
                      bot={liveAgentRun.bot}
                      motion="stage"
                    />
                    <span className="zv-activity-shine truncate text-[13px] font-medium text-zv-secondary">
                      {liveAgentRun.activeStatusText ?? translate('chat.thinking.active')}
                    </span>
                    {(liveAgentRun.thinkingText || (liveAgentRun.steps && liveAgentRun.steps.length > 0)) ? (
                      <button
                        type="button"
                        aria-expanded={thinkingStepsExpanded}
                        aria-label={thinkingStepsExpanded ? 'Hide thinking details' : 'Show thinking details'}
                        onClick={() => setThinkingStepsExpanded((v) => !v)}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                      >
                        <IconChevronDown
                          size={12.5}
                          stroke={2}
                          className={`transition-transform duration-150 ${thinkingStepsExpanded ? 'rotate-180' : ''}`}
                        />
                      </button>
                    ) : null}
                  </div>
                  {onStopAgentRun ? (
                    <button
                      type="button"
                      onClick={() => onStopAgentRun(liveAgentRun.agentId)}
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-zv-muted opacity-0 transition-all hover:bg-zv-danger-soft hover:text-zv-danger group-hover/thinking:opacity-100 focus-visible:opacity-100"
                    >
                      <IconPlayerStop size={11.5} stroke={1.8} />
                      <span>{translate('action.cancel')}</span>
                    </button>
                  ) : null}
                </div>

                {thinkingStepsExpanded ? (
                  <div className="ml-8 mt-2 border-l border-zv-line/80 pl-3">
                    <ThinkingTimeline
                      isCompleted={false}
                      activeStatusText={liveAgentRun.activeStatusText ?? translate('chat.thinking.active')}
                      thinkingText={liveAgentRun.thinkingText ?? ''}
                      steps={liveAgentRun.steps ?? []}
                      liveSteps={liveAgentRun.liveSteps ?? null}
                    />
                  </div>
                ) : null}

                {liveAgentRun.delegatedTo && liveAgentRun.delegatedTo.length > 0 ? (
                  <ol className="ml-3 mt-1.5 space-y-1 border-l border-zv-line/80 pl-4">
                    {liveAgentRun.delegatedTo.map((sub) => (
                      <li
                        key={sub.id}
                        className="flex items-center gap-2 text-[12px] text-zv-secondary"
                      >
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 rounded-full ${
                            sub.status === 'running' || sub.status === 'spawning' || sub.status === 'in_progress'
                              ? 'bg-zv-success-solid animate-pulse'
                              : 'bg-zv-muted'
                          }`}
                        />
                        <span className="font-medium text-zv-primary">{sub.name}</span>
                        <span className="zv-activity-shine text-[11.5px] text-zv-muted">{sub.status}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <ChatScrollRail turns={scrollRailTurns} onJumpToTurn={handleJumpToMessage} />

        <ScrollToLatestButton shown={showToLatest} onClick={scrollToLatest} />
      </div>

      {contextMenu ? (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            role="menu"
            style={{
              left: Math.min(contextMenu.x, typeof window !== 'undefined' ? window.innerWidth - 190 : contextMenu.x),
              top: Math.min(contextMenu.y, typeof window !== 'undefined' ? window.innerHeight - 220 : contextMenu.y),
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed w-44 rounded-xl border border-zv-line bg-zv-canvas/95 p-1 text-xs shadow-xl backdrop-blur-md motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setQuotedMessage({
                  authorName: contextMenu.authorName,
                  excerpt: contextMenu.msg.body.slice(0, 140),
                });
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover"
            >
              <IconCornerUpLeft size={13.5} stroke={1.7} className="text-zv-muted" />
              <span>{t('conversations.ui.replyAction')}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                handleCopy(contextMenu.msg);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover"
            >
              <IconCopy size={13.5} stroke={1.7} className="text-zv-muted" />
              <span>{translate('action.copy')}</span>
            </button>
            {onOpenThread ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenThread(contextMenu.msg);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover"
              >
                <IconMessageCircle size={13.5} stroke={1.7} className="text-zv-muted" />
                <span>{t('conversations.threadTitle')}</span>
              </button>
            ) : null}
            {onTogglePin ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onTogglePin(contextMenu.msg.id);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover"
              >
                <span>{contextMenu.isPinned ? t('conversations.unpin') : t('conversations.pin')}</span>
              </button>
            ) : null}
            {contextMenu.msg.author.type === 'person' && onEditMessage ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  handleStartEdit(contextMenu.msg);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-primary hover:bg-zv-hover"
              >
                <IconPencil size={13.5} stroke={1.7} className="text-zv-muted" />
                <span>{translate('bots.chat.edit')}</span>
              </button>
            ) : null}
            {contextMenu.msg.author.type === 'person' && onDeleteMessage ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  void onDeleteMessage(contextMenu.msg.id);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-zv-danger hover:bg-zv-danger-soft"
              >
                <IconTrash size={13.5} stroke={1.7} />
                <span>{translate('schedule.delete')}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <TypingIndicator typers={typers} />

      <AwaitingRepliesBar
        items={effectiveAwaitingReplies}
        bots={bots}
        onStopItem={onStopAgentRun}
        onOpenAgent={onSelectBot}
        onSteerItem={(item) => {
          setQuotedMessage({
            authorName: item.agentName,
            excerpt: item.preview ?? `@${item.agentName}`,
          });
        }}
      />

      <UnifiedComposer
        service={service}
        target={target}
        mentionOptions={mentionOptions}
        quotedMessage={quotedMessage}
        onClearQuote={() => setQuotedMessage(null)}
        onTypingChange={onTypingChange}
        onSent={onSent}
      />
    </main>
    <SideQuestionPanel
      open={sideQuestionsOpen}
      channelName={channel.name}
      agent={dmBot}
      onClose={() => setSideQuestionsOpen(false)}
    />
    </div>
  );
};
