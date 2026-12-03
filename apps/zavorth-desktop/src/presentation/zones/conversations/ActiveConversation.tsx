import React from 'react';
import { SecretText } from '@zavorth/ui';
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
  readonly errorApprovalId?: string | null;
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
  errorApprovalId = null,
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
  const isErrorApprovalRendered = errorApprovalId !== null &&
    approvals.some((approval) => approval.id === errorApprovalId);

  if (!channel || !target) {
    return (
      <main
        data-testid="active-conversation"
        className="flex flex-1 items-center justify-center bg-zinc-950 p-6 text-sm text-zinc-400"
      >
        {t('conversations.selectPrompt')}
      </main>
    );
  }

  return (
    <main
      data-testid="active-conversation"
      className="flex min-w-0 flex-1 flex-col bg-zinc-950 text-zinc-100"
    >
      <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold">
            {channel.kind === 'channel' ? `# ${channel.name}` : channel.name}
          </h1>
          {channel.topic ? (
            <p className="truncate text-xs text-zinc-400">{channel.topic}</p>
          ) : null}
        </div>
        <HumanWaitIndicator pendingCount={pendingApprovals.length} />
      </header>

      {reconnecting ? (
        <div role="status" className="border-b border-zv-line-warning bg-zv-warning-soft px-4 py-1 text-xs text-zv-warning">
          {t('conversations.reconnecting')}
        </div>
      ) : null}

      {error && (!errorApprovalId || !isErrorApprovalRendered) ? (
        <div role="alert" className="border-b border-zv-line-danger bg-zv-danger-soft px-4 py-1.5 text-xs text-zv-danger">
          {t('conversations.errorPrefix')} {error}
        </div>
      ) : null}

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {hasMore ? (
          <div className="flex justify-center">
            <button
              type="button"
              disabled={loading}
              onClick={onLoadOlder}
              className="rounded border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-900 disabled:opacity-50"
            >
              {t('conversations.loadOlder')}
            </button>
          </div>
        ) : null}

        {loading && messages.length === 0 ? (
          <div className="text-xs text-zinc-400">{t('conversations.loading')}</div>
        ) : null}

        {!loading && messages.length === 0 ? (
          <div className="text-xs text-zinc-500">{t('conversations.empty')}</div>
        ) : null}

        {messages.map((msg) => {
          const isAgent = msg.author.type === 'agent';
          const isPinned = pinnedMessageIds.has(msg.id);
          return (
            <article
              key={msg.id}
              data-author-type={msg.author.type}
              className={`rounded-lg border p-3 text-sm ${
                isAgent ? 'border-zv-line-accent bg-zv-accent-soft' : 'border-zinc-800 bg-zinc-900/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-zinc-100">{msg.author.id}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                      isAgent ? 'bg-zv-accent-soft text-zv-accent' : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {isAgent ? t('conversations.authorAgent') : t('conversations.authorHuman')}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {onTogglePin ? (
                    <PinButton pinned={isPinned} onToggle={() => onTogglePin(msg.id)} />
                  ) : null}
                  {onOpenThread ? (
                    <button
                      type="button"
                      onClick={() => onOpenThread(msg)}
                      className="rounded px-2 py-0.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    >
                      {t('conversations.threadTitle')}
                    </button>
                  ) : null}
                </div>
              </div>
              <div className="mt-1.5 whitespace-pre-wrap text-zinc-100"><SecretText text={msg.body} /></div>
            </article>
          );
        })}

        {approvals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            busy={busyApprovalIds.has(approval.id)}
            error={approval.id === errorApprovalId ? error : null}
            onApprove={(id) => onApprove?.(id)}
            onReject={(id) => onReject?.(id)}
            onAnswerDecision={onAnswerDecision}
            onReconcile={onReconcile}
          />
        ))}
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
