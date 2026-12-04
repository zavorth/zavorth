import React, { useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconCheck, IconCopy, IconMessageCircle } from '@tabler/icons-react';
import type {
  Channel,
  ConversationTarget,
  Message,
  MessageId,
} from '@zavorth/gateway-client-core';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import type { ConversationService, ConversationServiceSendResult } from '@/core/conversation/ConversationService';
import { botsStore } from '@/core/session/SessionBus';
import { UnifiedComposer } from '../composer/UnifiedComposer';
import { ApprovalCard } from './ApprovalCard';
import { ConversationAvatar, resolveAuthorPresentation } from './ConversationAvatar';
import { ConversationHeader } from './ConversationHeader';
import {
  ChannelWelcomeHero,
  DayDivider,
  formatDayKey,
  MessageThreadLine,
  ScrollToLatestButton,
} from './ConversationStreamParts';
import { useConversationText } from './conversationsI18n';
import type { MentionOption } from './MentionAutocomplete';
import { PinButton } from './PinButton';
import { TypingIndicator } from './TypingIndicator';

const GROUP_WINDOW_MS = 5 * 60 * 1000;

export interface ActiveConversationProps {
  readonly channel: Channel | null;
  readonly target: ConversationTarget | null;
  readonly messages: readonly Message[];
  readonly pinnedMessageIds?: ReadonlySet<MessageId>;
  readonly followedThreadIds?: ReadonlySet<MessageId>;
  readonly activeThreadRootId?: MessageId | null;
  readonly memberCount?: number;
  readonly showContextPanel?: boolean;
  readonly onToggleContextPanel?: () => void;
  readonly approvals?: readonly ConversationApprovalItem[];
  readonly busyApprovalIds?: ReadonlySet<string>;
  readonly typers?: readonly string[];
  readonly mentionOptions?: readonly MentionOption[];
  readonly service: Pick<ConversationService, 'send'>;
  readonly loading?: boolean;
  readonly hasMore?: boolean;
  readonly reconnecting?: boolean;
  readonly error?: string | null;
  readonly onLoadOlder?: () => void;
  readonly onOpenThread?: (message: Message) => void;
  readonly onTogglePin?: (messageId: MessageId) => void;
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
  activeThreadRootId = null,
  memberCount = 0,
  showContextPanel = true,
  onToggleContextPanel,
  approvals = [],
  busyApprovalIds = new Set(),
  typers = [],
  mentionOptions = [],
  service,
  loading = false,
  hasMore = false,
  reconnecting = false,
  error = null,
  onLoadOlder,
  onOpenThread,
  onTogglePin,
  onApprove,
  onReject,
  onAnswerDecision,
  onReconcile,
  onSent,
}) => {
  const t = useConversationText();
  const bots = useStore(botsStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showToLatest, setShowToLatest] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);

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

  const handleJumpToMessage = (messageId: MessageId): void => {
    const node = scrollerRef.current?.querySelector(`[data-message-id="${messageId}"]`);
    if (node instanceof HTMLElement && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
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
        searchQuery={searchQuery}
        searchMatchCount={visibleMessages.length}
        memberCount={memberCount}
        showContextPanel={showContextPanel}
        onSearchChange={setSearchQuery}
        onJumpToMessage={handleJumpToMessage}
        onToggleContextPanel={onToggleContextPanel}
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
          <div className="mx-auto flex w-full max-w-[780px] flex-col">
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

            {!loading && visibleMessages.length === 0 ? (
              <ChannelWelcomeHero channel={channel} dmBot={dmBot} />
            ) : null}

            {visibleMessages.map((msg, index) => {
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
              const isPinned = pinnedMessageIds.has(msg.id);
              const hasThreadLine =
                Boolean(onOpenThread) &&
                (followedThreadIds.has(msg.id) || activeThreadRootId === msg.id);
              const timeLabel = Number.isFinite(msg.createdAt)
                ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                : '';

              return (
                <React.Fragment key={msg.id}>
                  {showDayDivider ? <DayDivider timestamp={msg.createdAt} /> : null}
                  <article
                    data-message-id={msg.id}
                    data-author-type={msg.author.type}
                    className={`group relative flex items-start gap-3.5 rounded-xl px-3 transition-colors hover:bg-zv-hover/45 ${
                      grouped ? 'py-1' : 'mt-2.5 py-2 first:mt-0'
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
                          </div>
                          <div className="flex items-center gap-0.5 rounded-lg border border-zv-line bg-zv-canvas px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg)}
                              aria-label="Copy message"
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                            >
                              {copiedId === msg.id ? (
                                <IconCheck size={13} stroke={2} className="text-emerald-600" />
                              ) : (
                                <IconCopy size={13} stroke={1.7} />
                              )}
                            </button>
                            {onTogglePin ? (
                              <PinButton pinned={isPinned} onToggle={() => onTogglePin(msg.id)} />
                            ) : null}
                            {onOpenThread ? (
                              <button
                                type="button"
                                onClick={() => onOpenThread(msg)}
                                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                              >
                                <IconMessageCircle size={12.5} stroke={1.7} aria-hidden="true" />
                                <span>{t('conversations.threadTitle')}</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <div className="pointer-events-none absolute right-3 top-0.5 flex items-center gap-0.5 rounded-lg border border-zv-line bg-zv-canvas px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => handleCopy(msg)}
                            aria-label="Copy message"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                          >
                            {copiedId === msg.id ? (
                              <IconCheck size={13} stroke={2} className="text-emerald-600" />
                            ) : (
                              <IconCopy size={13} stroke={1.7} />
                            )}
                          </button>
                          {onTogglePin ? (
                            <PinButton pinned={isPinned} onToggle={() => onTogglePin(msg.id)} />
                          ) : null}
                          {onOpenThread ? (
                            <button
                              type="button"
                              onClick={() => onOpenThread(msg)}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                            >
                              <IconMessageCircle size={12.5} stroke={1.7} aria-hidden="true" />
                              <span>{t('conversations.threadTitle')}</span>
                            </button>
                          ) : null}
                        </div>
                      )}

                      <div className={`${grouped ? '' : 'mt-0.5'} whitespace-pre-wrap break-words text-[14px] leading-[1.6] text-zv-primary`}>
                        {msg.body}
                      </div>

                      {hasThreadLine && onOpenThread ? (
                        <MessageThreadLine
                          active={activeThreadRootId === msg.id}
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
                      className="flex items-start gap-3.5 px-3 py-1.5"
                    >
                      <ConversationAvatar
                        kind="agent"
                        name={requesterBot?.name ?? requesterName}
                        size={36}
                        bot={requesterBot}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 max-w-[540px] flex-1 [&>*]:!shadow-none [&>*]:!rounded-xl [&>*]:!rounded-bl-[4px] [&>*]:!border-zv-line [&>*]:!bg-zv-surface/80">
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
          </div>
        </div>

        <ScrollToLatestButton shown={showToLatest} onClick={scrollToLatest} />
      </div>

      <TypingIndicator typers={typers} />

      <UnifiedComposer
        service={service}
        target={target}
        mentionOptions={mentionOptions}
        onSent={onSent}
      />
    </main>
  );
};
