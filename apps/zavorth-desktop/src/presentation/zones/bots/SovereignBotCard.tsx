import React from 'react';
import {
  IconMessageCircle,
  IconUsers,
  IconEdit,
  IconTrash,
  IconShieldCheck,
  IconCpu,
} from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';
import { BotAvatar } from '@zavorth/ui';
import { useTranslator } from '@zavorth/ui';

export interface SovereignBotCardProps {
  readonly bot: BotSummary;
  readonly onSpawnChat: (id: string) => void;
  readonly onAddToSwarm: (id: string) => void;
  readonly onEdit?: ((bot: BotSummary) => void) | undefined;
  readonly onDelete?: ((id: string) => void) | undefined;
}

export const SovereignBotCard: React.FC<SovereignBotCardProps> = ({
  bot,
  onSpawnChat,
  onAddToSwarm,
  onEdit,
  onDelete,
}) => {
  const t = useTranslator();
  const tools = bot.allowedTools || [];
  const visibleTools = tools.slice(0, 3);
  const remainingTools = tools.length - visibleTools.length;

  return (
    <div
      className="group flex flex-col justify-between rounded-2xl border border-zv-line bg-zv-raised/70 hover:bg-zv-raised hover:border-zv-line-accent p-4 transition-all shadow-xs hover:shadow-md select-none text-zv-primary relative overflow-hidden"
      data-testid={`sovereign-bot-card-${bot.id}`}
    >
      <div>
        {/* Card Header: Living Avatar + Info + Role Badge */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Living Avatar (Grok AI Orb or Expressive Bloub Face) */}
            <div className="relative shrink-0">
              <BotAvatar
                look={bot.look || 'orb'}
                avatar={bot.avatar}
                name={bot.name}
                seed={bot.id}
                shape={bot.shape}
                color={bot.color}
                orbPalette={bot.orbPalette}
                orbState={bot.presence === 'busy' ? 'working' : bot.presence === 'active' ? 'listening' : 'idle'}
                size={44}
              />
              {/* Presence Indicator Dot */}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-zv-canvas ${
                  bot.presence === 'busy'
                    ? 'bg-zv-warning-solid animate-pulse'
                    : bot.presence === 'active'
                    ? 'bg-zv-success-solid'
                    : 'bg-zv-muted'
                }`}
                title={`Status: ${bot.presence}`}
              />
            </div>

            <div className="min-w-0 flex flex-col">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[13px] font-semibold text-zv-primary truncate">
                  {bot.name}
                </h3>
              </div>
              <span className="text-[11px] font-mono text-zv-accent truncate">@{bot.id}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[9.5px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-zv-sunken border border-zv-line text-zv-secondary font-mono">
              {bot.composition}
            </span>
          </div>
        </div>

        {/* Role & Mandate Description */}
        <p className="text-[12px] leading-relaxed text-zv-secondary line-clamp-2 mb-3">
          {bot.mandate || bot.role}
        </p>

        {/* Specs Badges: Model & Isolation */}
        <div className="flex items-center gap-1.5 flex-wrap mb-3 text-[10.5px] font-mono">
          {bot.modelPreference && (
            <span className="px-2 py-0.5 rounded bg-zv-overlay border border-zv-line text-zv-secondary flex items-center gap-1">
              <IconCpu size={11} className="text-zv-accent" />
              <span>{bot.modelPreference}</span>
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-zv-overlay border border-zv-line text-zv-muted flex items-center gap-1">
            <IconShieldCheck size={11} className="text-zv-success" />
            <span>iso: {bot.isolationMode}</span>
          </span>
        </div>

        {/* Tools badges */}
        {tools.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap mb-4">
            {visibleTools.map((t) => (
              <span
                key={t}
                className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken border border-zv-line-subtle text-zv-muted"
              >
                {t}
              </span>
            ))}
            {remainingTools > 0 && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken text-zv-disabled font-semibold">
                +{remainingTools}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Footer Action Buttons */}
      <div className="flex items-center justify-between pt-3 border-t border-zv-line/70 mt-auto">
        <div className="flex items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={() => onEdit(bot)}
              className="p-1.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover rounded-lg transition-colors cursor-pointer"
              title={t('bots.card.editPersona')}
            >
              <IconEdit size={14} />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(bot.id)}
              className="p-1.5 text-zv-muted hover:text-zv-danger hover:bg-zv-hover rounded-lg transition-colors cursor-pointer"
              title={t('bots.card.decommission')}
            >
              <IconTrash size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onAddToSwarm(bot.id)}
            className="h-7 px-2.5 rounded-lg bg-zv-sunken hover:bg-zv-hover border border-zv-line text-zv-secondary hover:text-zv-primary text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            title={t('bots.card.dispatch')}
          >
            <IconUsers size={12} />
            <span>{t('sidebar.botSwarm')}</span>
          </button>

          <button
            type="button"
            onClick={() => onSpawnChat(bot.id)}
            className="h-7 px-3 rounded-lg bg-zv-accent-soft text-zv-accent border border-zv-line-accent hover:bg-zv-accent-hover hover:text-zv-accent-contrast text-[11px] font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            title={t('bots.card.spawnSession')}
          >
            <IconMessageCircle size={12} />
            <span>{t('common.chat')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
