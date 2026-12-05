import React, { useState, useRef, useEffect } from 'react';
import {
  IconAt,
  IconHash,
  IconLayoutList,
  IconLock,
  IconPin,
  IconSearch,
  IconSettings,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import type { Channel, Message, MessageId } from '@zavorth/gateway-client-core';
import { ConversationAvatar, resolveAuthorPresentation } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';
import { HumanWaitIndicator } from './HumanWaitIndicator';

export type ChatLookMode = 'comfortable' | 'compact' | 'bubbles';

export interface MentionInboxItem {
  readonly id: string;
  readonly conversationId: string;
  readonly messageId: MessageId;
  readonly authorId: string;
  readonly read: boolean;
  readonly createdAt: number;
}

export interface ConversationHeaderProps {
  readonly channel: Channel;
  readonly dmBot?: BotSummary;
  readonly bots: readonly BotSummary[];
  readonly pendingApprovalCount: number;
  readonly pinnedMessages: readonly Message[];
  readonly mentions?: readonly MentionInboxItem[];
  readonly searchQuery: string;
  readonly searchMatchCount: number;
  readonly memberCount?: number;
  readonly showContextPanel?: boolean;
  readonly lookMode?: ChatLookMode;
  readonly onChangeLookMode?: (mode: ChatLookMode) => void;
  readonly onSearchChange: (value: string) => void;
  readonly onJumpToMessage?: (messageId: MessageId) => void;
  readonly onMarkMentionRead?: (notificationId: string) => void;
  readonly onToggleContextPanel?: () => void;
  readonly onOpenSettings?: () => void;
}

export const ConversationHeader: React.FC<ConversationHeaderProps> = ({
  channel,
  dmBot,
  bots,
  pendingApprovalCount,
  pinnedMessages,
  mentions = [],
  searchQuery,
  searchMatchCount,
  memberCount = 0,
  showContextPanel = true,
  lookMode = 'comfortable',
  onChangeLookMode,
  onSearchChange,
  onJumpToMessage,
  onMarkMentionRead,
  onToggleContextPanel,
  onOpenSettings,
}) => {
  const t = useConversationText();
  const [pinsOpen, setPinsOpen] = useState(false);
  const [mentionsOpen, setMentionsOpen] = useState(false);
  const [lookOpen, setLookOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pinsRef = useRef<HTMLDivElement>(null);
  const mentionsRef = useRef<HTMLDivElement>(null);
  const lookRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const unreadMentions = mentions.filter((m) => !m.read);

  useEffect(() => {
    if (!pinsOpen && !mentionsOpen && !lookOpen) return;
    const onPointerDown = (e: MouseEvent): void => {
      if (pinsOpen && pinsRef.current && !pinsRef.current.contains(e.target as Node)) {
        setPinsOpen(false);
      }
      if (mentionsOpen && mentionsRef.current && !mentionsRef.current.contains(e.target as Node)) {
        setMentionsOpen(false);
      }
      if (lookOpen && lookRef.current && !lookRef.current.contains(e.target as Node)) {
        setLookOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [pinsOpen, mentionsOpen, lookOpen]);

  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const lookOptions: readonly { readonly id: ChatLookMode; readonly label: string }[] = [
    { id: 'comfortable', label: isPt ? 'Confortável' : 'Comfortable' },
    { id: 'compact', label: isPt ? 'Compacto' : 'Compact' },
    { id: 'bubbles', label: isPt ? 'Bolhas' : 'Bubbles' },
  ];

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  const isPrivate = channel.visibility === 'private';

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-zv-line bg-zv-canvas px-5">
      <div className="flex min-w-0 items-center gap-2">
        {channel.kind === 'dm' ? (
          <ConversationAvatar
            kind={channel.sessionId || dmBot ? 'agent' : 'person'}
            name={dmBot?.name ?? channel.name}
            size={24}
            bot={dmBot}
          />
        ) : isPrivate ? (
          <IconLock size={15} stroke={1.8} className="shrink-0 text-zv-muted" aria-hidden="true" />
        ) : (
          <IconHash size={16} stroke={1.8} className="shrink-0 text-zv-muted" aria-hidden="true" />
        )}

        <h1 className="truncate text-[14px] font-semibold tracking-tight text-zv-primary">
          {channel.kind === 'channel' ? (
            <>
              <span className="sr-only">{'# '}</span>
              {channel.name}
            </>
          ) : (
            dmBot?.name ?? channel.name
          )}
        </h1>

        {channel.kind === 'dm' && dmBot?.modelPreference ? (
          <span className="shrink-0 rounded-md border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[10px] font-normal text-zv-muted">
            {dmBot.modelPreference}
          </span>
        ) : null}

        {channel.topic ? (
          <p className="hidden truncate border-l border-zv-line pl-2.5 text-xs text-zv-muted md:block">
            {channel.topic}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <HumanWaitIndicator pendingCount={pendingApprovalCount} />

        {searchOpen ? (
          <div className="flex items-center gap-1 rounded-lg border border-zv-line bg-zv-surface px-2 py-1 text-xs transition-all motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">
            <IconSearch size={13} stroke={1.7} className="shrink-0 text-zv-muted" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  onSearchChange('');
                  setSearchOpen(false);
                }
              }}
              placeholder={t('conversations.composerPlaceholder')}
              aria-label="Filter messages"
              className="w-36 bg-transparent text-xs text-zv-primary placeholder:text-zv-muted focus:outline-none"
            />
            {searchQuery.trim() ? (
              <span className="tabular-nums text-[10.5px] text-zv-muted">{searchMatchCount}</span>
            ) : null}
            <button
              type="button"
              onClick={() => {
                onSearchChange('');
                setSearchOpen(false);
              }}
              aria-label="Close search"
              className="rounded p-0.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
            >
              <IconX size={12} stroke={1.8} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Filter messages"
            title="Filter messages"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconSearch size={15} stroke={1.6} />
          </button>
        )}

        <div className="relative" ref={mentionsRef}>
          <button
            type="button"
            onClick={() => {
              setMentionsOpen((open) => !open);
              setPinsOpen(false);
            }}
            aria-expanded={mentionsOpen}
            aria-label={t('conversations.mention')}
            title={t('conversations.mention')}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs transition-colors ${
              mentionsOpen
                ? 'bg-zv-hover text-zv-primary'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconAt size={14.5} stroke={1.7} />
            {unreadMentions.length > 0 ? (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-zv-sunken px-1 text-[10px] font-semibold tabular-nums text-zv-primary">
                {unreadMentions.length}
              </span>
            ) : null}
          </button>

          {mentionsOpen ? (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-zv-line bg-zv-canvas p-2 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150">
              <div className="flex items-center justify-between border-b border-zv-line px-2 pb-1.5 pt-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                  @{t('conversations.mention')} ({unreadMentions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setMentionsOpen(false)}
                  className="rounded p-0.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                >
                  <IconX size={13} />
                </button>
              </div>
              {mentions.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-zv-muted">{t('conversations.empty')}</p>
              ) : (
                <ul className="mt-1.5 max-h-64 space-y-1 overflow-y-auto">
                  {mentions.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onMarkMentionRead?.(item.id);
                          onJumpToMessage?.(item.messageId);
                          setMentionsOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg p-2 text-left text-xs transition-colors hover:bg-zv-hover/70 ${
                          item.read ? 'text-zv-muted' : 'bg-zv-surface/60 font-medium text-zv-primary'
                        }`}
                      >
                        <span className="truncate">@{item.authorId}</span>
                        {!item.read ? (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-zv-primary" aria-hidden="true" />
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </div>

        <div className="relative" ref={pinsRef}>
          <button
            type="button"
            onClick={() => setPinsOpen((open) => !open)}
            aria-expanded={pinsOpen}
            aria-label={t('conversations.pinned')}
            title={t('conversations.pinned')}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs transition-colors ${
              pinsOpen
                ? 'bg-zv-hover text-zv-primary'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconPin size={14.5} stroke={1.6} />
            {pinnedMessages.length > 0 ? (
              <span className="tabular-nums text-[11px] font-medium">{pinnedMessages.length}</span>
            ) : null}
          </button>

          {pinsOpen ? (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-zv-line bg-zv-canvas p-2 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150">
              <div className="flex items-center justify-between border-b border-zv-line px-2 pb-1.5 pt-0.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
                  {t('conversations.pinned')} ({pinnedMessages.length})
                </span>
                <button
                  type="button"
                  onClick={() => setPinsOpen(false)}
                  className="rounded p-0.5 text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                >
                  <IconX size={13} />
                </button>
              </div>
              {pinnedMessages.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-zv-muted">{t('conversations.empty')}</p>
              ) : (
                <ul className="mt-1.5 max-h-64 space-y-1 overflow-y-auto">
                  {pinnedMessages.map((msg) => {
                    const author = resolveAuthorPresentation(msg, bots);
                    return (
                      <li key={msg.id}>
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToMessage?.(msg.id);
                            setPinsOpen(false);
                          }}
                          className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-zv-hover/70"
                        >
                          <ConversationAvatar
                            kind={author.isAgent ? 'agent' : 'person'}
                            name={author.displayName}
                            size={24}
                            bot={author.bot}
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-zv-primary">
                              {author.displayName}
                            </div>
                            <p className="mt-0.5 line-clamp-2 text-xs text-zv-secondary">{msg.body}</p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : null}
        </div>

        {onChangeLookMode ? (
          <div className="relative" ref={lookRef}>
            <button
              type="button"
              onClick={() => {
                setLookOpen((open) => !open);
                setPinsOpen(false);
                setMentionsOpen(false);
              }}
              aria-expanded={lookOpen}
              aria-label={isPt ? 'Estilo da conversa' : 'Chat density'}
              title={isPt ? 'Estilo da conversa' : 'Chat density'}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                lookOpen
                  ? 'bg-zv-hover text-zv-primary'
                  : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
              }`}
            >
              <IconLayoutList size={14.5} stroke={1.6} />
            </button>
            {lookOpen ? (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-36 rounded-xl border border-zv-line bg-zv-canvas p-1 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100">
                {lookOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeLookMode(opt.id);
                      setLookOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                      lookMode === opt.id
                        ? 'bg-zv-hover font-medium text-zv-primary'
                        : 'text-zv-secondary hover:bg-zv-hover/60 hover:text-zv-primary'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {lookMode === opt.id ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-zv-accent" aria-hidden="true" />
                    ) : null}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {onOpenSettings ? (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Channel settings"
            title="Channel settings"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
          >
            <IconSettings size={14.5} stroke={1.6} />
          </button>
        ) : null}

        {onToggleContextPanel ? (
          <button
            type="button"
            onClick={onToggleContextPanel}
            aria-pressed={showContextPanel}
            aria-label={t('conversations.members')}
            title={t('conversations.accessContext')}
            className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs transition-colors ${
              showContextPanel
                ? 'bg-zv-hover/80 text-zv-primary'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconUsers size={14.5} stroke={1.6} />
            {memberCount > 0 ? (
              <span className="tabular-nums text-[11px] font-medium">{memberCount}</span>
            ) : null}
          </button>
        ) : null}
      </div>
    </header>
  );
};
