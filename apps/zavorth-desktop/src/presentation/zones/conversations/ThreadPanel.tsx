import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator } from '@zavorth/ui';
import type { Message, MessageId } from '@zavorth/gateway-client-core';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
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
import { MarkdownRenderer } from '../workspace/MarkdownRenderer';
import { extractMessageAttachments, extractMessageWidgets } from './ActiveConversation';
import { ConversationAvatar, resolveAuthorPresentation } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';
import { UnreadCounter } from './UnreadCounter';

export interface ThreadPanelProps {
  readonly rootMessage: Message;
  readonly replies: readonly Message[];
  readonly followed: boolean;
  readonly unreadCount?: number;
  readonly sending?: boolean;
  readonly error?: string | null;
  readonly onReply: (body: string) => Promise<void> | void;
  readonly onToggleFollow: (threadId: MessageId, nextFollowed: boolean) => void;
  readonly onClose: () => void;
}

export const ThreadPanel: React.FC<ThreadPanelProps> = ({
  rootMessage,
  replies,
  followed,
  unreadCount = 0,
  sending = false,
  error = null,
  onReply,
  onToggleFollow,
  onClose,
}) => {
  const t = useConversationText();
  const tGlobal = useTranslator();
  const bots = useStore(botsStore);
  const [draft, setDraft] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [threadState, setThreadState] = useState<'open' | 'closed' | 'archived'>('open');

  useEffect(() => {
    void fetchGatewayHttpJson<{
      readonly ok?: boolean;
      readonly threads?: readonly { readonly threadId: string; readonly state: 'open' | 'closed' | 'archived' }[];
    }>(`/api/rooms/threads/meta?roomId=${encodeURIComponent(rootMessage.channelId)}`)
      .then((res) => {
        const match = res.data?.threads?.find((item) => item.threadId === rootMessage.id);
        if (match) setThreadState(match.state);
      })
      .catch(() => undefined);
  }, [rootMessage.channelId, rootMessage.id]);

  const handleChangeThreadState = async (nextState: 'open' | 'closed' | 'archived'): Promise<void> => {
    setThreadState(nextState);
    await fetchGatewayHttpJson('/api/rooms/threads/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: rootMessage.channelId,
        threadId: rootMessage.id,
        state: nextState,
      }),
    }).catch(() => undefined);
  };

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSubmitError(null);
    try {
      await onReply(trimmed);
      setDraft('');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('conversations.sendFailed'));
    }
  };

  const rootAuthor = resolveAuthorPresentation(rootMessage, bots);

  return (
    <aside
      data-testid="thread-panel"
      aria-label={t('conversations.threadTitle')}
      className="flex w-[360px] shrink-0 flex-col border-l border-zv-line bg-zv-canvas text-zv-primary motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-3 motion-safe:duration-200"
    >
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-zv-line px-4">
        <div className="flex items-center gap-2">
          <h2 className="text-[13.5px] font-semibold tracking-tight text-zv-primary">
            {t('conversations.threadTitle')}
          </h2>
          <UnreadCounter count={unreadCount} />
        </div>
        <div className="flex items-center gap-1.5">
          <select
            data-testid="thread-lifecycle-select"
            value={threadState}
            onChange={(e) => void handleChangeThreadState(e.target.value as 'open' | 'closed' | 'archived')}
            className="h-7 rounded-lg border border-zv-line bg-zv-surface px-1.5 text-[11px] font-medium text-zv-secondary outline-none cursor-pointer"
          >
            <option value="open">{tGlobal('action.open')}</option>
            <option value="closed">Closed</option>
            <option value="archived">{tGlobal('starmap.lifecycleArchived')}</option>
          </select>
          <button
            type="button"
            onClick={() => onToggleFollow(rootMessage.id, !followed)}
            aria-pressed={followed}
            className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
              followed
                ? 'border border-zv-line bg-zv-sunken text-zv-primary hover:bg-zv-hover'
                : 'border border-zv-line text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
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

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="flex items-start gap-3">
          <ConversationAvatar
            kind={rootAuthor.isAgent ? 'agent' : 'person'}
            name={rootAuthor.displayName}
            size={32}
            bot={rootAuthor.bot}
            className="mt-0.5"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-semibold text-zv-primary">
                {rootAuthor.displayName}
              </span>
              {rootAuthor.isAgent && rootAuthor.modelLabel ? (
                <span className="rounded-md border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[10px] font-normal text-zv-muted">
                  {rootAuthor.modelLabel}
                </span>
              ) : null}
            </div>
            <div className="mt-1 text-[13.5px] leading-[1.55] text-zv-primary">
              <MarkdownRenderer
                content={rootMessage.body}
                attachments={extractMessageAttachments(rootMessage.metadata)}
                widgetIds={extractMessageWidgets(rootMessage.metadata)}
                onOpenLightbox={openMediaLightbox}
                onOpenInFiles={openFileInSidePanel}
                onOpenFileExternal={openFileExternally}
                onOpenUrl={openUrlInEmbeddedBrowser}
                onOpenExternalUrl={openUrlExternally}
                onOpenSources={openSourcesInRightRail}
                resolveFaviconUrl={resolveFaviconDataUrl}
                onWidgetIntent={(prompt) => void onReply(prompt)}
              />
            </div>
          </div>
        </div>

        <div className="my-4 flex items-center gap-2.5">
          <span className="h-px flex-1 bg-zv-line" />
          <span className="text-[11px] font-medium text-zv-muted">
            {replies.length === 0
              ? t('conversations.noReplies')
              : `${replies.length} ${replies.length === 1 ? 'resposta' : 'respostas'}`}
          </span>
          <span className="h-px flex-1 bg-zv-line" />
        </div>

        <div className="space-y-3.5">
          {replies.map((reply) => {
            const replyAuthor = resolveAuthorPresentation(reply, bots);
            return (
              <article key={reply.id} className="flex items-start gap-2.5">
                <ConversationAvatar
                  kind={replyAuthor.isAgent ? 'agent' : 'person'}
                  name={replyAuthor.displayName}
                  size={28}
                  bot={replyAuthor.bot}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12.5px] font-semibold text-zv-primary">
                      {replyAuthor.displayName}
                    </span>
                    {replyAuthor.isAgent && replyAuthor.modelLabel ? (
                      <span className="rounded-md border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[9.5px] font-normal text-zv-muted">
                        {replyAuthor.modelLabel}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-[13px] leading-[1.55] text-zv-primary">
                    <MarkdownRenderer
                      content={reply.body}
                      attachments={extractMessageAttachments(reply.metadata)}
                      widgetIds={extractMessageWidgets(reply.metadata)}
                      onOpenLightbox={openMediaLightbox}
                      onOpenInFiles={openFileInSidePanel}
                      onOpenFileExternal={openFileExternally}
                      onOpenUrl={openUrlInEmbeddedBrowser}
                      onOpenExternalUrl={openUrlExternally}
                      onOpenSources={openSourcesInRightRail}
                      resolveFaviconUrl={resolveFaviconDataUrl}
                      onWidgetIntent={(prompt) => void onReply(prompt)}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {error || submitError ? (
        <div
          role="alert"
          data-testid="thread-panel-error"
          className="mx-4 mb-2 rounded-lg bg-zv-danger-soft px-3 py-1.5 text-xs text-zv-danger"
        >
          {error ?? submitError}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="shrink-0 px-3 pb-3 pt-1">
        <div className="flex items-end gap-1.5 rounded-[20px] border border-zv-line bg-zv-surface px-3 py-1.5 shadow-zv-sm transition-colors focus-within:border-zv-line-strong">
          <textarea
            rows={1}
            value={draft}
            disabled={sending}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit(e as unknown as React.FormEvent);
              }
            }}
            placeholder={t('conversations.replyInThread')}
            aria-label={t('conversations.replyInThread')}
            className="min-w-0 max-h-28 flex-1 resize-none bg-transparent py-1 text-[13px] leading-snug text-zv-primary placeholder:text-zv-muted focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            aria-label={t('conversations.send')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zv-primary text-zv-canvas transition-all hover:opacity-90 active:scale-95 disabled:opacity-35 cursor-pointer"
          >
            <Icon name="chrome.arrow-up" size={13} />
            <span className="sr-only">{t('conversations.send')}</span>
          </button>
        </div>
      </form>
    </aside>
  );
};
