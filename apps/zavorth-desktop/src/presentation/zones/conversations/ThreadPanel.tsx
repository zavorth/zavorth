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
      className="flex h-full w-80 flex-col border-l border-zv-line bg-zv-surface text-zv-primary"
    >
      <header className="flex items-center justify-between border-b border-zv-line px-3 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">{t('conversations.threadTitle')}</h2>
          <UnreadCounter count={unreadCount} />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busyFollow}
            onClick={() => void onToggleFollow(rootMessage.id)}
            aria-pressed={followed}
            className="rounded border border-zv-line-strong px-2 py-0.5 text-xs hover:bg-zv-hover disabled:opacity-50"
          >
            {followed ? t('conversations.unfollowThread') : t('conversations.followThread')}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('conversations.closeThread')}
            className="rounded px-2 py-0.5 text-xs text-zv-muted hover:bg-zv-hover hover:text-zv-primary inline-flex items-center"
          >
            <Icon name="chrome.x" size={12} />
          </button>
        </div>
      </header>

      {visibleError ? (
        <div
          role="alert"
          data-testid="thread-panel-error"
          className="border-b border-zv-line-danger bg-zv-danger-soft px-3 py-1.5 text-xs text-zv-danger"
        >
          {t('conversations.errorPrefix')} {visibleError}
        </div>
      ) : null}

      <div className="flex-1 space-y-2 overflow-y-auto p-3 text-xs">
        <div className="rounded-lg border border-zv-line bg-zv-canvas p-2">
          <div className="font-semibold text-zv-secondary">{rootMessage.author.id}</div>
          <div className="mt-1 whitespace-pre-wrap text-zv-primary">{rootMessage.body}</div>
        </div>
        {loading && replies.length === 0 ? (
          <div className="text-zv-muted">{t('conversations.loading')}</div>
        ) : null}
        {replies.map((reply) => (
          <div key={reply.id} className="rounded-lg bg-zv-raised p-2">
            <div className="font-medium text-zv-muted">{reply.author.id}</div>
            <div className="mt-0.5 whitespace-pre-wrap text-zv-primary">{reply.body}</div>
          </div>
        ))}
      </div>

      <div className="border-t border-zv-line p-2">
        <div className="flex gap-1.5">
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
            className="flex-1 rounded border border-zv-line-strong bg-zv-canvas px-2 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
          />
          <button
            type="button"
            disabled={sending || !draft.trim()}
            onClick={() => void submitReply()}
            className="rounded bg-zv-accent-solid px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
          >
            {t('conversations.send')}
          </button>
        </div>
      </div>
    </aside>
  );
};
