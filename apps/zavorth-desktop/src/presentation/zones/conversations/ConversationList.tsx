import React, { useState } from 'react';
import { IconLock } from '@tabler/icons-react';
import { Icon, useTranslator } from '@zavorth/ui';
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

export interface CreateChannelInput {
  readonly name: string;
  readonly visibility: 'public' | 'private' | 'role_restricted';
  readonly topic?: string;
}

export interface CreateDmInput {
  readonly participantType: 'person' | 'agent';
  readonly participantId: string;
  readonly name?: string;
}

export interface ConversationListProps {
  readonly channels: readonly Channel[];
  readonly followedThreads?: readonly FollowedThreadSummary[];
  readonly selectedConversationId: ConversationId | null;
  readonly unreadByConversation?: ReadonlyMap<ConversationId, number>;
  readonly presenceBySubject?: ReadonlyMap<string, PresenceStatus>;
  readonly onSelectConversation: (channel: Channel) => void;
  readonly onSelectThread?: (conversationId: ConversationId, threadId: MessageId) => void;
  readonly onCreateChannel?: (input: CreateChannelInput) => Promise<void> | void;
  readonly onCreateDm?: (input: CreateDmInput) => Promise<void> | void;
}

export const ConversationList: React.FC<ConversationListProps> = ({
  channels,
  followedThreads = [],
  selectedConversationId,
  unreadByConversation = new Map(),
  presenceBySubject = new Map(),
  onSelectConversation,
  onSelectThread,
  onCreateChannel,
  onCreateDm,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [channelName, setChannelName] = useState('');
  const [channelTopic, setChannelTopic] = useState('');
  const [channelVisibility, setChannelVisibility] = useState<'public' | 'private' | 'role_restricted'>('public');
  const [creatingDm, setCreatingDm] = useState(false);
  const [dmType, setDmType] = useState<'agent' | 'person'>('agent');
  const [dmTarget, setDmTarget] = useState('');
  const [busyCreate, setBusyCreate] = useState(false);

  const groupChannels = channels.filter((c) => c.kind === 'channel');
  const dms = channels.filter((c) => c.kind === 'dm');

  const submitChannel = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = channelName.trim();
    if (!trimmed || !onCreateChannel || busyCreate) return;
    setBusyCreate(true);
    try {
      await onCreateChannel({
        name: trimmed,
        visibility: channelVisibility,
        ...(channelTopic.trim() ? { topic: channelTopic.trim() } : {}),
      });
      setChannelName('');
      setChannelTopic('');
      setChannelVisibility('public');
      setCreatingChannel(false);
    } finally {
      setBusyCreate(false);
    }
  };

  const submitDm = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmed = dmTarget.trim();
    if (!trimmed || !onCreateDm || busyCreate) return;
    setBusyCreate(true);
    try {
      await onCreateDm({
        participantType: dmType,
        participantId: trimmed,
        name: trimmed,
      });
      setDmTarget('');
      setCreatingDm(false);
    } finally {
      setBusyCreate(false);
    }
  };

  return (
    <nav
      aria-label={t('conversations.navLabel')}
      data-testid="conversation-list"
      className="flex h-full w-64 shrink-0 flex-col border-r border-zv-line bg-zv-surface p-2 text-zv-secondary"
    >
      <div className="mb-3">
        <div className="flex items-center justify-between px-2 py-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
            {t('conversations.channels')}
          </h2>
          {onCreateChannel ? (
            <button
              type="button"
              data-testid="new-channel-button"
              aria-label={`${uiT('action.add')} ${t('conversations.channels')}`}
              onClick={() => {
                setCreatingChannel((open) => !open);
                setCreatingDm(false);
              }}
              className="inline-flex h-5 w-5 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
            >
              <Icon name="chrome.plus" size={13} />
            </button>
          ) : null}
        </div>

        {creatingChannel ? (
          <form
            data-testid="new-channel-form"
            onSubmit={(e) => void submitChannel(e)}
            className="mb-2 space-y-1.5 rounded-lg border border-zv-line bg-zv-canvas p-2 text-xs"
          >
            <input
              type="text"
              value={channelName}
              onChange={(e) => setChannelName(e.target.value)}
              placeholder="# general"
              aria-label={t('conversations.channels')}
              data-testid="new-channel-name-input"
              className="w-full rounded border border-zv-line-strong bg-zv-surface px-2 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            <input
              type="text"
              value={channelTopic}
              onChange={(e) => setChannelTopic(e.target.value)}
              placeholder="Topic"
              aria-label="Topic"
              data-testid="new-channel-topic-input"
              className="w-full rounded border border-zv-line bg-zv-surface px-2 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            <select
              value={channelVisibility}
              onChange={(e) =>
                setChannelVisibility(e.target.value as 'public' | 'private' | 'role_restricted')
              }
              aria-label={t('conversations.visibility')}
              data-testid="new-channel-visibility-select"
              className="w-full rounded border border-zv-line bg-zv-surface px-2 py-1 text-xs text-zv-primary focus:outline-none"
            >
              <option value="public">public</option>
              <option value="private">private</option>
              <option value="role_restricted">role_restricted</option>
            </select>
            <div className="flex justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setCreatingChannel(false)}
                className="rounded px-2 py-1 text-[11px] text-zv-muted hover:bg-zv-hover"
              >
                {uiT('action.cancel')}
              </button>
              <button
                type="submit"
                disabled={busyCreate || !channelName.trim()}
                data-testid="new-channel-submit"
                className="rounded bg-zv-accent-solid px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50"
              >
                {uiT('action.add')}
              </button>
            </div>
          </form>
        ) : null}

        <ul className="space-y-0.5">
          {groupChannels.map((channel) => {
            const active = channel.id === selectedConversationId;
            const unread = unreadByConversation.get(channel.id) ?? 0;
            const isPrivate = channel.visibility === 'private';
            return (
              <li key={channel.id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectConversation(channel)}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    active ? 'bg-zv-accent-soft text-zv-primary font-medium' : 'hover:bg-zv-hover hover:text-zv-primary'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    {isPrivate ? (
                      <IconLock size={12} className="shrink-0 text-zv-muted" aria-hidden="true" />
                    ) : (
                      <span className="shrink-0 text-zv-muted">#</span>
                    )}
                    <span className="truncate">{channel.name}</span>
                  </span>
                  <UnreadCounter count={unread} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mb-3">
        <div className="flex items-center justify-between px-2 py-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
            {t('conversations.directMessages')}
          </h2>
          {onCreateDm ? (
            <button
              type="button"
              data-testid="new-dm-button"
              aria-label={`${uiT('action.add')} ${t('conversations.directMessages')}`}
              onClick={() => {
                setCreatingDm((open) => !open);
                setCreatingChannel(false);
              }}
              className="inline-flex h-5 w-5 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
            >
              <Icon name="chrome.plus" size={13} />
            </button>
          ) : null}
        </div>

        {creatingDm ? (
          <form
            data-testid="new-dm-form"
            onSubmit={(e) => void submitDm(e)}
            className="mb-2 space-y-1.5 rounded-lg border border-zv-line bg-zv-canvas p-2 text-xs"
          >
            <select
              value={dmType}
              onChange={(e) => setDmType(e.target.value as 'agent' | 'person')}
              aria-label={t('conversations.directMessages')}
              data-testid="new-dm-type-select"
              className="w-full rounded border border-zv-line bg-zv-surface px-2 py-1 text-xs text-zv-primary focus:outline-none"
            >
              <option value="agent">{t('conversations.authorAgent')}</option>
              <option value="person">{t('conversations.authorHuman')}</option>
            </select>
            <input
              type="text"
              value={dmTarget}
              onChange={(e) => setDmTarget(e.target.value)}
              placeholder="agent-id"
              aria-label="Participant"
              data-testid="new-dm-target-input"
              className="w-full rounded border border-zv-line-strong bg-zv-surface px-2 py-1 text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            <div className="flex justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setCreatingDm(false)}
                className="rounded px-2 py-1 text-[11px] text-zv-muted hover:bg-zv-hover"
              >
                {uiT('action.cancel')}
              </button>
              <button
                type="submit"
                disabled={busyCreate || !dmTarget.trim()}
                data-testid="new-dm-submit"
                className="rounded bg-zv-accent-solid px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50"
              >
                {uiT('action.add')}
              </button>
            </div>
          </form>
        ) : null}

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
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                    active ? 'bg-zv-accent-soft text-zv-primary font-medium' : 'hover:bg-zv-hover hover:text-zv-primary'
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
