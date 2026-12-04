import React from 'react';
import { useStore } from '@nanostores/react';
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
import { useConversationText } from './conversationsI18n';
import { HumanWaitIndicator } from './HumanWaitIndicator';
import type { MentionOption } from './MentionAutocomplete';
import { PinButton } from './PinButton';
import { TypingIndicator } from './TypingIndicator';

const GROUP_WINDOW_MS = 5 * 60 * 1000;

export interface ActiveConversationProps {
  readonly channel: Channel | null;
  readonly target: ConversationTarget | null;
  readonly messages: readonly Message[];
  readonly pinnedMessageIds?: ReadonlySet<MessageId>;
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
  const pendingApprovals = approvals.filter((a) => a.status === 'pending' && a.humanWaiting);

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
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zv-line px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          {channel.kind === 'dm' ? (
            <ConversationAvatar
              kind={channel.sessionId || dmBot ? 'agent' : 'person'}
              name={dmBot?.name ?? channel.name}
              size={24}
              bot={dmBot}
            />
          ) : null}
          <h1 className="truncate text-[14.5px] font-semibold tracking-tight text-zv-primary">
            {channel.kind === 'channel' ? `# ${channel.name}` : (dmBot?.name ?? channel.name)}
          </h1>
          {channel.kind === 'dm' && dmBot?.modelPreference ? (
            <span className="shrink-0 rounded-md border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[10px] font-normal text-zv-muted">
              {dmBot.modelPreference}
            </span>
          ) : null}
          {channel.topic ? (
            <p className="truncate border-l border-zv-line pl-2.5 text-xs text-zv-muted">
              {channel.topic}
            </p>
          ) : null}
        </div>
        <HumanWaitIndicator pendingCount={pendingApprovals.length} />
      </header>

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

      <div className="flex-1 overflow-y-auto px-6 py-5">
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

          {!loading && messages.length === 0 ? (
            <div className="px-2 py-6 text-xs text-zv-muted">{t('conversations.empty')}</div>
          ) : null}

          {messages.map((msg, index) => {
            const prev = index > 0 ? messages[index - 1] : null;
            const grouped =
              prev !== null &&
              prev.author.type === msg.author.type &&
              prev.author.id === msg.author.id &&
              Math.abs(msg.createdAt - prev.createdAt) < GROUP_WINDOW_MS;
            const author = resolveAuthorPresentation(msg, bots);
            const isPinned = pinnedMessageIds.has(msg.id);
            const timeLabel = Number.isFinite(msg.createdAt)
              ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : '';

            return (
              <article
                key={msg.id}
                data-author-type={msg.author.type}
                className={`group relative flex items-start gap-3.5 rounded-xl px-3 transition-colors hover:bg-zv-hover/45 ${
                  grouped ? 'py-1' : 'mt-3 py-2 first:mt-0'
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
                        {onTogglePin ? (
                          <PinButton pinned={isPinned} onToggle={() => onTogglePin(msg.id)} />
                        ) : null}
                        {onOpenThread ? (
                          <button
                            type="button"
                            onClick={() => onOpenThread(msg)}
                            className="rounded px-2 py-0.5 text-xs text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                          >
                            {t('conversations.threadTitle')}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="pointer-events-none absolute right-3 top-0.5 flex items-center gap-0.5 rounded-lg border border-zv-line bg-zv-canvas px-1 py-0.5 opacity-0 shadow-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
                      {onTogglePin ? (
                        <PinButton pinned={isPinned} onToggle={() => onTogglePin(msg.id)} />
                      ) : null}
                      {onOpenThread ? (
                        <button
                          type="button"
                          onClick={() => onOpenThread(msg)}
                          className="rounded px-2 py-0.5 text-xs text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                        >
                          {t('conversations.threadTitle')}
                        </button>
                      ) : null}
                    </div>
                  )}

                  <div className={`${grouped ? '' : 'mt-0.5'} whitespace-pre-wrap break-words text-[14px] leading-[1.6] text-zv-primary`}>
                    {msg.body}
                  </div>
                </div>
              </article>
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
