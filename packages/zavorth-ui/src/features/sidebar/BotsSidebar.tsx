import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconPlus,
  IconFolder,
  IconChevronRight,
  IconChevronDown,
  IconMessageCircle,
  IconUsers,
  IconX,
  IconClock,
} from '@tabler/icons-react';
import type { BotSummary, BotComposition } from './types';
import { useTranslator } from '../../i18n';
import { BloubAvatar } from '../bots/BloubAvatar';
import { ChannelClusterAvatar } from '../bots/ChannelClusterAvatar';

export interface BotsSidebarProps {
  readonly bots: readonly BotSummary[];
  readonly selectedBotId?: string | undefined;
  readonly onSelectBot?: ((id: string) => void) | undefined;
  readonly onSpawnBotSession: (id: string) => void;
  readonly onAddToSwarm?: ((id: string) => void) | undefined;
  readonly onInspectBot?: ((id: string) => void) | undefined;
  readonly onCreateBot?: (() => void) | undefined;
}

type BotFilterTab = 'all' | 'specialist' | 'swarm' | 'verifier' | 'background';

export const BotsSidebar: React.FC<BotsSidebarProps> = ({
  bots,
  selectedBotId,
  onSelectBot,
  onSpawnBotSession,
  onAddToSwarm,
  onInspectBot,
  onCreateBot,
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<BotFilterTab>('all');
  const [isLaunchOpen, setIsLaunchOpen] = useState(true);

  const filteredBots = useMemo(() => {
    let list = bots;

    if (activeTab === 'specialist') {
      list = list.filter((b) => b.composition === 'specialist' || b.composition === 'executor');
    } else if (activeTab === 'swarm') {
      list = list.filter((b) => b.composition === 'swarm' || b.composition === 'team');
    } else if (activeTab === 'verifier') {
      list = list.filter(
        (b) => b.composition === 'verifier' || b.composition === 'critic' || b.composition === 'observer'
      );
    } else if (activeTab === 'background') {
      list = list.filter((b) => b.composition === 'background' || b.composition === 'kanban');
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.id.toLowerCase().includes(q) ||
          b.role.toLowerCase().includes(q) ||
          (b.allowedTools && b.allowedTools.some((to) => to.toLowerCase().includes(q)))
      );
    }

    return list;
  }, [bots, activeTab, searchQuery]);

  // Specific OpenBot categories
  const needsYouBot = useMemo(() => bots.find((b) => b.id === 'atlas'), [bots]);
  const unreadBots = useMemo(
    () => bots.filter((b) => ['pulse', 'forge', 'scout'].includes(b.id)),
    [bots]
  );
  const clusterMembers = useMemo(
    () =>
      [
        { id: 'atlas', name: 'Atlas', shape: 'diamond', color: '#f97316', mood: 'curious' as const },
        { id: 'pulse', name: 'Pulse', shape: 'cloud', color: '#8b5cf6', mood: 'curious' as const },
        { id: 'forge', name: 'Forge', shape: 'squircle', color: '#10b981', mood: 'curious' as const },
        { id: 'scout', name: 'Scout', shape: 'crystal', color: '#0ea5e9', mood: 'curious' as const },
      ],
    []
  );

  const handleSelect = (id: string) => {
    onSelectBot?.(id);
    onSpawnBotSession(id);
  };

  return (
    <div className="flex flex-col h-full select-none" data-testid="bots-sidebar">
      {/* Header Search & Filter */}
      <div className="px-3 pt-2 pb-1.5 flex flex-col gap-2">
        <div className="relative flex items-center">
          <IconSearch size={13} className="absolute left-2.5 text-zv-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('sidebar.botSearchPlaceholder')}
            className="w-full h-7 pl-7 pr-6 rounded-lg bg-zv-raised/70 border border-zv-line text-[12px] text-zv-primary placeholder:text-zv-disabled focus:border-zv-line-accent outline-none transition-colors"
            data-testid="bots-search-input"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1.5 p-0.5 text-zv-muted hover:text-zv-primary cursor-pointer"
            >
              <IconX size={12} />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-0.5 text-[10.5px]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'specialist', label: 'Specialists' },
              { id: 'swarm', label: 'Swarm' },
              { id: 'verifier', label: 'Verifiers' },
              { id: 'background', label: 'Background' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-2.5 py-0.5 rounded-full whitespace-nowrap transition-colors cursor-pointer border ${
                activeTab === tab.id
                  ? 'bg-zv-overlay text-zv-primary border-zv-line-accent font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover border-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Bot Items List (OpenBot Parity Layout) */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-3 scrollbar-thin">
        {/* SECTION 1: Precisa de você (1) */}
        {activeTab === 'all' && !searchQuery.trim() && needsYouBot && (
          <div className="flex flex-col gap-1">
            <div className="px-2 py-1 flex items-center justify-between text-[11px] font-semibold text-zv-secondary">
              <div className="flex items-center gap-1.5">
                <span>{t('team.needsYou')}</span>
                <span className="w-4 h-4 rounded-full bg-amber-500/20 text-amber-500 border border-amber-500/30 text-[9.5px] font-mono flex items-center justify-center font-bold">
                  1
                </span>
              </div>
            </div>

            <div
              data-testid={`bot-card-${needsYouBot.id}`}
              onClick={() => handleSelect(needsYouBot.id)}
              className={`p-2 rounded-xl transition-all text-left flex items-center justify-between gap-2.5 group cursor-pointer border ${
                selectedBotId === needsYouBot.id
                  ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                  : 'hover:bg-zv-hover border-transparent'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <BloubAvatar
                  size={32}
                  name={needsYouBot.name}
                  shape={needsYouBot.shape}
                  color={needsYouBot.color}
                  mood="curious"
                />
                <div className="min-w-0 flex flex-col">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12.5px] font-semibold text-zv-primary truncate">
                      {needsYouBot.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-raised border border-zv-line text-zv-muted font-medium">
                      {needsYouBot.role}
                    </span>
                  </div>
                  <span className="text-[11px] text-zv-muted truncate">
                    Which channels should the launch use?
                  </span>
                </div>
              </div>

              <div className="shrink-0 flex items-center gap-1">
                <IconClock size={13} className="text-amber-500" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelect(needsYouBot.id);
                  }}
                  className="hidden"
                >
                  {t('common.chat')}</button>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: Não lidas (3) */}
        {activeTab === 'all' && !searchQuery.trim() && unreadBots.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="px-2 py-1 flex items-center justify-between text-[11px] font-semibold text-zv-secondary">
              <div className="flex items-center gap-1.5">
                <span>{t('team.unread')}</span>
                <span className="w-4 h-4 rounded-full bg-zv-violet-soft text-zv-violet border border-zv-line-violet text-[9.5px] font-mono flex items-center justify-center font-bold">
                  {unreadBots.length}
                </span>
              </div>
            </div>

            {unreadBots.map((bot) => (
              <div
                key={bot.id}
                data-testid={`bot-card-${bot.id}`}
                onClick={() => handleSelect(bot.id)}
                className={`p-2 rounded-xl transition-all text-left flex items-center justify-between gap-2.5 group cursor-pointer border ${
                  selectedBotId === bot.id
                    ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                    : 'hover:bg-zv-hover border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BloubAvatar
                    size={32}
                    name={bot.name}
                    shape={bot.shape}
                    color={bot.color}
                    mood="curious"
                  />
                  <div className="min-w-0 flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-zv-primary truncate">
                        {bot.name}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-raised border border-zv-line text-zv-muted font-medium">
                        {bot.role}
                      </span>
                    </div>
                    <span className="text-[11px] text-zv-muted truncate">
                      {bot.id === 'pulse'
                        ? 'Mentions of agent teams around...'
                        : bot.id === 'forge'
                        ? 'PR #412 is ready: clean typing...'
                        : 'Two competitors changed timing...'}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded-full bg-zv-violet text-white text-[9px] font-bold flex items-center justify-center">
                    1
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelect(bot.id);
                    }}
                    className="hidden"
                  >
                    {t('common.chat')}</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* SECTION 3: Launch Folder (Team Channel) */}
        {activeTab === 'all' && !searchQuery.trim() && (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setIsLaunchOpen((p) => !p)}
              className="px-2 py-1 flex items-center justify-between text-[11px] font-semibold text-zv-secondary hover:text-zv-primary cursor-pointer"
            >
              <div className="flex items-center gap-1.5">
                <IconFolder size={13} className="text-zv-muted" />
                <span>Launch</span>
              </div>
              {isLaunchOpen ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
            </button>

            {isLaunchOpen && (
              <div
                data-testid="bot-card-launch-channel"
                onClick={() => handleSelect('launch-channel')}
                className={`p-2 rounded-xl transition-all text-left flex items-center justify-between gap-2.5 group cursor-pointer border ${
                  selectedBotId === 'launch-channel'
                    ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                    : 'hover:bg-zv-hover border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ChannelClusterAvatar members={clusterMembers} size={32} />
                  <div className="min-w-0 flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-zv-primary truncate">
                        launch
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-raised border border-zv-line text-zv-muted font-medium">
                        Friday launch
                      </span>
                    </div>
                    <span className="text-[11px] text-zv-muted truncate">
                      Nobody else launches on Friday...
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelect('launch-channel');
                  }}
                  className="hidden"
                >
                  {t('common.chat')}</button>
              </div>
            )}
          </div>
        )}

        {/* SECTION 4: Personas / Specialists */}
        <div className="flex flex-col gap-1">
          <div className="px-2 py-1 flex items-center justify-between text-[11px] font-semibold text-zv-secondary">
            <span>{activeTab === 'all' ? 'Experts & Guardians' : 'Filtered Bots'}</span>
            <span className="text-[10px] font-mono text-zv-muted">({filteredBots.length})</span>
          </div>

          {filteredBots.map((bot) => {
            const isSelected = bot.id === selectedBotId;
            return (
              <div
                key={bot.id}
                data-testid={`bot-card-${bot.id}`}
                onClick={() => handleSelect(bot.id)}
                className={`p-2 rounded-xl transition-all text-left flex items-center justify-between gap-2.5 group cursor-pointer border ${
                  isSelected
                    ? 'bg-zv-overlay border-zv-line-accent shadow-xs'
                    : 'hover:bg-zv-hover border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BloubAvatar
                    size={30}
                    name={bot.name}
                    shape={bot.shape}
                    color={bot.color}
                    mood="curious"
                  />
                  <div className="min-w-0 flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12.5px] font-semibold text-zv-primary truncate">
                        {bot.name}
                      </span>
                      <span className="text-[9.5px] uppercase font-mono px-1.5 py-0.2 rounded bg-zv-raised text-zv-muted border border-zv-line">
                        {bot.composition}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10.5px] font-mono text-zv-accent truncate">
                        @{bot.id}
                      </span>
                      <span className="text-[10.5px] text-zv-muted truncate">
                        • {bot.role}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSpawnBotSession(bot.id);
                    }}
                    className="h-6 px-2 rounded-md bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[10.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                    title="Start Chat"
                  >
                    <IconMessageCircle size={11} className="text-zv-accent" />
                    <span>{t('common.chat')}</span>
                  </button>
                  {onAddToSwarm && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToSwarm(bot.id);
                      }}
                      className="h-6 px-1.5 rounded-md bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[10.5px] transition-colors cursor-pointer"
                      title="Add to Swarm"
                    >
                      <IconUsers size={11} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
