import React, { useMemo, useState } from 'react';
import {
  IconSearch,
  IconPlus,
  IconRobot,
  IconChevronRight,
  IconChevronDown,
  IconFolderPlus,
  IconHash,
  IconMessageCircleQuestion,
  IconPencil,
  IconPin,
  IconUsers,
  IconX,
} from '@tabler/icons-react';
import type { BotSummary, BotGroupSummary } from '../sidebar/types';
import { useTranslator } from '../../i18n';
import { ProceduralAvatar } from '../bots/ProceduralAvatar';
import { ChannelClusterAvatar } from '../bots/ChannelClusterAvatar';
import { Menu, MenuItem, MenuSeparator } from '../../primitives';

export interface BotsSidebarProps {
  readonly bots: readonly BotSummary[];
  readonly groups?: readonly BotGroupSummary[] | undefined;
  readonly selectedBotId?: string | undefined;
  readonly selectedGroupId?: string | undefined;
  readonly pinnedIds?: readonly string[] | undefined;
  readonly workingBotIds?: ReadonlySet<string> | readonly string[] | undefined;
  readonly waitingBotIds?: ReadonlySet<string> | readonly string[] | undefined;
  readonly onSelectBot?: ((id: string) => void) | undefined;
  readonly onSelectGroup?: ((id: string) => void) | undefined;
  readonly onSpawnBotSession: (id: string) => void;
  readonly onTogglePin?: ((id: string) => void) | undefined;
  readonly onAddToSwarm?: ((id: string) => void) | undefined;
  readonly onCreateBot?: (() => void) | undefined;
  readonly onCreateGroup?: (() => void) | undefined;
  readonly onCreateFolder?: (() => void) | undefined;
  readonly onEditBot?: ((bot: BotSummary) => void) | undefined;
  readonly onOpenStudio?: (() => void) | undefined;
}

/**
 * Bots Rail.
 *
 * Organized into Pinned, Agents, and Multi-Agent Groups (Channels),
 * mirroring the OpenBot and Hermes-Agent desktop design systems.
 */
