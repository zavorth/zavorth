import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { IconDotsVertical, IconPlus, IconRobot, IconSearch, IconArrowLeft } from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import { HoldButton, ProceduralAvatar, Menu, MenuItem, MenuSeparator, useToast, useTranslator } from '@zavorth/ui';
import { botsStore, spawnBotSession, addBotToSwarm, saveBot, deleteBot } from '@/core/session/SessionBus';
import { requestBotConversationDm } from '@/core/conversation/ConversationStore';
import { activeSurfaceStore } from '@/core/shell/SurfaceBus';
import { BotForgeModal } from './BotForgeModal';

export interface BotsStudioViewProps {
  readonly onNavigateBack?: (() => void) | undefined;
  readonly className?: string | undefined;
}

/**
 * Bots studio.
 *
 * One flat roster of compact rows. The row opens the agent chat; the
 * secondary actions live behind a single menu trigger, so a list of twenty
 * agents still reads as a list and not as a wall of buttons.
 */
export const BotsStudioView: React.FC<BotsStudioViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const toast = useToast();
  const bots = useStore(botsStore);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingBot, setEditingBot] = useState<BotSummary | undefined>(undefined);
  const [isForgeOpen, setIsForgeOpen] = useState(false);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  const filteredBots = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return bots;
    return bots.filter(
      (bot: BotSummary) =>
        bot.name.toLowerCase().includes(query) ||
        bot.id.toLowerCase().includes(query) ||
        bot.role.toLowerCase().includes(query) ||
        (bot.allowedTools ?? []).some((tool: string) => tool.toLowerCase().includes(query)),
    );
  }, [bots, searchQuery]);

  const handleOpenForge = (botToEdit?: BotSummary): void => {
    setEditingBot(botToEdit);
    setIsForgeOpen(true);
  };

  const handleSaveBot = (bot: BotSummary): void => {
    saveBot(bot);
    setIsForgeOpen(false);
    setEditingBot(undefined);
  };

  const handleSpawnChat = (botId: string): void => {
    void spawnBotSession(botId);
    activeSurfaceStore.set('workspace');
  };

  const handleDeleteBot = (botId: string): void => {
    deleteBot(botId);
    setConfirmingDeleteId(null);
  };

  return (
    <div
      className={`flex flex-col h-full w-full bg-zv-canvas text-zv-primary overflow-hidden select-none ${className}`}
      data-testid="bots-studio-view"
    >
      {/* Header */}
      <header className="h-12 shrink-0 px-4 border-b border-zv-line bg-zv-raised/50 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              title={t('bots.studio.returnToWorkspace')}
            >
              <IconArrowLeft size={16} />
            </button>
          )}

          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 shrink-0 rounded-lg bg-zv-accent-soft border border-zv-line-accent flex items-center justify-center text-zv-accent">
              <IconRobot size={16} />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-zv-primary tracking-wide truncate">
                {t('bots.studio.title')}
              </h1>
              <p className="text-[11px] text-zv-muted truncate">{t('bots.studio.description')}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleOpenForge()}
          className="h-8 px-3.5 rounded-xl bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-sm font-semibold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
        >
          <IconPlus size={14} stroke={2.5} />
          <span>{t('bots.studio.forgeBot')}</span>
        </button>
      </header>

      {/* Search */}
      <div className="px-4 py-2 border-b border-zv-line bg-zv-raised/20">
        <div className="relative max-w-md">
          <IconSearch size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zv-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder={t('bots.studio.search')}
            className="w-full h-8 pl-8 pr-3 rounded-lg bg-zv-sunken border border-zv-line text-sm text-zv-primary placeholder-zv-muted outline-none focus:border-zv-accent transition-colors"
          />
        </div>
      </div>

      {/* Roster */}
      <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
        {filteredBots.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-zv-muted gap-2">
            <IconRobot size={36} className="text-zv-disabled" />
            <h3 className="text-sm font-semibold text-zv-primary">{t('bots.studio.empty')}</h3>
            <p className="text-xs text-zv-secondary max-w-sm">
              {searchQuery
                ? t('bots.studio.emptySearch', { query: searchQuery })
                : t('bots.studio.emptyBody')}
            </p>
            <button
              type="button"
              onClick={() => handleOpenForge()}
              className="mt-2 h-8 px-3.5 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <IconPlus size={13} />
              <span>{t('bots.studio.forgeFirst')}</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col">
            {filteredBots.map((bot: BotSummary) => (
              <div
                key={bot.id}
                className="group flex items-center gap-2.5 px-2 py-1.5 rounded-md hover:bg-zv-hover transition-colors"
                data-testid={`bot-row-${bot.id}`}
              >
                <button
                  type="button"
                  onClick={() => handleSpawnChat(bot.id)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <ProceduralAvatar
                    size={30}
                    name={bot.name}
                    shape={bot.shape}
                    color={bot.color}
                  />
                  <span className="text-[13px] font-medium text-zv-primary truncate max-w-[180px]">
                    {bot.name}
                  </span>
                  <span className="text-[11.5px] text-zv-secondary truncate flex-1 min-w-0">
                    {bot.role}
                  </span>
                </button>

                {confirmingDeleteId === bot.id ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <HoldButton
                      data-testid={`hold-delete-bot-${bot.id}`}
                      onConfirm={() => handleDeleteBot(bot.id)}
                      holdDurationMs={800}
                    >
                      {t('bots.card.decommission')}
                    </HoldButton>
                    <button
                      type="button"
                      onClick={() => setConfirmingDeleteId(null)}
                      className="px-2 py-1 text-[11px] text-zv-muted hover:text-zv-primary rounded-full hover:bg-zv-hover transition-colors cursor-pointer"
                    >
                      {t('action.cancel')}
                    </button>
                  </div>
                ) : (
                <Menu
                  align="end"
                  trigger={({ ref: menuRef, ...restTriggerProps }) => (
                    <button
                      ref={menuRef as React.Ref<HTMLButtonElement>}
                      {...restTriggerProps}
                      type="button"
                      className="w-6 h-6 rounded flex items-center justify-center text-zv-muted hover:text-zv-primary hover:bg-zv-raised opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                      title={t('bots.card.actions')}
                    >
                      <IconDotsVertical size={13} />
                      <span className="sr-only">{t('bots.card.actions')}</span>
                    </button>
                  )}
                >
                  <MenuItem
                    icon="chrome.message-circle"
                    onSelect={() => handleSpawnChat(bot.id)}
                  >
                    {t('common.chat')}
                  </MenuItem>
                  <MenuItem
                    icon="chrome.users"
                    onSelect={() => {
                      addBotToSwarm(bot.id);
                      requestBotConversationDm(bot.id, bot.name);
                      activeSurfaceStore.set('conversations');
                      toast.info(`${bot.name} — ${t('bots.card.dispatch')}`);
                    }}
                  >
                    {t('bots.card.dispatch')}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem
                    icon="chrome.pencil"
                    onSelect={() => handleOpenForge(bot)}
                  >
                    {t('bots.card.editPersona')}
                  </MenuItem>
                  <MenuItem
                    icon="chrome.trash"
                    onSelect={() => setConfirmingDeleteId(bot.id)}
                  >
                    {t('bots.card.decommission')}
                  </MenuItem>
                </Menu>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <BotForgeModal
        isOpen={isForgeOpen}
        initialBot={editingBot}
        onClose={() => {
          setIsForgeOpen(false);
          setEditingBot(undefined);
        }}
        onSave={handleSaveBot}
      />
    </div>
  );
};
