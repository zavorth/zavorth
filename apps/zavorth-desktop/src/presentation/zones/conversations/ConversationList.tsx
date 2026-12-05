import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { Icon, useTranslator } from '@zavorth/ui';
import {
  IconArchive,
  IconCheck,
  IconChevronDown,
  IconCornerDownRight,
  IconFolderPlus,
  IconHash,
  IconKey,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSettings,
  IconStar,
  IconStarFilled,
  IconUserPlus,
} from '@tabler/icons-react';
import type {
  Channel,
  ChannelViewMode,
  ConversationCategory,
  ConversationId,
  ConversationMemberRole,
  ConversationSpace,
  FederatedPeerPingResult,
  HostEndpointCandidate,
  HostTransportAdapterKind,
  MessageId,
  OrgId,
  PermissionFlag,
  PermissionOverride,
  PermissionScopeType,
  PermissionTargetType,
  PresenceStatus,
  SpaceInvite,
  SpaceInviteKind,
  SpaceMember,
} from '@zavorth/gateway-client-core';
import { botsStore } from '@/core/session/SessionBus';
import {
  reconnectRemoteSpaceClient,
  remoteSpaceStatusStore,
} from '@/core/conversation/RemoteSpaceConnectionService';
import {
  CategorySettingsDialog,
  IconColorPickerTrigger,
  renderCustomGlyph,
  type SaveCategoryInput,
} from './CategorySettingsDialog';
import { CreateSpaceModal, SpaceInviteDialog, SpaceSettingsModal } from './SpaceInviteDialog';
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
  readonly categoryId?: string | null;
  readonly icon?: string | null;
  readonly color?: string | null;
  readonly defaultView?: ChannelViewMode;
}

export interface CreateDmInput {
  readonly participantType: 'person' | 'agent';
  readonly participantId: string;
  readonly name?: string;
}

export interface ConversationListProps {
  readonly channels: readonly Channel[];
  readonly categories?: readonly ConversationCategory[];
  readonly spaces?: readonly ConversationSpace[];
  readonly activeSpaceId?: OrgId | null;
  readonly onSelectSpace?: (spaceId: OrgId) => void;
  readonly onCreateSpace?: (input: {
    readonly name: string;
    readonly description?: string;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
  }) => Promise<void>;
  readonly onUpdateSpace?: (params: {
    readonly spaceId: string;
    readonly name?: string;
    readonly description?: string | null;
    readonly icon?: string | null;
    readonly color?: string | null;
    readonly allowExternalZavorthPeers?: boolean;
    readonly transportAdapter?: HostTransportAdapterKind | null;
    readonly hostEndpoint?: string | null;
  }) => Promise<void>;
  readonly onLoadSpaceMembers?: (spaceId: string) => Promise<readonly SpaceMember[]>;
  readonly onLoadTransportEndpoints?: (spaceId: string) => Promise<readonly HostEndpointCandidate[]>;
  readonly onDeleteSpace?: (spaceId: string) => Promise<void>;
  readonly onUpdateSpaceMemberRole?: (params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
    readonly role: ConversationMemberRole;
  }) => Promise<SpaceMember | null>;
  readonly onRemoveSpaceMember?: (params: {
    readonly spaceId: string;
    readonly memberType: 'person' | 'zavorth_peer';
    readonly memberId: string;
  }) => Promise<boolean>;
  readonly onPingSpacePeer?: (params: {
    readonly spaceId: string;
    readonly memberId: string;
  }) => Promise<FederatedPeerPingResult | null>;
  readonly onLoadSpaceInvites?: (spaceId: string) => Promise<readonly SpaceInvite[]>;
  readonly onCreateSpaceInvite?: (params: {
    readonly spaceId: string;
    readonly kind: SpaceInviteKind;
    readonly role: ConversationMemberRole;
    readonly label?: string;
    readonly expiresInHours?: number | null;
  }) => Promise<SpaceInvite | null>;
  readonly onRevokeSpaceInvite?: (code: string) => Promise<void>;
  readonly onAcceptSpaceInvite?: (code: string) => Promise<void>;
  readonly followedThreads?: readonly FollowedThreadSummary[];
  readonly selectedConversationId: ConversationId | null;
  readonly unreadByConversation?: ReadonlyMap<ConversationId, number>;
  readonly presenceBySubject?: ReadonlyMap<string, PresenceStatus>;
  readonly onSelectConversation: (channel: Channel) => void;
  readonly onSelectThread?: (conversationId: ConversationId, threadId: MessageId) => void;
  readonly onCreateChannel?: (input: CreateChannelInput) => Promise<void> | void;
  readonly onCreateDm?: (input: CreateDmInput) => Promise<void> | void;
  readonly onCreateCategory?: (input: SaveCategoryInput) => Promise<void> | void;
  readonly onUpdateCategory?: (categoryId: string, input: SaveCategoryInput) => Promise<void> | void;
  readonly onDeleteCategory?: (categoryId: string) => Promise<void> | void;
  readonly onMoveChannelToCategory?: (channelId: ConversationId, categoryId: string | null) => Promise<void> | void;
  readonly onOpenQuickSwitcher?: () => void;
  readonly onLoadPermissions?: (scopeType: PermissionScopeType, scopeId: string) => Promise<readonly PermissionOverride[]>;
  readonly onSavePermission?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
    readonly allow: readonly PermissionFlag[];
    readonly deny: readonly PermissionFlag[];
  }) => Promise<void>;
  readonly onDeletePermission?: (params: {
    readonly scopeType: PermissionScopeType;
    readonly scopeId: string;
    readonly targetType: PermissionTargetType;
    readonly targetId: string;
  }) => Promise<void>;
}

