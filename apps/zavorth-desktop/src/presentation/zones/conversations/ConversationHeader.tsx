import React, { useState, useRef, useEffect } from 'react';
import {
  IconAt,
  IconDots,
  IconFolder,
  IconTable,
  IconHash,
  IconLayoutGrid,
  IconListDetails,
  IconLock,
  IconMessage,
  IconMessageCircleQuestion,
  IconPin,
  IconSearch,
  IconSettings,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import type { BotSummary } from '@zavorth/ui';
import type { Channel, ChannelViewMode, Message, MessageId } from '@zavorth/gateway-client-core';
import { openBotInspector } from '@/core/session/SessionBus';
import { renderCustomGlyph } from './CategorySettingsDialog';
import { ConversationAvatar, resolveAuthorPresentation } from './ConversationAvatar';
import { useConversationText } from './conversationsI18n';
import { HumanWaitIndicator } from './HumanWaitIndicator';
import {
  AgoraPopoverButton,
  FederationPeersButton,
  LanShareButton,
} from './SalasExtrasPopovers';

export type ChatLookMode = 'comfortable' | 'compact' | 'bubbles';
export type ActiveRoomViewMode = ChannelViewMode | 'tables' | 'files';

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
  readonly viewMode?: ActiveRoomViewMode;
  readonly onChangeViewMode?: (mode: ActiveRoomViewMode) => void;
  readonly lookMode?: ChatLookMode;
  readonly onChangeLookMode?: (mode: ChatLookMode) => void;
  readonly onSearchChange: (value: string) => void;
  readonly onJumpToMessage?: (messageId: MessageId) => void;
  readonly onJumpToApproval?: () => void;
  readonly onMarkMentionRead?: (notificationId: string) => void;
  readonly onToggleContextPanel?: () => void;
  readonly sideQuestionsOpen?: boolean;
  readonly onToggleSideQuestions?: () => void;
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
  viewMode = 'stream',
  onChangeViewMode,
  lookMode = 'comfortable',
  onChangeLookMode,
  onSearchChange,
  onJumpToMessage,
  onJumpToApproval,
  onMarkMentionRead,
  onToggleContextPanel,
  sideQuestionsOpen = false,
  onToggleSideQuestions,
  onOpenSettings,
}) => {
  const t = useConversationText();
  const [pinsOpen, setPinsOpen] = useState(false);
  const [mentionsOpen, setMentionsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pinsRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const unreadMentions = mentions.filter((m) => !m.read);

  useEffect(() => {
    if (!pinsOpen && !moreOpen) return;
    const onPointerDown = (e: MouseEvent): void => {
      if (pinsOpen && pinsRef.current && !pinsRef.current.contains(e.target as Node)) {
        setPinsOpen(false);
      }
      if (moreOpen && moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
        setMentionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [pinsOpen, moreOpen]);

  const uiT = useTranslator();
  const isPrivate = channel.visibility === 'private';

  const lookOptions: readonly { readonly id: ChatLookMode; readonly label: string }[] = [
    { id: 'comfortable', label: uiT('conversations.ui.lookComfortable') },
    { id: 'compact', label: uiT('conversations.ui.lookCompact') },
    { id: 'bubbles', label: uiT('conversations.ui.lookBubbles') },
  ];

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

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
        ) : channel.icon ? (
          renderCustomGlyph(channel.icon, 16, channel.color, 'hash')
        ) : isPrivate ? (
          <IconLock size={15} stroke={1.8} className="shrink-0 text-zv-muted" style={channel.color ? { color: channel.color } : undefined} aria-hidden="true" />
        ) : (
          <IconHash size={16} stroke={1.8} className="shrink-0 text-zv-muted" style={channel.color ? { color: channel.color } : undefined} aria-hidden="true" />
        )}

        <h1 className="shrink-0 truncate text-[14px] font-semibold tracking-tight text-zv-primary">
          {channel.kind === 'channel' ? (
            <>
              <span className="sr-only">{'# '}</span>
              {channel.name}
            </>
          ) : (
            dmBot?.name ?? channel.name
          )}
        </h1>

        {channel.kind === 'dm' && dmBot ? (
          <button
            type="button"
            data-testid="conversation-header-inspect-bot"
            onClick={() => openBotInspector(dmBot.id)}
            className="shrink-0 rounded-md border border-zv-line/80 bg-zv-surface px-2 py-0.5 text-[11px] font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {uiT('bots.inspector.open')}
          </button>
        ) : null}

        {channel.kind === 'dm' && dmBot?.modelPreference ? (
          <span className="shrink-0 rounded-md border border-zv-line/80 bg-zv-surface px-1.5 py-[1px] font-mono text-[10px] font-normal text-zv-muted">
            {dmBot.modelPreference}
          </span>
        ) : null}

        {channel.topic ? (
          <p className="hidden truncate border-l border-zv-line pl-2.5 text-xs text-zv-muted xl:block">
            {channel.topic}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {channel.kind === 'channel' && onChangeViewMode ? (
          <div
            role="tablist"
            aria-label={uiT('conversations.ui.channel_view_mode')}
            data-testid="channel-view-switcher"
            className="mr-1 hidden items-center rounded-lg border border-zv-line/80 bg-zv-surface/70 p-0.5 sm:inline-flex"
          >
            {(
              [
                { id: 'stream', label: uiT('conversations.ui.stream'), Icon: IconMessage },
                { id: 'gallery', label: uiT('conversations.ui.gallery'), Icon: IconLayoutGrid },
                { id: 'topics', label: uiT('conversations.ui.topics'), Icon: IconListDetails },
                { id: 'tables', label: uiT('rooms.tables.tab'), Icon: IconTable },
                { id: 'files', label: uiT('rooms.files.tab'), Icon: IconFolder },
              ] as const
            ).map(({ id, label, Icon: ViewIcon }) => {
              const active = viewMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`channel-view-${id}`}
                  onClick={() => onChangeViewMode(id)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-all ${
                    active
                      ? 'bg-zv-canvas text-zv-primary shadow-xs ring-1 ring-zv-line/70'
                      : 'text-zv-muted hover:text-zv-primary'
                  }`}
                >
                  <ViewIcon size={12.5} stroke={1.8} aria-hidden="true" />
                  <span className="hidden lg:inline">{label}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {channel.kind === 'channel' ? (
          <div className="hidden items-center gap-1 md:inline-flex">
            <AgoraPopoverButton />
            <FederationPeersButton roomId={channel.id} />
            <LanShareButton roomId={channel.id} roomTitle={channel.name} />
          </div>
        ) : null}

        {onToggleSideQuestions ? (
          <button
            type="button"
            onClick={onToggleSideQuestions}
            aria-pressed={sideQuestionsOpen}
            data-testid="conversation-side-questions-pill"
            className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors cursor-pointer ${
              sideQuestionsOpen
                ? 'border-zv-line-accent bg-zv-accent-soft/70 text-zv-accent'
                : 'border-zv-line bg-zv-surface/80 text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconMessageCircleQuestion size={13.5} stroke={1.8} aria-hidden="true" />
            <span>
              {(typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt')
                ? 'Perguntas'
                : 'Questions'}
            </span>
          </button>
        ) : null}

        {pendingApprovalCount > 0 && onJumpToApproval ? (
          <button
            type="button"
            onClick={onJumpToApproval}
            className="rounded-lg px-1.5 py-1 transition-colors hover:bg-zv-hover"
          >
            <HumanWaitIndicator pendingCount={pendingApprovalCount} />
          </button>
        ) : (
          <HumanWaitIndicator pendingCount={pendingApprovalCount} />
        )}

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
              aria-label={uiT('chat.search.close')}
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

        <div className="relative" ref={moreRef}>
          <button
            type="button"
            onClick={() => {
              setMoreOpen((open) => !open);
              setPinsOpen(false);
            }}
            aria-expanded={moreOpen}
            aria-label={uiT('sidebar.moreActions')}
            title={uiT('sidebar.moreActions')}
            className={`relative inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
              moreOpen
                ? 'bg-zv-hover text-zv-primary'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconDots size={15} stroke={1.7} />
            {unreadMentions.length > 0 ? (
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-zv-accent" aria-hidden="true" />
            ) : null}
          </button>

          {moreOpen ? (
            <div className="absolute right-0 top-full z-40 mt-1.5 w-60 rounded-xl border border-zv-line bg-zv-canvas p-1.5 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-100">
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenSettings();
                  }}
                  aria-label={uiT('conversations.ui.channelSettings')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-zv-primary transition-colors hover:bg-zv-hover"
                >
                  <IconSettings size={14} stroke={1.6} className="text-zv-muted" />
                  <span>{uiT('conversations.ui.channelSettings')}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => setMentionsOpen((open) => !open)}
                aria-label={t('conversations.mention')}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-zv-primary transition-colors hover:bg-zv-hover"
              >
                <span className="flex items-center gap-2">
                  <IconAt size={14} stroke={1.6} className="text-zv-muted" />
                  <span>@{t('conversations.mention')}</span>
                </span>
                {unreadMentions.length > 0 ? (
                  <span className="tabular-nums text-[11px] font-semibold text-zv-accent">
                    {unreadMentions.length}
                  </span>
                ) : null}
              </button>

              {mentionsOpen ? (
                <div className="my-1 rounded-lg border border-zv-line/80 bg-zv-surface/50 p-1.5">
                  {mentions.length === 0 ? (
                    <p className="px-1.5 py-2 text-center text-[11px] text-zv-muted">{t('conversations.empty')}</p>
                  ) : (
                    <ul className="max-h-40 space-y-0.5 overflow-y-auto">
                      {mentions.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onMarkMentionRead?.(item.id);
                              onJumpToMessage?.(item.messageId);
                              setMentionsOpen(false);
                              setMoreOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-zv-hover ${
                              item.read ? 'text-zv-muted' : 'font-medium text-zv-primary'
                            }`}
                          >
                            <span className="truncate">@{item.authorId}</span>
                            {!item.read ? (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-zv-accent" aria-hidden="true" />
                            ) : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}

              {onChangeLookMode ? (
                <div className="mt-1 border-t border-zv-line/70 pt-1.5">
                  <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-zv-muted">
                    Density
                  </div>
                  <div className="grid grid-cols-3 gap-1 px-1">
                    {lookOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          onChangeLookMode(opt.id);
                          setMoreOpen(false);
                        }}
                        className={`rounded-md px-1.5 py-1 text-center text-[11px] transition-colors ${
                          lookMode === opt.id
                            ? 'bg-zv-hover font-medium text-zv-primary'
                            : 'text-zv-secondary hover:bg-zv-hover/60 hover:text-zv-primary'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
};
