import React, { useState } from 'react';
import { Icon, useTranslator } from '@zavorth/ui';
import type { Message, MessageId } from '@zavorth/gateway-client-core';
import { useConversationText } from './conversationsI18n';
import { UnreadCounter } from './UnreadCounter';

export interface ThreadPanelProps {
  readonly rootMessage: Message;
  readonly replies: readonly Message[];
  readonly followed: boolean;
  readonly unreadCount: number;
  readonly loading?: boolean;
  readonly busyFollow?: boolean;
  readonly error?: string | null;
  readonly onToggleFollow: (threadId: MessageId) => Promise<void> | void;
  readonly onReply: (threadId: MessageId, body: string) => Promise<void> | void;
  readonly onClose: () => void;
}

export const ThreadPanel: React.FC<ThreadPanelProps> = ({
  rootMessage,
  replies,
  followed,
  unreadCount,
  loading = false,
  busyFollow = false,
  error = null,
  onToggleFollow,
  onReply,
  onClose,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const submitReply = async (): Promise<void> => {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setReplyError(null);
    try {
      await onReply(rootMessage.id, trimmed);
      setDraft('');
    } catch (err: unknown) {
      setReplyError(err instanceof Error && err.message.trim() ? err.message : uiT('common.error'));
    } finally {
      setSending(false);
    }
  };

  const visibleError = error ?? replyError;

  return (
    <aside
      aria-label={t('conversations.threadTitle')}
      data-testid="thread-panel"
      className="flex h-full w-80 shrink-0 flex-col border-l border-zv-line bg-zv-canvas text-zv-primary"
    >
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-zv-line px-4">
        <div className="flex items-center gap-2">
          <h2 className="text-[13.5px] font-semibold text-zv-primary">{t('conversations.threadTitle')}</h2>
          <UnreadCounter count={unreadCount} />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busyFollow}
            onClick={() => void onToggleFollow(rootMessage.id)}
            aria-pressed={followed}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
              followed
                ? 'border-zv-primary bg-zv-primary text-zv-canvas'
                : 'border-zv-line text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            {followed ? t('conversations.unfollowThread') : t('conversations.followThread')}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('conversations.closeThread')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <Icon name="chrome.x" size={14} />
          </button>
        </div>
      </header>

      {visibleError ? (
        <div
          role="alert"
          data-testid="thread-panel-error"
          className="border-b border-zv-line-danger bg-zv-danger-soft px-4 py-1.5 text-xs text-zv-danger"
        >
          {t('conversations.errorPrefix')} {visibleError}
        </div>
      ) : null}

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="flex items-start gap-2.5 pb-3.5">
          <div
            aria-hidden="true"
            className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zv-primary text-[11px] font-semibold text-zv-canvas"
          >
            {(rootMessage.author.id.trim()[0] ?? '?').toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-zv-primary">{rootMessage.author.id}</div>
            <div className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zv-primary">
              {rootMessage.body}
            </div>
          </div>
        </div>

        <div className="my-2 flex items-center gap-2">
          <div className="h-px flex-1 bg-zv-line" />
          <span className="text-[11px] font-medium text-zv-muted">
            {replies.length} {replies.length === 1 ? 'resposta' : 'respostas'}
          </span>
          <div className="h-px flex-1 bg-zv-line" />
        </div>

        <div className="space-y-3 pt-2">
          {loading && replies.length === 0 ? (
            <div className="text-xs text-zv-muted">{t('conversations.loading')}</div>
          ) : null}
          {replies.map((reply) => {
            const isAgent = reply.author.type === 'agent';
            return (
              <div key={reply.id} className="flex items-start gap-2.5">
                <div
                  aria-hidden="true"
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold ${
                    isAgent
                      ? 'bg-zv-primary text-zv-canvas'
                      : 'border border-zv-line bg-zv-surface text-zv-primary'
                  }`}
                >
                  {(reply.author.id.trim()[0] ?? '?').toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zv-primary">{reply.author.id}</div>
                  <div className="mt-0.5 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zv-primary">
                    {reply.body}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="px-3 pb-3 pt-1">
        <div className="flex items-center gap-1.5 rounded-full border border-zv-line bg-zv-surface px-3 py-1.5 shadow-sm focus-within:border-zv-line-strong">
          <input
            type="text"
            value={draft}
            disabled={sending}
            onChange={(e) => {
              setDraft(e.target.value);
              if (replyError) setReplyError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitReply();
            }}
            placeholder={t('conversations.replyInThread')}
            aria-label={t('conversations.replyInThread')}
            className="flex-1 bg-transparent text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
          />
          <button
            type="button"
            disabled={sending || !draft.trim()}
            onClick={() => void submitReply()}
            aria-label={t('conversations.send')}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zv-primary text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-35"
          >
            <svg
              aria-hidden="true"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 19V5" />
              <path d="m5 12 7-7 7 7" />
            </svg>
            <span className="sr-only">{t('conversations.send')}</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
