import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator } from '@zavorth/ui';
import { IconChevronDown, IconCornerDownRight, IconHash, IconLock, IconSearch, IconStar, IconStarFilled } from '@tabler/icons-react';
import type { Channel, ConversationId, MessageId, PresenceStatus } from '@zavorth/gateway-client-core';
import { botsStore } from '@/core/session/SessionBus';
import { ConversationAvatar } from './ConversationAvatar';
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
  const bots = useStore(botsStore);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [channelsCollapsed, setChannelsCollapsed] = useState(false);
  const [dmsCollapsed, setDmsCollapsed] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<ReadonlySet<string>>(() => {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('zavorth:favorite-channels') : null;
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });

  const toggleFavorite = (id: string): void => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem('zavorth:favorite-channels', JSON.stringify(Array.from(next)));
      } catch {
        // Ignore storage quota issues in restricted environments.
      }
      return next;
    });
  };
  const [channelName, setChannelName] = useState('');
  const [channelTopic, setChannelTopic] = useState('');
  const [channelVisibility, setChannelVisibility] = useState<'public' | 'private' | 'role_restricted'>('public');
  const [creatingDm, setCreatingDm] = useState(false);
  const [dmType, setDmType] = useState<'agent' | 'person'>('agent');
  const [dmTarget, setDmTarget] = useState('');
  const [busyCreate, setBusyCreate] = useState(false);

  const normalizedFilter = filterQuery.trim().toLowerCase();
  const matchesFilter = (c: Channel): boolean =>
    !normalizedFilter || c.name.toLowerCase().includes(normalizedFilter);
  const groupChannels = channels
    .filter((c) => c.kind === 'channel' && matchesFilter(c))
    .sort((a, b) => Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id)));
  const dms = channels.filter((c) => c.kind === 'dm' && matchesFilter(c));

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
    <>
      <nav
        aria-label={t('conversations.navLabel')}
        data-testid="conversation-list"
        className="flex h-full w-60 shrink-0 flex-col border-r border-zv-line bg-zv-surface/40 px-2.5 py-3 text-zv-secondary"
      >
        {channels.length >= 3 ? (
          <div className="mb-3 px-1">
            <div className="flex items-center gap-1.5 rounded-lg border border-zv-line/80 bg-zv-canvas px-2 py-1 text-xs focus-within:border-zv-line-strong">
              <IconSearch size={12.5} stroke={1.7} className="shrink-0 text-zv-muted" aria-hidden="true" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setFilterQuery('');
                }}
                placeholder={uiT('common.search')}
                aria-label={uiT('common.search')}
                className="min-w-0 flex-1 bg-transparent text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
              />
            </div>
          </div>
        ) : null}

        <div className="mb-5">
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => setChannelsCollapsed((c) => !c)}
              aria-expanded={!channelsCollapsed}
              className="group flex items-center gap-1 rounded px-0.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-zv-muted transition-colors hover:text-zv-primary"
            >
              <IconChevronDown
                size={12}
                stroke={2}
                className={`transition-transform duration-150 ${channelsCollapsed ? '-rotate-90' : ''}`}
                aria-hidden="true"
              />
              <h2>{t('conversations.channels')}</h2>
            </button>
            {onCreateChannel ? (
              <button
                type="button"
                data-testid="new-channel-button"
                aria-label={`${uiT('action.add')} ${t('conversations.channels')}`}
                onClick={() => {
                  setCreatingChannel(true);
                  setCreatingDm(false);
                }}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                <Icon name="chrome.plus" size={13} />
              </button>
            ) : null}
          </div>

          {!channelsCollapsed ? (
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
                    className={`group flex h-8 w-full items-center justify-between rounded-lg px-2.5 text-left text-[13px] transition-all ${
                      active
                        ? 'bg-zv-raised font-medium text-zv-primary shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-zv-line/70'
                        : unread > 0
                          ? 'font-medium text-zv-primary hover:bg-zv-hover/70'
                          : 'text-zv-secondary hover:bg-zv-hover/70 hover:text-zv-primary'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2 truncate">
                      {isPrivate ? (
                        <>
                          <IconLock size={13} stroke={1.7} className="shrink-0 text-zv-muted" aria-hidden="true" />
                          <span className="sr-only">{'# '}</span>
                        </>
                      ) : (
                        <>
                          <IconHash size={13.5} stroke={1.7} className="shrink-0 text-zv-muted/80" aria-hidden="true" />
                          <span className="sr-only">{'# '}</span>
                        </>
                      )}
                      <span className="truncate">{channel.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={favoriteIds.has(channel.id) ? 'Unfavorite channel' : 'Favorite channel'}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(channel.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleFavorite(channel.id);
                          }
                        }}
                        className={`inline-flex h-5 w-5 items-center justify-center rounded transition-opacity ${
                          favoriteIds.has(channel.id)
                            ? 'text-amber-500 opacity-100'
                            : 'text-zv-muted opacity-0 hover:text-zv-primary group-hover:opacity-100'
                        }`}
                      >
                        {favoriteIds.has(channel.id) ? (
                          <IconStarFilled size={11.5} />
                        ) : (
                          <IconStar size={11.5} stroke={1.7} />
                        )}
                      </span>
                      <UnreadCounter count={unread} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          ) : null}
        </div>

        <div className="mb-5">
          <div className="mb-1.5 flex items-center justify-between px-1.5">
            <button
              type="button"
              onClick={() => setDmsCollapsed((c) => !c)}
              aria-expanded={!dmsCollapsed}
              className="group flex items-center gap-1 rounded px-0.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-zv-muted transition-colors hover:text-zv-primary"
            >
              <IconChevronDown
                size={12}
                stroke={2}
                className={`transition-transform duration-150 ${dmsCollapsed ? '-rotate-90' : ''}`}
                aria-hidden="true"
              />
              <h2>{t('conversations.directMessages')}</h2>
            </button>
            {onCreateDm ? (
              <button
                type="button"
                data-testid="new-dm-button"
                aria-label={`${uiT('action.add')} ${t('conversations.directMessages')}`}
                onClick={() => {
                  setCreatingDm(true);
                  setCreatingChannel(false);
                }}
                className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                <Icon name="chrome.plus" size={13} />
              </button>
            ) : null}
          </div>

          {!dmsCollapsed ? (
          <ul className="space-y-0.5">
            {dms.map((dm) => {
              const active = dm.id === selectedConversationId;
              const unread = unreadByConversation.get(dm.id) ?? 0;
              const subjectKey = dm.sessionId ? `agent:${dm.sessionId}` : `person:${dm.id}`;
              const status = presenceBySubject.get(subjectKey) ?? 'offline';
              const dmBot = bots.find(
                (b) =>
                  (dm.sessionId && b.id === dm.sessionId) ||
                  b.name.toLowerCase() === dm.name.toLowerCase(),
              );
              const displayName = dmBot?.name ?? dm.name;
              const isAgentDm = Boolean(dm.sessionId || dmBot);
              return (
                <li key={dm.id}>
                  <button
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelectConversation(dm)}
                    className={`flex h-9 w-full items-center justify-between rounded-lg px-2 text-left text-[13px] transition-all ${
                      active
                        ? 'bg-zv-raised font-medium text-zv-primary shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-zv-line/70'
                        : unread > 0
                          ? 'font-medium text-zv-primary hover:bg-zv-hover/70'
                          : 'text-zv-secondary hover:bg-zv-hover/70 hover:text-zv-primary'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <ConversationAvatar
                        kind={isAgentDm ? 'agent' : 'person'}
                        name={displayName}
                        size={24}
                        bot={dmBot}
                      />
                      <span className="truncate">{displayName}</span>
                      <PresenceBadge status={status} />
                    </span>
                    <UnreadCounter count={unread} />
                  </button>
                </li>
              );
            })}
          </ul>
          ) : null}
        </div>

        {followedThreads.length > 0 ? (
          <div>
            <h2 className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
              {t('conversations.followedThreads')}
            </h2>
            <ul className="space-y-0.5">
              {followedThreads.map((thread) => (
                <li key={`${thread.conversationId}:${thread.threadId}`}>
                  <button
                    type="button"
                    onClick={() => onSelectThread?.(thread.conversationId, thread.threadId)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <IconCornerDownRight size={13} stroke={1.7} className="shrink-0 text-zv-muted" aria-hidden="true" />
                      <span className="truncate">{thread.title}</span>
                    </span>
                    <UnreadCounter count={thread.unreadCount} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </nav>

      {creatingChannel ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCreatingChannel(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={t('conversations.channels')}
            data-testid="new-channel-form"
            onSubmit={(e) => void submitChannel(e)}
            className="w-full max-w-md rounded-2xl border border-zv-line bg-zv-canvas p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-zv-primary">
                {(typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt')
                  ? 'Nova sala'
                  : 'New channel'}
              </h3>
              <button
                type="button"
                aria-label={uiT('action.cancel')}
                onClick={() => setCreatingChannel(false)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
              >
                <Icon name="chrome.x" size={14} />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label
                  htmlFor="zv-new-channel-name"
                  className="mb-1.5 block text-xs font-medium text-zv-secondary"
                >
                  {(typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt')
                    ? 'Nome'
                    : 'Name'}
                </label>
                <div className="flex items-center rounded-xl border border-zv-line bg-zv-surface px-3 py-2 transition-shadow focus-within:border-zv-line-strong focus-within:ring-2 focus-within:ring-zv-primary/10">
                  <span className="mr-1.5 text-sm font-medium text-zv-muted">#</span>
                  <input
                    id="zv-new-channel-name"
                    type="text"
                    autoFocus
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="releases-v2"
                    data-testid="new-channel-name-input"
                    className="w-full bg-transparent text-[13.5px] text-zv-primary placeholder:text-zv-muted focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="zv-new-channel-topic"
                  className="mb-1.5 block text-xs font-medium text-zv-secondary"
                >
                  {(typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt')
                    ? 'Tópico (opcional)'
                    : 'Topic (optional)'}
                </label>
                <input
                  id="zv-new-channel-topic"
                  type="text"
                  value={channelTopic}
                  onChange={(e) => setChannelTopic(e.target.value)}
                  placeholder={
                    (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt')
                      ? 'Coordenação de releases, arquitetura, incidentes...'
                      : 'Release coordination, architecture, incidents...'
                  }
                  data-testid="new-channel-topic-input"
                  className="w-full rounded-xl border border-zv-line bg-zv-surface px-3 py-2 text-[13.5px] text-zv-primary placeholder:text-zv-muted transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
                />
              </div>

              <div>
                <div className="mb-1.5 text-xs font-medium text-zv-secondary">
                  {t('conversations.visibility')}
                </div>
                <div
                  role="radiogroup"
                  aria-label={t('conversations.visibility')}
                  className="grid grid-cols-3 gap-1.5 rounded-xl border border-zv-line bg-zv-surface p-1"
                >
                  {(['public', 'private', 'role_restricted'] as const).map((vis) => {
                    const selected = channelVisibility === vis;
                    const isPt = (typeof navigator !== 'undefined' ? navigator.language : '')
                      .toLowerCase()
                      .startsWith('pt');
                    const visLabel = isPt
                      ? vis === 'public'
                        ? 'Pública'
                        : vis === 'private'
                          ? 'Privada'
                          : 'Por cargo'
                      : vis === 'public'
                        ? 'Public'
                        : vis === 'private'
                          ? 'Private'
                          : 'Role-restricted';
                    return (
                      <button
                        key={vis}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setChannelVisibility(vis)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          selected
                            ? 'bg-zv-primary text-zv-canvas shadow-sm'
                            : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                        }`}
                      >
                        {visLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-zv-muted">
                  {(typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt')
                    ? channelVisibility === 'private'
                      ? 'Apenas pessoas e agentes convidados podem ver e responder.'
                      : channelVisibility === 'role_restricted'
                        ? 'Visível para convidados e cargos autorizados do workspace.'
                        : 'Todos os membros do workspace podem ler e participar.'
                    : channelVisibility === 'private'
                      ? 'Only invited people and agents can view and reply.'
                      : channelVisibility === 'role_restricted'
                        ? 'Visible to invited members and matching workspace roles.'
                        : 'Everyone in the workspace can read and participate.'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingChannel(false)}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
              >
                {uiT('action.cancel')}
              </button>
              <button
                type="submit"
                disabled={busyCreate || !channelName.trim()}
                data-testid="new-channel-submit"
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {uiT('action.add')}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {creatingDm ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCreatingDm(false);
          }}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label={t('conversations.directMessages')}
            data-testid="new-dm-form"
            onSubmit={(e) => void submitDm(e)}
            className="w-full max-w-md rounded-2xl border border-zv-line bg-zv-canvas p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-zv-primary">
                {t('conversations.directMessages')}
              </h3>
              <button
                type="button"
                aria-label={uiT('action.cancel')}
                onClick={() => setCreatingDm(false)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
              >
                <Icon name="chrome.x" size={14} />
              </button>
            </div>

            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zv-line bg-zv-surface p-1">
                {(['agent', 'person'] as const).map((kind) => {
                  const selected = dmType === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setDmType(kind)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'bg-zv-primary text-zv-canvas shadow-sm'
                          : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                      }`}
                    >
                      {kind === 'agent' ? t('conversations.authorAgent') : t('conversations.authorHuman')}
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                autoFocus
                value={dmTarget}
                onChange={(e) => setDmTarget(e.target.value)}
                placeholder={dmType === 'agent' ? 'kimi-3.1-pro' : 'nome-do-usuario'}
                aria-label="Participant"
                data-testid="new-dm-target-input"
                className="w-full rounded-xl border border-zv-line-strong bg-zv-surface px-3 py-2 text-[13.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-primary focus:outline-none"
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreatingDm(false)}
                className="rounded-xl px-3.5 py-2 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
              >
                {uiT('action.cancel')}
              </button>
              <button
                type="submit"
                disabled={busyCreate || !dmTarget.trim()}
                data-testid="new-dm-submit"
                className="rounded-xl bg-zv-primary px-4 py-2 text-xs font-semibold text-zv-canvas transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {uiT('action.add')}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
};
