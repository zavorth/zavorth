import React from 'react';
import type {
  Channel,
  ConversationTarget,
  Message,
  MessageId,
} from '@zavorth/gateway-client-core';
import type { ConversationApprovalItem } from '@/core/approval/ConversationApprovalContract';
import type { ConversationService, ConversationServiceSendResult } from '@/core/conversation/ConversationService';
import { UnifiedComposer } from '../composer/UnifiedComposer';
import { ApprovalCard } from './ApprovalCard';
import { useConversationText } from './conversationsI18n';
import { HumanWaitIndicator } from './HumanWaitIndicator';
import type { MentionOption } from './MentionAutocomplete';
import { PinButton } from './PinButton';
import { TypingIndicator } from './TypingIndicator';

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

  return (
    <main
      data-testid="active-conversation"
      className="flex min-w-0 flex-1 flex-col bg-zv-canvas text-zv-primary"
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zv-line px-6">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="truncate text-[14.5px] font-semibold tracking-tight text-zv-primary">
            {channel.kind === 'channel' ? `# ${channel.name}` : channel.name}
          </h1>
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
        <div className="mx-auto flex w-full max-w-3xl flex-col space-y-1.5">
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

          {messages.map((msg) => {
            const isAgent = msg.author.type === 'agent';
            const isPinned = pinnedMessageIds.has(msg.id);
            const initial = (msg.author.id.trim()[0] ?? '?').toUpperCase();
            const timeLabel = Number.isFinite(msg.createdAt)
              ? new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : '';
            return (
              <article
                key={msg.id}
                data-author-type={msg.author.type}
                className="group relative flex items-start gap-3.5 rounded-xl px-3 py-2.5 transition-colors hover:bg-zv-hover/50"
              >
                <div
                  aria-hidden="true"
                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    isAgent
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'border border-zv-line bg-zv-surface text-zv-primary'
                  }`}
                >
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-zv-primary">
                        {msg.author.id}
                      </span>
                      {isAgent ? (
                        <span className="rounded bg-zv-sunken px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zv-secondary">
                          {t('conversations.authorAgent')}
                        </span>
                      ) : (
                        <span className="sr-only">{t('conversations.authorHuman')}</span>
                      )}
                      {timeLabel ? (
                        <time className="text-[11px] text-zv-muted">{timeLabel}</time>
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
                  <div className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-[1.6] text-zv-primary">
                    {msg.body}
                  </div>
                </div>
              </article>
            );
          })}

          {approvals.length > 0 ? (
            <div className="space-y-3 pt-2">
              {approvals.map((approval) => (
                <ApprovalCard
                  key={approval.id}
                  approval={approval}
                  busy={busyApprovalIds.has(approval.id)}
                  onApprove={(id) => onApprove?.(id)}
                  onReject={(id) => onReject?.(id)}
                  onAnswerDecision={onAnswerDecision}
                  onReconcile={onReconcile}
                />
              ))}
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