export const BotsSidebar: React.FC<BotsSidebarProps> = ({
  bots,
  groups = [],
  selectedBotId,
  selectedGroupId,
  pinnedIds = [],
  workingBotIds,
  waitingBotIds,
  onSelectBot,
  onSelectGroup,
  onSpawnBotSession,
  onTogglePin,
  onAddToSwarm,
  onCreateBot,
  onCreateGroup,
  onCreateFolder,
  onEditBot,
  onOpenStudio,
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');
  const [isAgentsCollapsed, setIsAgentsCollapsed] = useState(false);
  const [isGroupsCollapsed, setIsGroupsCollapsed] = useState(false);

  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds]);

  const visibleBots = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return bots;
    return bots.filter(
      (bot) =>
        bot.name.toLowerCase().includes(query) ||
        bot.id.toLowerCase().includes(query) ||
        bot.role.toLowerCase().includes(query),
    );
  }, [bots, searchQuery]);

  const visibleGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return groups;
    return groups.filter(
      (g) =>
        g.title.toLowerCase().includes(query) ||
        g.id.toLowerCase().includes(query) ||
        (g.description && g.description.toLowerCase().includes(query)),
    );
  }, [groups, searchQuery]);

  const pinnedBots = useMemo(
    () => visibleBots.filter((bot) => pinnedSet.has(bot.id) || bot.isPinned),
    [visibleBots, pinnedSet],
  );

  const unpinnedBots = useMemo(
    () => visibleBots.filter((bot) => !pinnedSet.has(bot.id) && !bot.isPinned),
    [visibleBots, pinnedSet],
  );

  const pinnedGroups = useMemo(
    () => visibleGroups.filter((g) => pinnedSet.has(g.id) || g.isPinned),
    [visibleGroups, pinnedSet],
  );

  const unpinnedGroups = useMemo(
    () => visibleGroups.filter((g) => !pinnedSet.has(g.id) && !g.isPinned),
    [visibleGroups, pinnedSet],
  );

  const workingSet = useMemo(
    () =>
      workingBotIds instanceof Set
        ? workingBotIds
        : new Set<string>(Array.isArray(workingBotIds) ? workingBotIds : []),
    [workingBotIds],
  );

  const waitingSet = useMemo(
    () =>
      waitingBotIds instanceof Set
        ? waitingBotIds
        : new Set<string>(Array.isArray(waitingBotIds) ? waitingBotIds : []),
    [waitingBotIds],
  );

  const waitingBots = useMemo(
    () => visibleBots.filter((bot) => waitingSet.has(bot.id)),
    [visibleBots, waitingSet],
  );

  const hasPinned = pinnedBots.length > 0 || pinnedGroups.length > 0;

  const handleSelectBot = (id: string): void => {
    onSelectBot?.(id);
    onSpawnBotSession(id);
  };

  const handleSelectGroup = (groupId: string): void => {
    onSelectGroup?.(groupId);
    onSpawnBotSession(groupId);
  };

  return (
    <div className="flex flex-col h-full select-none" data-testid="bots-sidebar">
      {/* Search & Actions Header */}
      <div className="px-3 pt-2 pb-2 flex items-center gap-1.5">
        <div className="relative flex-1">
          <IconSearch size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t('sidebar.botSearchPlaceholder')}
            className="w-full h-7 pl-7 pr-6 rounded-md bg-zv-raised/70 border border-zv-line text-[12px] text-zv-primary placeholder:text-zv-disabled focus:border-zv-line-accent outline-none transition-colors"
            data-testid="bots-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-zv-muted hover:text-zv-primary cursor-pointer"
              title={t('action.cancel')}
            >
              <IconX size={12} />
            </button>
          )}
        </div>

        {(onCreateBot || onCreateGroup || onCreateFolder) && (
          <Menu
            align="end"
            trigger={({ ref: menuRef, ...restTriggerProps }) => (
              <button
                ref={menuRef as React.Ref<HTMLButtonElement>}
                {...restTriggerProps}
                type="button"
                className="w-7 h-7 rounded-md bg-zv-raised/80 hover:bg-zv-hover hover:text-zv-primary border border-zv-line text-zv-secondary flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-zv-sm"
                title={t('sidebar.bots.createNew')}
                aria-label={t('sidebar.bots.createNew')}
                data-testid="bots-unified-create-trigger"
              >
                <IconPlus size={14} />
              </button>
            )}
          >
            {onCreateBot && (
              <MenuItem onSelect={onCreateBot} data-testid="bots-create-bot">
                <span className="inline-flex items-center gap-2">
                  <IconRobot size={14} stroke={1.8} />
                  <span>{t('bots.creator.title')}</span>
                </span>
              </MenuItem>
            )}
            {onCreateGroup && (
              <MenuItem onSelect={onCreateGroup} data-testid="bots-create-group">
                <span className="inline-flex items-center gap-2">
                  <IconHash size={14} stroke={1.8} />
                  <span>{t('conversations.ui.new_channel')}</span>
                </span>
              </MenuItem>
            )}
            {onCreateFolder && (
              <MenuItem onSelect={onCreateFolder} data-testid="bots-create-folder">
                <span className="inline-flex items-center gap-2">
                  <IconFolderPlus size={14} stroke={1.8} />
                  <span>{t('files.newFolder')}</span>
                </span>
              </MenuItem>
            )}
          </Menu>
        )}
      </div>

      {/* Roster of Agents & Multi-Agent Groups */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-thin">
        {waitingBots.length > 0 && (
          <section
            data-testid="sidebar-needs-you-group"
            aria-label={t('sidebar.triage.needsAttention')}
            className="flex flex-col gap-1 border-b border-zv-line pb-2.5"
          >
            <header className="flex items-center gap-2 px-2 py-0.5 text-[11.5px] font-normal text-zv-secondary">
              <span>{t('sidebar.triage.needsAttention')}</span>
              <span className="inline-grid h-4 min-w-4 place-items-center rounded-full bg-zv-warning-solid px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                {waitingBots.length}
              </span>
            </header>
            <div className="flex flex-col gap-1">
              {waitingBots.map((bot) => (
                <button
                  key={`waiting-${bot.id}`}
                  type="button"
                  onClick={() => handleSelectBot(bot.id)}
                  className={`flex items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors cursor-pointer ${
                    bot.id === selectedBotId
                      ? 'bg-zv-hover/90'
                      : 'bg-zv-raised/55 hover:bg-zv-hover/80'
                  }`}
                >
                  <div className="shrink-0 relative">
                    <ProceduralAvatar
                      size={34}
                      name={bot.name}
                      shape={bot.shape}
                      color={bot.color}
                      motion="idle"
                      mood="waiting"
                      showWaitingBadge
                    />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-[12.5px] font-medium leading-tight text-zv-primary">
                        {bot.name}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zv-warning-soft px-2 py-0.5 text-[10.5px] font-medium text-zv-warning">
                        <IconMessageCircleQuestion size={11} stroke={2} />
                        <span>{t('conversations.ui.replyAction')}</span>
                      </span>
                    </div>
                    <span className="truncate text-[11px] leading-tight text-zv-muted">
                      {bot.role || `@${bot.id}`}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
        {visibleBots.length === 0 && visibleGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center text-zv-muted gap-2">
            <IconRobot size={28} className="text-zv-disabled" />
            <p className="text-xs text-zv-secondary">{t('sidebar.botNoneFound')}</p>
          </div>
        ) : (
          <>
            {/* ── Section: Pinned ── */}
            {hasPinned && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold text-zv-secondary">
                  <IconPin size={11} className="text-zv-accent rotate-45" />
                  <span>{t('bots.sidebar.pinned')}</span>
                  <span className="text-[10px] text-zv-muted font-mono bg-zv-raised px-1.5 py-0.2 rounded-full border border-zv-line/40 ml-auto">
                    {pinnedBots.length + pinnedGroups.length}
                  </span>
                </div>

                <div className="flex flex-col gap-0.5 pl-0.5">
                  {pinnedBots.map((bot) => (
                    <BotRow
                      key={`pinned-${bot.id}`}
                      bot={bot}
                      isSelected={bot.id === selectedBotId}
                      isPinned={true}
                      isWorking={workingSet.has(bot.id)}
                      onSelect={() => handleSelectBot(bot.id)}
                      onTogglePin={() => onTogglePin?.(bot.id)}
                      onEditBot={onEditBot ? () => onEditBot(bot) : undefined}
                      onAddToSwarm={onAddToSwarm ? () => onAddToSwarm(bot.id) : undefined}
                      t={t}
                    />
                  ))}
                  {pinnedGroups.map((group) => (
                    <GroupRow
                      key={`pinned-grp-${group.id}`}
                      group={group}
                      bots={bots}
                      isSelected={group.id === selectedGroupId}
                      isPinned={true}
                      onSelect={() => handleSelectGroup(group.id)}
                      onTogglePin={() => onTogglePin?.(group.id)}
                      t={t}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* ── Section: Individual Agents ── */}
            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => setIsAgentsCollapsed((prev) => !prev)}
                className="flex items-center justify-between px-2 py-0.5 text-[11px] font-semibold text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer rounded hover:bg-zv-hover/50 select-none"
              >
                <div className="flex items-center gap-1.5">
                  <IconChevronDown
                    size={12}
                    className={`text-zv-muted transition-transform duration-150 ${
                      isAgentsCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                  <span>{t('bots.sidebar.agents')}</span>
                </div>
                <span className="text-[10px] text-zv-muted font-mono bg-zv-raised px-1.5 py-0.2 rounded-full border border-zv-line/40">
                  {unpinnedBots.length}
                </span>
              </button>

              {!isAgentsCollapsed && (
                <div className="flex flex-col gap-0.5 pl-0.5">
                  {unpinnedBots.map((bot) => (
                    <BotRow
                      key={bot.id}
                      bot={bot}
                      isSelected={bot.id === selectedBotId}
                      isPinned={false}
                      isWorking={workingSet.has(bot.id)}
                      onSelect={() => handleSelectBot(bot.id)}
                      onTogglePin={() => onTogglePin?.(bot.id)}
                      onEditBot={onEditBot ? () => onEditBot(bot) : undefined}
                      onAddToSwarm={onAddToSwarm ? () => onAddToSwarm(bot.id) : undefined}
                      t={t}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* ── Section: Multi-Agent Groups (Channels) ── */}
            {unpinnedGroups.length > 0 && (
              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => setIsGroupsCollapsed((prev) => !prev)}
                  className="flex items-center justify-between px-2 py-0.5 text-[11px] font-semibold text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer rounded hover:bg-zv-hover/50 select-none"
                >
                  <div className="flex items-center gap-1.5">
                    <IconChevronDown
                      size={12}
                      className={`text-zv-muted transition-transform duration-150 ${
                        isGroupsCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                    <span>{t('bots.sidebar.groups')}</span>
                  </div>
                  <span className="text-[10px] text-zv-muted font-mono bg-zv-raised px-1.5 py-0.2 rounded-full border border-zv-line/40">
                    {unpinnedGroups.length}
                  </span>
                </button>

                {!isGroupsCollapsed && (
                  <div className="flex flex-col gap-0.5 pl-0.5">
                    {unpinnedGroups.map((group) => (
                      <GroupRow
                        key={group.id}
                        group={group}
                        bots={bots}
                        isSelected={group.id === selectedGroupId}
                        isPinned={false}
                        onSelect={() => handleSelectGroup(group.id)}
                        onTogglePin={() => onTogglePin?.(group.id)}
                        t={t}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

interface BotRowProps {
  readonly bot: BotSummary;
  readonly isSelected: boolean;
  readonly isPinned: boolean;
  readonly isWorking?: boolean | undefined;
  readonly hasUnread?: boolean | undefined;
  readonly onSelect: () => void;
  readonly onTogglePin?: (() => void) | undefined;
  readonly onEditBot?: (() => void) | undefined;
  readonly onAddToSwarm?: (() => void) | undefined;
  readonly t: (key: any, values?: any) => string;
}

const BotRow: React.FC<BotRowProps> = ({
  bot,
  isSelected,
  isPinned,
  isWorking = false,
  hasUnread = false,
  onSelect,
  onTogglePin,
  onEditBot,
  onAddToSwarm,
  t,
}) => (
  <div
    data-testid={`bot-row-${bot.id}`}
    className={`group relative flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-all ${
      isSelected
        ? 'bg-zv-overlay border border-zv-line-accent shadow-zv-sm'
        : 'hover:bg-zv-hover border border-transparent'
    }`}
  >
    <button
      type="button"
      data-testid={`bot-btn-${bot.id}`}
      onClick={onSelect}
      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
    >
      <div className="shrink-0 relative">
        <ProceduralAvatar
          size={34}
          name={bot.name}
          shape={bot.shape}
          color={bot.color}
          motion={isWorking ? 'stage' : 'idle'}
          mood={isWorking ? 'thinking' : 'idle'}
          showWorkingBadge={isWorking}
        />
      </div>
      <div className="flex flex-col min-w-0 flex-1 pr-1">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[12.5px] font-semibold text-zv-primary truncate">
            {bot.name}
          </span>
          {hasUnread && (
            <span
              className="w-2 h-2 rounded-full shrink-0 bg-zv-accent"
              aria-hidden="true"
            />
          )}
        </div>
        <span className="text-[11px] text-zv-muted truncate">
          {bot.role || `@${bot.id}`}
          <span className="sr-only">@{bot.id}</span>
        </span>
      </div>
    </button>

    {/* Hover Actions: Overlay on right so name & description use full width at rest */}
    <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-lg bg-zv-raised/95 px-1 py-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus-within:opacity-100 focus-within:pointer-events-auto transition-opacity">
      {onTogglePin && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin();
          }}
          className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            isPinned
              ? 'text-zv-accent hover:text-zv-primary'
              : 'text-zv-muted hover:text-zv-primary hover:bg-zv-raised'
          }`}
          title={isPinned ? t('bots.sidebar.unpin') : t('bots.sidebar.pin')}
        >
          <IconPin size={11} className={isPinned ? 'rotate-45' : ''} />
        </button>
      )}

      {onEditBot && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEditBot();
          }}
          className="w-5 h-5 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-raised transition-colors cursor-pointer shrink-0"
          title={t('bots.sidebar.edit')}
          data-testid={`edit-bot-${bot.id}`}
        >
          <IconPencil size={11} />
        </button>
      )}

      <Menu
        align="end"
        trigger={({ ref: menuRef, ...restTriggerProps }) => (
          <button
            ref={menuRef as any}
            {...restTriggerProps}
            type="button"
            className="w-5 h-5 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-raised transition-colors cursor-pointer shrink-0"
            title={t('bots.card.actions')}
          >
            <IconChevronRight size={12} className="rotate-0" />
            <span className="sr-only">{t('bots.card.actions')}</span>
          </button>
        )}
      >
        <MenuItem
          icon="chrome.message-circle"
          onSelect={onSelect}
        >
          {t('common.chat')}
        </MenuItem>
        {onEditBot && (
          <MenuItem
            icon="chrome.pencil"
            onSelect={onEditBot}
          >
            {t('bots.sidebar.edit')}
          </MenuItem>
        )}
        {onAddToSwarm && (
          <MenuItem
            icon="chrome.users"
            onSelect={onAddToSwarm}
          >
            {t('bots.card.dispatch')}
          </MenuItem>
        )}
      </Menu>
    </div>
  </div>
);

interface GroupRowProps {
  readonly group: BotGroupSummary;
  readonly bots: readonly BotSummary[];
  readonly isSelected: boolean;
  readonly isPinned: boolean;
  readonly onSelect: () => void;
  readonly onTogglePin?: () => void;
  readonly t: (key: any, values?: any) => string;
}

const GroupRow: React.FC<GroupRowProps> = ({
  group,
  bots,
  isSelected,
  isPinned,
  onSelect,
  onTogglePin,
  t,
}) => {
  const members = useMemo(
    () =>
      group.memberIds.map((id) => {
        const found = bots.find((b) => b.id === id);
        return {
          id,
          name: found?.name || id,
          shape: found?.shape,
          color: found?.color,
        };
      }),
    [group.memberIds, bots],
  );

  return (
    <div
      data-testid={`group-row-${group.id}`}
      className={`group flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg transition-all ${
        isSelected
          ? 'bg-zv-overlay border border-zv-line-accent shadow-zv-sm'
          : 'hover:bg-zv-hover border border-transparent'
      }`}
    >
      <button
        type="button"
        data-testid={`group-btn-${group.id}`}
        onClick={onSelect}
        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
      >
        <div className="shrink-0 relative">
          <ChannelClusterAvatar members={members} size={28} />
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[12px] font-semibold text-zv-primary truncate">
              {group.title}
            </span>
          </div>
          <span className="text-[10.5px] text-zv-muted truncate">
            {t('bots.sidebar.members', { count: group.memberIds.length })}
          </span>
        </div>
      </button>

      {/* Hover Actions: Pin */}
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        {onTogglePin && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin();
            }}
            className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              isPinned
                ? 'text-zv-accent hover:text-zv-primary'
                : 'text-zv-muted hover:text-zv-primary hover:bg-zv-raised'
            }`}
            title={isPinned ? t('bots.sidebar.unpin') : t('bots.sidebar.pin')}
          >
            <IconPin size={11} className={isPinned ? 'rotate-45' : ''} />
          </button>
        )}

        <Menu
          align="end"
          trigger={({ ref: menuRef, ...restTriggerProps }) => (
            <button
              ref={menuRef as any}
              {...restTriggerProps}
              type="button"
              className="w-5 h-5 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-raised transition-colors cursor-pointer shrink-0"
              title={t('bots.card.actions')}
            >
              <IconChevronRight size={12} className="rotate-0" />
              <span className="sr-only">{t('bots.card.actions')}</span>
            </button>
          )}
        >
          <MenuItem
            icon="chrome.message-circle"
            onSelect={onSelect}
          >
            {t('common.chat')}
          </MenuItem>
        </Menu>
      </div>
    </div>
  );
};
