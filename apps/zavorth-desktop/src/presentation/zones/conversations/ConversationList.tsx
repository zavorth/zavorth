import React from 'react';
import type { Channel, ConversationId, MessageId, PresenceStatus } from '@zavorth/gateway-client-core';
import { useConversationText } from './conversationsI18n';
import { PresenceBadge } from './PresenceBadge';
import { UnreadCounter } from './UnreadCounter';

export interface FollowedThreadSummary {
  readonly conversationId: ConversationId;
  readonly threadId: MessageId;
  readonly title: string;
  readonly unreadCount: number;
}

export interface ConversationListProps {
  readonly channels: readonly Channel[];
  readonly followedThreads?: readonly FollowedThreadSummary[];
  readonly selectedConversationId: ConversationId | null;
  readonly unreadByConversation?: ReadonlyMap<ConversationId, number>;
  readonly presenceBySubject?: ReadonlyMap<string, PresenceStatus>;
  readonly onSelectConversation: (channel: Channel) => void;
  readonly onSelectThread?: (conversationId: ConversationId, threadId: MessageId) => void;
}

export const ConversationList: React.FC<ConversationListProps> = ({
  channels,
  followedThreads = [],
  selectedConversationId,
  unreadByConversation = new Map(),
  presenceBySubject = new Map(),
  onSelectConversation,
  onSelectThread,
}) => {
  const t = useConversationText();
  const groupChannels = channels.filter((c) => c.kind === 'channel');
  const dms = channels.filter((c) => c.kind === 'dm');

  return (
    <nav
      aria-label={t('conversations.navLabel')}
      data-testid="conversation-list"
      className="flex h-full w-64 shrink-0 flex-col border-r border-zv-line bg-zv-surface p-2 text-zv-secondary"
    >
      <div className="mb-3">
        <h2 className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
          {t('conversations.channels')}
        </h2>
        <ul className="space-y-0.5">
          {groupChannels.map((channel) => {
            const active = channel.id === selectedConversationId;
            const unread = unreadByConversation.get(channel.id) ?? 0;
            return (
              <li key={channel.id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectConversation(channel)}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs ${
                    active ? 'bg-zv-accent-soft text-zv-primary font-medium' : 'hover:bg-zv-hover'
                  }`}
                >
                  <span className="truncate"># {channel.name}</span>
                  <UnreadCounter count={unread} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mb-3">
        <h2 className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
          {t('conversations.directMessages')}
        </h2>
        <ul className="space-y-0.5">
          {dms.map((dm) => {
            const active = dm.id === selectedConversationId;
            const unread = unreadByConversation.get(dm.id) ?? 0;
            const subjectKey = dm.sessionId ? `agent:${dm.sessionId}` : `person:${dm.id}`;
            const status = presenceBySubject.get(subjectKey) ?? 'offline';
            return (
              <li key={dm.id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectConversation(dm)}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs ${
                    active ? 'bg-zv-accent-soft text-zv-primary font-medium' : 'hover:bg-zv-hover'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <PresenceBadge status={status} />
                    <span className="truncate">{dm.name}</span>
                  </span>
                  <UnreadCounter count={unread} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {followedThreads.length > 0 ? (
        <div>
          <h2 className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
            {t('conversations.followedThreads')}
          </h2>
          <ul className="space-y-0.5">
            {followedThreads.map((thread) => (
              <li key={`${thread.conversationId}:${thread.threadId}`}>
                <button
                  type="button"
                  onClick={() => onSelectThread?.(thread.conversationId, thread.threadId)}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs hover:bg-zv-hover"
                >
                  <span className="truncate">{thread.title}</span>
                  <UnreadCounter count={thread.unreadCount} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </nav>
  );
};