export const ConversationList: React.FC<ConversationListProps> = ({
  channels,
  categories = [],
  spaces = [],
  activeSpaceId = null,
  onSelectSpace,
  onCreateSpace,
  onUpdateSpace,
  onLoadSpaceMembers,
  onLoadTransportEndpoints,
  onDeleteSpace,
  onUpdateSpaceMemberRole,
  onRemoveSpaceMember,
  onPingSpacePeer,
  onLoadSpaceInvites,
  onCreateSpaceInvite,
  onRevokeSpaceInvite,
  onAcceptSpaceInvite,
  followedThreads = [],
  selectedConversationId,
  unreadByConversation = new Map(),
  presenceBySubject = new Map(),
  onSelectConversation,
  onSelectThread,
  onCreateChannel,
  onCreateDm,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onMoveChannelToCategory,
  onOpenQuickSwitcher,
  onLoadPermissions,
  onSavePermission,
  onDeletePermission,
}) => {
  const t = useConversationText();
  const uiT = useTranslator();
  const isPt = (typeof navigator !== 'undefined' ? navigator.language : '').toLowerCase().startsWith('pt');
  const bots = useStore(botsStore);
  const remoteStatuses = useStore(remoteSpaceStatusStore);
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [spaceMenuOpen, setSpaceMenuOpen] = useState(false);
  const [createSpaceOpen, setCreateSpaceOpen] = useState(false);
  const [spaceSettingsOpen, setSpaceSettingsOpen] = useState(false);
  const [spaceRailCollapsed, setSpaceRailCollapsed] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem('zavorth:space-rail-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const toggleSpaceRail = (next: boolean): void => {
    setSpaceRailCollapsed(next);
    try {
      localStorage.setItem('zavorth:space-rail-collapsed', next ? '1' : '0');
    } catch {
      // Ignore storage restrictions.
    }
  };
  const [inviteDialogState, setInviteDialogState] = useState<
    | { readonly open: false }
    | { readonly open: true; readonly initialTab: 'person' | 'zavorth_peer' | 'join' }
  >({ open: false });
  const activeSpace = spaces.find((s) => s.id === activeSpaceId) ?? spaces[0] ?? null;
  const [categoryDialogState, setCategoryDialogState] = useState<
    | { readonly open: false }
    | { readonly open: true; readonly category: ConversationCategory | null }
  >({ open: false });
  const [channelsCollapsed, setChannelsCollapsed] = useState(false);
  const [archivedCollapsed, setArchivedCollapsed] = useState(true);
  const [collapsedCategories, setCollapsedCategories] = useState<ReadonlySet<string>>(() => new Set());
  const [dmsCollapsed, setDmsCollapsed] = useState(false);
  const [draggingChannelId, setDraggingChannelId] = useState<ConversationId | null>(null);
  const [dropTargetCategoryId, setDropTargetCategoryId] = useState<string | '__uncategorized__' | null>(null);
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
  const [channelCategoryId, setChannelCategoryId] = useState<string | null>(null);
  const [channelIcon, setChannelIcon] = useState<string | null>(null);
  const [channelColor, setChannelColor] = useState<string | null>(null);
  const [channelDefaultView, setChannelDefaultView] = useState<ChannelViewMode>('stream');
  const [creatingDm, setCreatingDm] = useState(false);
  const [dmType, setDmType] = useState<'agent' | 'person'>('agent');
  const [dmTarget, setDmTarget] = useState('');
  const [busyCreate, setBusyCreate] = useState(false);

  const normalizedFilter = filterQuery.trim().toLowerCase();
  const matchesFilter = (c: Channel): boolean =>
    !normalizedFilter || c.name.toLowerCase().includes(normalizedFilter);
  const sortChannels = (list: readonly Channel[]): readonly Channel[] =>
    [...list].sort(
      (a, b) =>
        Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id)) ||
        (a.position ?? 0) - (b.position ?? 0) ||
        a.createdAt - b.createdAt,
    );
  const validCategoryIds = new Set(categories.map((cat) => cat.id));
  const activeChannelList = channels.filter((c) => c.kind === 'channel' && !c.archivedAt);
  const archivedChannels = sortChannels(
    channels.filter((c) => c.kind === 'channel' && Boolean(c.archivedAt) && matchesFilter(c)),
  );
  const groupChannels = sortChannels(
    activeChannelList.filter(
      (c) => matchesFilter(c) && (!c.categoryId || !validCategoryIds.has(c.categoryId)),
    ),
  );
  const sortedCategories = [...categories].sort(
    (a, b) => a.position - b.position || a.createdAt - b.createdAt,
  );
  const channelsByCategory = new Map<string, readonly Channel[]>();
  for (const cat of sortedCategories) {
    channelsByCategory.set(
      cat.id,
      sortChannels(activeChannelList.filter((c) => c.categoryId === cat.id && matchesFilter(c))),
    );
  }
  const dms = channels.filter((c) => c.kind === 'dm' && matchesFilter(c));

  const toggleCategoryCollapse = (categoryId: string): void => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  };

  const openCreateChannelModal = (presetCategory?: ConversationCategory): void => {
    setChannelCategoryId(presetCategory?.id ?? null);
    setChannelVisibility(
      presetCategory?.defaultVisibility === 'private' || presetCategory?.defaultVisibility === 'role_restricted'
        ? presetCategory.defaultVisibility
        : 'public',
    );
    setChannelIcon(null);
    setChannelColor(null);
    setChannelDefaultView('stream');
    setCreatingChannel(true);
    setCreatingDm(false);
  };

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
        ...(channelCategoryId ? { categoryId: channelCategoryId } : {}),
        ...(channelIcon ? { icon: channelIcon } : {}),
        ...(channelColor ? { color: channelColor } : {}),
        ...(channelDefaultView !== 'stream' ? { defaultView: channelDefaultView } : {}),
      });
      setChannelName('');
      setChannelTopic('');
      setChannelVisibility('public');
      setChannelCategoryId(null);
      setChannelIcon(null);
      setChannelColor(null);
      setChannelDefaultView('stream');
      setCreatingChannel(false);
    } finally {
      setBusyCreate(false);
    }
  };

  const renderChannelRow = (channel: Channel): React.ReactNode => {
    const active = channel.id === selectedConversationId;
    const unread = unreadByConversation.get(channel.id) ?? 0;
    const isPrivate = channel.visibility === 'private';
    const isDragging = draggingChannelId === channel.id;
    return (
      <li
        key={channel.id}
        draggable={Boolean(onMoveChannelToCategory)}
        onDragStart={(e) => {
          if (!onMoveChannelToCategory) return;
          setDraggingChannelId(channel.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', channel.id);
        }}
        onDragEnd={() => {
          setDraggingChannelId(null);
          setDropTargetCategoryId(null);
        }}
        className={isDragging ? 'opacity-45' : ''}
      >
        <button
          type="button"
          aria-current={active ? 'page' : undefined}
          onClick={() => onSelectConversation(channel)}
          className={`group flex h-[34px] w-full items-center justify-between rounded-lg px-2.5 text-left text-[13.5px] transition-colors ${
            active
              ? 'bg-zv-hover/90 font-medium text-zv-primary'
              : unread > 0
                ? 'font-medium text-zv-primary hover:bg-zv-hover/55'
                : 'text-zv-secondary hover:bg-zv-hover/55 hover:text-zv-primary'
          }`}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            {channel.icon ? (
              <>
                {renderCustomGlyph(channel.icon, 14.5, channel.color, 'hash')}
                <span className="sr-only">{'# '}</span>
              </>
            ) : isPrivate ? (
              <>
                <IconLock size={14} stroke={1.7} className="shrink-0 text-zv-muted" style={channel.color ? { color: channel.color } : undefined} aria-hidden="true" />
                <span className="sr-only">{'# '}</span>
              </>
            ) : (
              <>
                <IconHash size={14.5} stroke={1.7} className="shrink-0 text-zv-muted/85" style={channel.color ? { color: channel.color } : undefined} aria-hidden="true" />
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
                  ? 'text-zv-warning opacity-100'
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

  const spaceInitials = (label: string): string => {
    const words = label.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
    }
    return (label.trim().slice(0, 2) || 'SP').toUpperCase();
  };

  const showSpaceRail = spaces.length > 1 && Boolean(activeSpace) && !spaceRailCollapsed;

  return (
    <>
      <nav
        aria-label={t('conversations.navLabel')}
        data-testid="conversation-list"
        className={`flex h-full shrink-0 border-r border-zv-line bg-zv-surface/40 text-zv-secondary transition-[width] duration-150 ${
          showSpaceRail ? 'w-[274px]' : 'w-60'
        }`}
      >
        {showSpaceRail && activeSpace ? (
          <div
            data-testid="space-rail"
            aria-label={uiT('conversations.ui.your_spaces')}
            className="flex w-[46px] shrink-0 flex-col items-center border-r border-zv-line/60 bg-zv-surface/55 py-3"
          >
            <div className="flex w-full flex-col items-center gap-2">
              {spaces.map((sp, idx) => {
                const isCurrent = sp.id === activeSpace.id;
                const isPrimary = idx === 0;
                return (
                  <div key={sp.id} className="group/sp relative flex w-full items-center justify-center">
                    {isCurrent ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-[2px] h-4 w-[3px] rounded-full bg-zv-primary transition-all"
                      />
                    ) : null}
                    <button
                      type="button"
                      title={isPrimary ? `${sp.name} (${isPt ? 'Principal' : 'Primary'})` : sp.name}
                      aria-label={sp.name}
                      aria-current={isCurrent ? 'page' : undefined}
                      onClick={() => onSelectSpace?.(sp.id)}
                      className={`relative inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-[11px] font-semibold tracking-tight transition-all duration-150 ${
                        isCurrent
                          ? 'bg-zv-canvas text-zv-primary shadow-xs ring-1 ring-zv-line-strong'
                          : 'bg-zv-canvas/60 text-zv-secondary ring-1 ring-zv-line/60 hover:bg-zv-canvas hover:text-zv-primary'
                      }`}
                    >
                      {sp.icon ? (
                        renderCustomGlyph(sp.icon, 15, sp.color, 'folder')
                      ) : (
                        <span>{spaceInitials(sp.name)}</span>
                      )}
                      {sp.hostEndpoint ? (
                        <span
                          aria-hidden="true"
                          className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-zv-surface ${
                            remoteStatuses[sp.id] === 'connected'
                              ? 'bg-zv-success'
                              : remoteStatuses[sp.id] === 'connecting' || remoteStatuses[sp.id] === 'reconnecting'
                                ? 'bg-zv-warning'
                                : remoteStatuses[sp.id] === 'disconnected'
                                  ? 'bg-zv-danger'
                                  : 'bg-zv-success'
                          }`}
                        />
                      ) : null}
                    </button>
                    <span
                      role="tooltip"
                      className={`absolute left-[44px] z-50 flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1 text-[11.5px] font-medium text-zv-primary opacity-0 shadow-[0_8px_24px_rgba(0,0,0,0.12)] transition-opacity duration-150 group-hover/sp:opacity-100 ${
                        sp.hostEndpoint ? 'pointer-events-none group-hover/sp:pointer-events-auto' : 'pointer-events-none'
                      }`}
                    >
                      <span>{sp.name}</span>
                      {isPrimary ? (
                        <span className="rounded bg-zv-surface px-1 py-0.5 text-[9.5px] font-medium text-zv-muted">
                          {uiT('common.default')}
                        </span>
                      ) : null}
                      {sp.hostEndpoint ? (
                        <button
                          type="button"
                          title={remoteStatuses[sp.id] ?? 'connected'}
                          aria-label={remoteStatuses[sp.id] ?? 'connected'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void reconnectRemoteSpaceClient(sp.id);
                          }}
                          className="inline-flex h-4 w-4 items-center justify-center rounded text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
                        >
                          <IconRefresh size={11} stroke={1.9} />
                        </button>
                      ) : null}
                    </span>
                  </div>
                );
              })}
              {onCreateSpace ? (
                <>
                  <div className="my-0.5 h-px w-5 bg-zv-line/70" />
                  <button
                    type="button"
                    title={uiT('conversations.ui.new_space')}
                    aria-label={uiT('conversations.ui.new_space')}
                    onClick={() => setCreateSpaceOpen(true)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-dashed border-zv-line text-zv-muted transition-colors hover:border-zv-line-strong hover:bg-zv-hover hover:text-zv-primary"
                  >
                    <IconPlus size={14} stroke={1.9} />
                  </button>
                </>
              ) : null}
            </div>

            <div className="mt-auto pt-2">
              <button
                type="button"
                data-testid="collapse-space-rail-button"
                title={uiT('conversations.ui.hide_spaces_rail')}
                aria-label={uiT('conversations.ui.hide_spaces_rail')}
                onClick={() => toggleSpaceRail(true)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
              >
                <IconLayoutSidebarLeftCollapse size={15} stroke={1.75} />
              </button>
            </div>
          </div>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-col px-2.5 py-3">
        {activeSpace ? (
          <div className="mb-2.5 px-0.5">
            <div className="relative flex items-center gap-1">
              {spaces.length > 1 && spaceRailCollapsed ? (
                <button
                  type="button"
                  data-testid="expand-space-rail-button"
                  title={uiT('conversations.ui.show_spaces_rail')}
                  aria-label={uiT('conversations.ui.show_spaces_rail')}
                  onClick={() => toggleSpaceRail(false)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                >
                  <IconLayoutSidebarLeftExpand size={15} stroke={1.75} />
                </button>
              ) : null}
              <button
                type="button"
                data-testid="space-switcher-button"
                aria-expanded={spaceMenuOpen}
                onClick={() => setSpaceMenuOpen((v) => !v)}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-zv-hover/75"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-zv-canvas text-zv-primary ring-1 ring-zv-line/80">
                    {renderCustomGlyph(activeSpace.icon, 13.5, activeSpace.color, 'folder')}
                  </span>
                  <span className="truncate text-[13px] font-semibold tracking-tight text-zv-primary">
                    {activeSpace.name}
                  </span>
                </span>
                <IconChevronDown
                  size={13}
                  stroke={2}
                  className={`shrink-0 text-zv-muted transition-transform duration-150 ${spaceMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {onCreateSpaceInvite && onLoadSpaceInvites && onRevokeSpaceInvite && onAcceptSpaceInvite ? (
                <button
                  type="button"
                  data-testid="space-invite-button"
                  title={uiT('conversations.ui.invite_people_or_another_zavorth')}
                  aria-label={uiT('conversations.ui.invite_people_or_another_zavorth')}
                  onClick={() => {
                    setSpaceMenuOpen(false);
                    setInviteDialogState({ open: true, initialTab: 'person' });
                  }}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                >
                  <IconUserPlus size={14.5} stroke={1.75} />
                </button>
              ) : null}

              {spaceMenuOpen ? (
                <div
                  data-testid="space-switcher-menu"
                  className="absolute left-0 right-0 top-10 z-40 rounded-2xl border border-zv-line bg-zv-canvas p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.16)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150"
                >
                  <div className="mb-1 px-2 pt-1 text-[10.5px] font-semibold uppercase tracking-wider text-zv-muted">
                    {uiT('conversations.ui.your_spaces')}
                  </div>
                  <ul className="max-h-48 space-y-0.5 overflow-y-auto">
                    {spaces.map((sp) => {
                      const isCurrent = sp.id === activeSpace.id;
                      return (
                        <li key={sp.id}>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSpace?.(sp.id);
                              setSpaceMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition-colors ${
                              isCurrent ? 'bg-zv-hover font-medium text-zv-primary' : 'text-zv-secondary hover:bg-zv-hover/65 hover:text-zv-primary'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {renderCustomGlyph(sp.icon, 13.5, sp.color, 'folder')}
                              <span className="truncate">{sp.name}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              {sp.hostEndpoint ? (
                                <span className="rounded-full bg-zv-success-soft px-1.5 py-0.5 text-[9.5px] font-medium text-zv-success">
                                  {isPt ? 'Federado' : 'Federated'}
                                </span>
                              ) : null}
                              {isCurrent ? <IconCheck size={13} stroke={2} className="shrink-0 text-zv-primary" /> : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-1.5 space-y-0.5 border-t border-zv-line/70 pt-1.5">
                    {onUpdateSpace && onLoadSpaceMembers ? (
                      <button
                        type="button"
                        data-testid="space-settings-button"
                        onClick={() => {
                          setSpaceMenuOpen(false);
                          setSpaceSettingsOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary"
                      >
                        <IconSettings size={13.5} stroke={1.8} />
                        <span>{uiT('conversations.ui.space_settings')}</span>
                      </button>
                    ) : null}
                    {onCreateSpace ? (
                      <button
                        type="button"
                        data-testid="new-space-button"
                        onClick={() => {
                          setSpaceMenuOpen(false);
                          setCreateSpaceOpen(true);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary"
                      >
                        <IconPlus size={13.5} stroke={1.8} />
                        <span>{uiT('conversations.ui.new_space_server')}</span>
                      </button>
                    ) : null}
                    {onAcceptSpaceInvite && onCreateSpaceInvite && onLoadSpaceInvites && onRevokeSpaceInvite ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSpaceMenuOpen(false);
                          setInviteDialogState({ open: true, initialTab: 'join' });
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs font-medium text-zv-secondary transition-colors hover:bg-zv-hover hover:text-zv-primary"
                      >
                        <IconKey size={13.5} stroke={1.8} />
                        <span>{uiT('conversations.ui.join_with_invite')}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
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
              {onOpenQuickSwitcher ? (
                <button
                  type="button"
                  data-testid="quick-switcher-trigger"
                  onClick={onOpenQuickSwitcher}
                  title={uiT('conversations.ui.quick_jump_ctrl_j')}
                  className="shrink-0 rounded border border-zv-line bg-zv-surface px-1 py-[1px] font-mono text-[9.5px] text-zv-muted transition-colors hover:border-zv-line-strong hover:text-zv-primary"
                >
                  ⌘J
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mb-1 flex-1 space-y-5 overflow-y-auto pr-0.5">
          <div
            onDragOver={(e) => {
              if (!onMoveChannelToCategory || !draggingChannelId) return;
              e.preventDefault();
              setDropTargetCategoryId('__uncategorized__');
            }}
            onDragLeave={() => {
              if (dropTargetCategoryId === '__uncategorized__') setDropTargetCategoryId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const movedId = (e.dataTransfer.getData('text/plain') || draggingChannelId) as ConversationId | null;
              setDropTargetCategoryId(null);
              setDraggingChannelId(null);
              if (movedId && onMoveChannelToCategory) {
                void onMoveChannelToCategory(movedId, null);
              }
            }}
            className={`rounded-xl transition-colors ${
              dropTargetCategoryId === '__uncategorized__' ? 'bg-zv-hover/60 ring-1 ring-zv-primary/30' : ''
            }`}
          >
            <div className="mb-1.5 flex items-center justify-between px-1.5">
              <button
                type="button"
                onClick={() => setChannelsCollapsed((c) => !c)}
                aria-expanded={!channelsCollapsed}
                className="group flex items-center gap-1 rounded px-0.5 py-0.5 text-[11.5px] font-semibold tracking-tight text-zv-muted transition-colors hover:text-zv-primary"
              >
                <h2>{t('conversations.channels')}</h2>
                <IconChevronDown
                  size={11.5}
                  stroke={2}
                  className={`opacity-70 transition-transform duration-150 ${channelsCollapsed ? '-rotate-90' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <div className="flex items-center gap-0.5">
                {onCreateCategory ? (
                  <button
                    type="button"
                    data-testid="new-category-button"
                    title={uiT('conversations.ui.new_category')}
                    aria-label={uiT('conversations.ui.new_category')}
                    onClick={() => setCategoryDialogState({ open: true, category: null })}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                  >
                    <IconFolderPlus size={13} stroke={1.8} />
                  </button>
                ) : null}
                {onCreateChannel ? (
                  <button
                    type="button"
                    data-testid="new-channel-button"
                    aria-label={`${uiT('action.add')} ${t('conversations.channels')}`}
                    onClick={() => openCreateChannelModal()}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                  >
                    <Icon name="chrome.plus" size={13} />
                  </button>
                ) : null}
              </div>
            </div>

            {!channelsCollapsed ? (
              <ul className="space-y-0.5">
                {groupChannels.map((channel) => renderChannelRow(channel))}
              </ul>
            ) : null}
          </div>

          {sortedCategories.length > 0 ? (
            <div className="space-y-5 border-t border-zv-line/60 pt-4">
              {sortedCategories.map((category) => {
                const catChannels = channelsByCategory.get(category.id) ?? [];
                const collapsed = collapsedCategories.has(category.id);
                const isDropTarget = dropTargetCategoryId === category.id;
                return (
                  <div
                    key={category.id}
                    data-testid={`category-section-${category.id}`}
                    onDragOver={(e) => {
                      if (!onMoveChannelToCategory || !draggingChannelId) return;
                      e.preventDefault();
                      setDropTargetCategoryId(category.id);
                    }}
                    onDragLeave={() => {
                      if (dropTargetCategoryId === category.id) setDropTargetCategoryId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const movedId = (e.dataTransfer.getData('text/plain') || draggingChannelId) as ConversationId | null;
                      setDropTargetCategoryId(null);
                      setDraggingChannelId(null);
                      if (movedId && onMoveChannelToCategory) {
                        void onMoveChannelToCategory(movedId, category.id);
                      }
                    }}
                    className={`rounded-xl transition-colors ${
                      isDropTarget ? 'bg-zv-hover/60 ring-1 ring-zv-primary/30' : ''
                    }`}
                  >
                    <div className="group/cat mb-1.5 flex items-center justify-between px-1.5">
                      <button
                        type="button"
                        onClick={() => toggleCategoryCollapse(category.id)}
                        aria-expanded={!collapsed}
                        className="flex min-w-0 items-center gap-1.5 rounded px-0.5 py-0.5 text-[11.5px] font-semibold tracking-tight text-zv-muted transition-colors hover:text-zv-primary"
                      >
                        {category.icon ? renderCustomGlyph(category.icon, 13, category.color, 'folder') : null}
                        <span className="truncate">{category.name}</span>
                        <IconChevronDown
                          size={11}
                          stroke={2}
                          className={`shrink-0 opacity-70 transition-transform duration-150 ${collapsed ? '-rotate-90' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover/cat:opacity-100 focus-within:opacity-100">
                        {onUpdateCategory ? (
                          <button
                            type="button"
                            data-testid={`category-settings-btn-${category.id}`}
                            aria-label={isPt ? `Configurar ${category.name}` : `Configure ${category.name}`}
                            onClick={() => setCategoryDialogState({ open: true, category })}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                          >
                            <IconSettings size={12.5} stroke={1.8} />
                          </button>
                        ) : null}
                        {onCreateChannel ? (
                          <button
                            type="button"
                            data-testid={`category-add-channel-btn-${category.id}`}
                            aria-label={isPt ? `Nova sala em ${category.name}` : `New channel in ${category.name}`}
                            onClick={() => openCreateChannelModal(category)}
                            className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted transition-colors hover:bg-zv-hover hover:text-zv-primary"
                          >
                            <IconPlus size={13} stroke={2} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                    {!collapsed ? (
                      catChannels.length > 0 ? (
                        <ul className="space-y-0.5">
                          {catChannels.map((channel) => renderChannelRow(channel))}
                        </ul>
                      ) : (
                        <div className="px-2.5 py-1 text-[11px] italic text-zv-muted/70">
                          {uiT('conversations.ui.drag_a_channel_here_or_click')}
                        </div>
                      )
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="border-t border-zv-line/60 pt-4">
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
              <ul className="space-y-1">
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
            <div className="border-t border-zv-line/60 pt-4">
              <h2 className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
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

          {archivedChannels.length > 0 ? (
            <div className="border-t border-zv-line/60 pt-4">
              <button
                type="button"
                onClick={() => setArchivedCollapsed((c) => !c)}
                aria-expanded={!archivedCollapsed}
                className="mb-1.5 flex w-full items-center justify-between px-1.5 text-[11.5px] font-semibold tracking-tight text-zv-muted transition-colors hover:text-zv-primary"
              >
                <span className="inline-flex items-center gap-1.5">
                  <IconArchive size={12.5} stroke={1.7} aria-hidden="true" />
                  <span>{isPt ? `Arquivadas (${archivedChannels.length})` : `Archived (${archivedChannels.length})`}</span>
                </span>
                <IconChevronDown
                  size={11}
                  stroke={2}
                  className={`opacity-70 transition-transform duration-150 ${archivedCollapsed ? '-rotate-90' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {!archivedCollapsed ? (
                <ul className="space-y-0.5 opacity-75">
                  {archivedChannels.map((channel) => renderChannelRow(channel))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        </div>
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
            className="w-full max-w-[440px] rounded-2xl border border-zv-line bg-zv-canvas p-5 shadow-[0_24px_60px_rgba(0,0,0,0.16)]"
          >
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[15.5px] font-semibold tracking-tight text-zv-primary">
                  {uiT('conversations.ui.new_channel')}
                </h3>
                <p className="mt-0.5 text-[12px] text-zv-muted">
                  {uiT('conversations.ui.click_the_icon_badge_to_pick_from_53')}
                </p>
              </div>
              <button
                type="button"
                aria-label={uiT('action.cancel')}
                onClick={() => setCreatingChannel(false)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zv-muted hover:bg-zv-hover hover:text-zv-primary"
              >
                <Icon name="chrome.x" size={14} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="zv-new-channel-name"
                  className="mb-1.5 block text-xs font-medium text-zv-secondary"
                >
                  {uiT('conversations.ui.icon_name')}
                </label>
                <div className="flex items-center gap-2">
                  <IconColorPickerTrigger
                    icon={channelIcon}
                    color={channelColor}
                    fallback="hash"
                    onChangeIcon={setChannelIcon}
                    onChangeColor={setChannelColor}
                    testId="channel-icon-picker-trigger"
                  />
                  <input
                    id="zv-new-channel-name"
                    type="text"
                    autoFocus
                    value={channelName}
                    onChange={(e) => setChannelName(e.target.value)}
                    placeholder="releases-v2"
                    data-testid="new-channel-name-input"
                    className="h-10 min-w-0 flex-1 rounded-xl border border-zv-line bg-zv-surface px-3 text-[13.5px] text-zv-primary placeholder:text-zv-muted transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="zv-new-channel-topic"
                  className="mb-1.5 block text-xs font-medium text-zv-secondary"
                >
                  {uiT('conversations.ui.topic_optional')}
                </label>
                <input
                  id="zv-new-channel-topic"
                  type="text"
                  value={channelTopic}
                  onChange={(e) => setChannelTopic(e.target.value)}
                  placeholder={uiT('conversations.ui.coordination_design_media')}
                  data-testid="new-channel-topic-input"
                  className="w-full rounded-xl border border-zv-line bg-zv-surface px-3 py-2 text-[13.5px] text-zv-primary placeholder:text-zv-muted transition-shadow focus:border-zv-line-strong focus:outline-none focus:ring-2 focus:ring-zv-primary/10"
                />
              </div>

              {sortedCategories.length > 0 ? (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-zv-secondary">
                    {uiT('conversations.ui.category')}
                  </div>
                  <div
                    data-testid="new-channel-category-pills"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => setChannelCategoryId(null)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        channelCategoryId === null
                          ? 'border-zv-primary bg-zv-primary text-zv-canvas'
                          : 'border-zv-line bg-zv-surface text-zv-secondary hover:border-zv-line-strong hover:text-zv-primary'
                      }`}
                    >
                      <span>{uiT('conversations.ui.uncategorized')}</span>
                    </button>
                    {sortedCategories.map((cat) => {
                      const active = channelCategoryId === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          data-testid={`new-channel-cat-pill-${cat.id}`}
                          onClick={() => setChannelCategoryId(cat.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'border-zv-primary bg-zv-primary text-zv-canvas'
                              : 'border-zv-line bg-zv-surface text-zv-secondary hover:border-zv-line-strong hover:text-zv-primary'
                          }`}
                        >
                          {cat.icon ? renderCustomGlyph(cat.icon, 12.5, active ? undefined : cat.color, 'folder') : null}
                          <span>{cat.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-xs font-medium text-zv-secondary">
                    {uiT('conversations.ui.initial_view')}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-zv-line bg-zv-surface p-1">
                    {(['stream', 'gallery', 'topics'] as const).map((view) => {
                      const active = channelDefaultView === view;
                      const label =
                        view === 'stream'
                          ? 'Stream'
                          : view === 'gallery'
                            ? uiT('conversations.ui.gallery')
                            : uiT('conversations.ui.topics');
                      return (
                        <button
                          key={view}
                          type="button"
                          onClick={() => setChannelDefaultView(view)}
                          className={`rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? 'bg-zv-primary text-zv-canvas shadow-xs'
                              : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-xs font-medium text-zv-secondary">
                    {t('conversations.visibility')}
                  </div>
                  <div
                    role="radiogroup"
                    aria-label={t('conversations.visibility')}
                    className="grid grid-cols-3 gap-1 rounded-xl border border-zv-line bg-zv-surface p-1"
                  >
                    {(['public', 'private', 'role_restricted'] as const).map((vis) => {
                      const selected = channelVisibility === vis;
                      const visLabel =
                        vis === 'public'
                          ? uiT('conversations.ui.public')
                          : vis === 'private'
                            ? uiT('conversations.ui.private')
                            : uiT('conversations.ui.role');
                      return (
                        <button
                          key={vis}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setChannelVisibility(vis)}
                          className={`rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                            selected
                              ? 'bg-zv-primary text-zv-canvas shadow-xs'
                              : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                          }`}
                        >
                          {visLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-zv-line/70 pt-4">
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
      {categoryDialogState.open ? (
        <CategorySettingsDialog
          category={categoryDialogState.category}
          onSave={async (input) => {
            if (categoryDialogState.category) {
              await onUpdateCategory?.(categoryDialogState.category.id, input);
            } else {
              await onCreateCategory?.(input);
            }
          }}
          onDelete={
            categoryDialogState.category && onDeleteCategory
              ? async (id) => {
                  await onDeleteCategory(id);
                }
              : undefined
          }
          onLoadPermissions={onLoadPermissions}
          onSavePermission={onSavePermission}
          onDeletePermission={onDeletePermission}
          onClose={() => setCategoryDialogState({ open: false })}
        />
      ) : null}

      {createSpaceOpen && onCreateSpace ? (
        <CreateSpaceModal
          onCreate={onCreateSpace}
          onClose={() => setCreateSpaceOpen(false)}
        />
      ) : null}

      {spaceSettingsOpen && activeSpace && onUpdateSpace && onLoadSpaceMembers ? (
        <SpaceSettingsModal
          space={activeSpace}
          isPrimary={spaces[0]?.id === activeSpace.id}
          loadMembers={onLoadSpaceMembers}
          loadTransportEndpoints={onLoadTransportEndpoints}
          onUpdateSpace={onUpdateSpace}
          onUpdateMemberRole={onUpdateSpaceMemberRole}
          onRemoveMember={onRemoveSpaceMember}
          onPingPeer={onPingSpacePeer}
          onDeleteSpace={
            spaces[0]?.id !== activeSpace.id && onDeleteSpace
              ? async (spaceId) => {
                  await onDeleteSpace(spaceId);
                  setSpaceSettingsOpen(false);
                }
              : undefined
          }
          onClose={() => setSpaceSettingsOpen(false)}
        />
      ) : null}

      {inviteDialogState.open && activeSpace && onLoadSpaceInvites && onCreateSpaceInvite && onRevokeSpaceInvite && onAcceptSpaceInvite ? (
        <SpaceInviteDialog
          space={activeSpace}
          initialTab={inviteDialogState.initialTab}
          loadInvites={onLoadSpaceInvites}
          onCreateInvite={onCreateSpaceInvite}
          onRevokeInvite={onRevokeSpaceInvite}
          onAcceptInvite={onAcceptSpaceInvite}
          onClose={() => setInviteDialogState({ open: false })}
        />
      ) : null}
    </>
  );
};
