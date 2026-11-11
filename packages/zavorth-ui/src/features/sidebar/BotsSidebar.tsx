import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconPlus,
  IconRobot,
  IconDatabase,
  IconShield,
  IconCloud,
  IconWorld,
  IconSparkles,
  IconTerminal2,
  IconMessageCircle,
  IconUsers,
  IconInfoCircle,
  IconX,
} from '@tabler/icons-react';
import type { BotSummary, BotComposition, BotAvatarKind } from './types';
import { BotAvatar } from '../bots/BotAvatar';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<BotFilterTab>('all');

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
          (b.allowedTools && b.allowedTools.some((t) => t.toLowerCase().includes(q)))
      );
    }

    return list;
  }, [bots, activeTab, searchQuery]);

  const renderAvatarIcon = (kind: BotAvatarKind) => {
    switch (kind) {
      case 'database':
        return <IconDatabase size={15} className="text-zv-success" />;
      case 'shield':
        return <IconShield size={15} className="text-zv-warning" />;
      case 'cloud':
        return <IconCloud size={15} className="text-zv-info" />;
      case 'globe':
        return <IconWorld size={15} className="text-zv-info" />;
      case 'sparkles':
        return <IconSparkles size={15} className="text-zv-violet" />;
      case 'terminal':
        return <IconTerminal2 size={15} className="text-zv-success" />;
      case 'bot':
      default:
        return <IconRobot size={15} className="text-zv-accent" />;
    }
  };

  const renderPresenceDot = (presence: 'idle' | 'active' | 'busy') => {
    const map = {
      idle: 'bg-zv-muted',
      active: 'bg-zv-success-solid ring-1 ring-zv-success',
      busy: 'bg-zv-warning-solid animate-pulse',
    };
    return (
      <span
        className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-zv-canvas ${map[presence]}`}
        title={`Status: ${presence}`}
      />
    );
  };

  return (
    <div className="flex flex-col h-full select-none" data-testid="bots-sidebar">
      {/* Header controls: Search & New Bot button */}
      <div className="px-2 pt-2 pb-1.5 flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 flex items-center">
            <IconSearch size={13} className="absolute left-2 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bots & personas..."
              className="w-full h-7 pl-7 pr-6 rounded-md bg-zv-raised border border-zv-line text-[12px] text-zv-primary placeholder:text-zv-disabled focus:border-zv-line-violet outline-none transition-colors"
              data-testid="bots-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 p-0.5 text-zv-muted hover:text-zv-primary"
              >
                <IconX size={12} />
              </button>
            )}
          </div>

          {onCreateBot && (
            <button
              type="button"
              onClick={onCreateBot}
              className="h-7 px-2 rounded-md bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[11.5px] font-medium flex items-center gap-1 shrink-0"
              title="Create new Bot Persona"
            >
              <IconPlus size={13} />
              <span>Forge</span>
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
              className={`px-2 py-0.5 rounded-full whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-zv-violet-soft text-zv-violet border border-zv-line-violet font-medium'
                  : 'text-zv-muted hover:text-zv-primary hover:bg-zv-hover'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bots Cards List */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col gap-2 scrollbar-none">
        {filteredBots.map((bot) => {
          const isSelected = bot.id === selectedBotId;

          return (
            <div
              key={bot.id}
              onClick={() => onSelectBot?.(bot.id)}
              className={`p-2.5 rounded-lg border transition-all text-left flex flex-col gap-2 group cursor-pointer ${
                isSelected
                  ? 'bg-zv-overlay border-zv-line-violet shadow-zv-sm ring-1 ring-zv-line-violet'
                  : 'bg-zv-raised/70 border-zv-line hover:border-zv-line-violet hover:bg-zv-hover'
              }`}
              data-testid={`bot-card-${bot.id}`}
            >
              {/* Top row: Avatar + Identity + Composition Badge */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="relative w-7 h-7 flex items-center justify-center shrink-0">
                    <BotAvatar
                      look={bot.look}
                      avatar={bot.avatar}
                      name={bot.name}
                      seed={bot.id}
                      shape={bot.shape}
                      color={bot.color}
                      orbPalette={bot.orbPalette}
                      size={28}
                    />
                    {renderPresenceDot(bot.presence)}
                  </div>

                  <div className="min-w-0 flex flex-col">
                    <span className="text-[12px] font-semibold text-zv-primary truncate">
                      {bot.name}
                    </span>
                    <span className="text-[10px] font-mono text-zv-violet truncate">@{bot.id}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[9.5px] uppercase font-mono px-1.5 py-0.5 rounded bg-zv-canvas text-zv-secondary border border-zv-line">
                    {bot.composition}
                  </span>
                </div>
              </div>

              {/* Role summary */}
              <p className="text-[11.5px] text-zv-secondary line-clamp-2 leading-relaxed">
                {bot.role}
              </p>

              {/* Metadata tags */}
              <div className="flex items-center flex-wrap gap-1 text-[10px]">
                {bot.modelPreference && (
                  <span className="px-1.5 py-0.2 rounded bg-zv-canvas text-zv-muted border border-zv-line font-mono">
                    {bot.modelPreference}
                  </span>
                )}
                {bot.isolationMode && (
                  <span className="px-1.5 py-0.2 rounded bg-zv-canvas text-zv-muted border border-zv-line font-mono">
                    {bot.isolationMode}
                  </span>
                )}
                {bot.allowedTools && bot.allowedTools.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-zv-canvas text-zv-disabled border border-zv-line">
                    {bot.allowedTools.length} tools
                  </span>
                )}
              </div>

              {/* Action Buttons Row */}
              <div className="flex items-center justify-between pt-1 border-t border-zv-line/60">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSpawnBotSession(bot.id);
                    }}
                    className="h-6 px-2 rounded bg-zv-canvas hover:bg-zv-hover border border-zv-line text-zv-primary text-[11px] font-medium flex items-center gap-1 transition-colors"
                    title="Start session with this bot"
                  >
                    <IconMessageCircle size={12} className="text-zv-violet" />
                    <span>Chat</span>
                  </button>

                  {onAddToSwarm && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToSwarm(bot.id);
                      }}
                      className="h-6 px-2 rounded bg-zv-canvas hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[11px] flex items-center gap-1 transition-colors"
                      title="Add to active Swarm collaboration"
                    >
                      <IconUsers size={12} />
                      <span>Swarm</span>
                    </button>
                  )}
                </div>

                {onInspectBot && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onInspectBot(bot.id);
                    }}
                    className="p-1 text-zv-muted hover:text-zv-primary rounded transition-colors"
                    title="View persona details & system prompt"
                  >
                    <IconInfoCircle size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredBots.length === 0 && (
          <div className="flex flex-col items-center justify-center p-6 text-center text-zv-muted gap-2">
            <span className="text-[12px]">No bots found</span>
            {onCreateBot && (
              <button
                type="button"
                onClick={onCreateBot}
                className="mt-1 h-6 px-2.5 rounded bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[11.5px] flex items-center gap-1"
              >
                <IconPlus size={12} />
                <span>Create Bot Persona</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
