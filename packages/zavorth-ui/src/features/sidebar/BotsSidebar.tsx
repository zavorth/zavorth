import React, { useMemo, useState } from 'react';
import { IconSearch, IconPlus, IconRobot, IconChevronRight, IconX } from '@tabler/icons-react';
import type { BotSummary } from '../sidebar/types';
import { useTranslator } from '../../i18n';
import { ProceduralAvatar } from '../bots/ProceduralAvatar';
import { Menu, MenuItem, MenuSeparator } from '../../primitives';

export interface BotsSidebarProps {
  readonly bots: readonly BotSummary[];
  readonly selectedBotId?: string | undefined;
  readonly onSelectBot?: ((id: string) => void) | undefined;
  readonly onSpawnBotSession: (id: string) => void;
  readonly onAddToSwarm?: ((id: string) => void) | undefined;
  readonly onCreateBot?: (() => void) | undefined;
  readonly onOpenStudio?: (() => void) | undefined;
}

/**
 * Bots rail.
 *
 * A single flat list of agents. The row opens the agent chat; the secondary
 * actions live behind one menu trigger, so the rail stays a list.
 */
export const BotsSidebar: React.FC<BotsSidebarProps> = ({
  bots,
  selectedBotId,
  onSelectBot,
  onSpawnBotSession,
  onAddToSwarm,
  onCreateBot,
  onOpenStudio,
}) => {
  const t = useTranslator();
  const [searchQuery, setSearchQuery] = useState('');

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

  const handleSelect = (id: string): void => {
    onSelectBot?.(id);
    onSpawnBotSession(id);
  };

  return (
    <div className="flex flex-col h-full select-none" data-testid="bots-sidebar">
      {/* Header: studio link and create action */}
      <div className="px-3 pt-2 pb-1.5 flex items-center gap-1.5">
        {onOpenStudio && (
          <button
            type="button"
            onClick={onOpenStudio}
            className="h-7 flex-1 px-2 rounded-md flex items-center justify-between transition-colors text-[12.5px] cursor-pointer bg-zv-raised/60 border border-zv-line text-zv-secondary hover:bg-zv-hover hover:text-zv-primary"
            title={t('sidebar.botStudioHint')}
            data-testid="bots-open-studio"
          >
            <span className="flex items-center gap-2 min-w-0">
              <IconRobot size={14} className="text-zv-accent shrink-0" />
              <span className="font-medium truncate">{t('sidebar.botStudio')}</span>
            </span>
            <IconChevronRight size={12} className="shrink-0" />
          </button>
        )}

        {onCreateBot && (
          <button
            type="button"
            onClick={onCreateBot}
            className="h-7 w-7 shrink-0 rounded-md flex items-center justify-center transition-colors text-zv-secondary hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
            title={t('sidebar.botCreate')}
            data-testid="bots-create-bot"
          >
            <IconPlus size={14} />
          </button>
        )}
      </div>

      {/* Search */}
      <div className="px-3 pb-2">
        <div className="relative">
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
      </div>

      {/* Roster */}
      <div className="flex-1 overflow-y-auto px-2 py-1 flex flex-col scrollbar-thin">
        {visibleBots.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center text-zv-muted gap-2">
            <IconRobot size={28} className="text-zv-disabled" />
            <p className="text-xs text-zv-secondary">{t('sidebar.botNoneFound')}</p>
          </div>
        ) : (
          visibleBots.map((bot) => {
            const isSelected = bot.id === selectedBotId;
            return (
              <div
                key={bot.id}
                data-testid={`bot-row-${bot.id}`}
                className={`group flex items-center gap-2 px-2 py-1 rounded-md transition-colors ${
                  isSelected
                    ? 'bg-zv-overlay border border-zv-line-accent'
                    : 'hover:bg-zv-hover border border-transparent'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelect(bot.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <ProceduralAvatar
                    size={26}
                    name={bot.name}
                    shape={bot.shape}
                    color={bot.color}
                  />
                  <span className="text-[12.5px] font-medium text-zv-primary truncate flex-1">
                    {bot.name}
                  </span>
                  <span className="text-[10px] font-mono text-zv-muted truncate max-w-[80px]">
                    @{bot.id}
                  </span>
                </button>

                <Menu
                  align="end"
                  trigger={({ ref: menuRef, ...restTriggerProps }) => (
                    <button
                      ref={menuRef as any}
                      {...restTriggerProps}
                      type="button"
                      className="w-5 h-5 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-raised opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                      title={t('bots.card.actions')}
                    >
                      <IconChevronRight size={12} className="rotate-0" />
                      <span className="sr-only">{t('bots.card.actions')}</span>
                    </button>
                  )}
                >
                  <MenuItem
                    icon="chrome.message-circle"
                    onSelect={() => handleSelect(bot.id)}
                  >
                    {t('common.chat')}
                  </MenuItem>
                  {onAddToSwarm && (
                    <MenuItem
                      icon="chrome.users"
                      onSelect={() => onAddToSwarm(bot.id)}
                    >
                      {t('bots.card.dispatch')}
                    </MenuItem>
                  )}
                </Menu>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
