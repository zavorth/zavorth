import React from 'react';
import {
  IconRobot,
  IconShield,
  IconTerminal2,
  IconSparkles,
  IconDatabase,
  IconCloud,
  IconWorld,
  IconMessageCircle,
  IconUsers,
  IconEdit,
  IconTrash,
} from '@tabler/icons-react';
import type { BotSummary } from '@zavorth/ui';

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
  const isSvgDataUri = String(bot.avatar || '').startsWith('data:image/svg+xml');

  const renderPresetAvatar = (avatar: string) => {
    switch (avatar) {
      case 'shield':
        return <IconShield size={20} className="text-zv-warning" />;
      case 'terminal':
        return <IconTerminal2 size={20} className="text-zv-success" />;
      case 'sparkles':
        return <IconSparkles size={20} className="text-zv-accent" />;
      case 'database':
        return <IconDatabase size={20} className="text-zv-file-neutral" />;
      case 'cloud':
        return <IconCloud size={20} className="text-zv-file-accent" />;
      case 'globe':
        return <IconWorld size={20} className="text-zv-accent" />;
      case 'robot':
      default:
        return <IconRobot size={20} className="text-zv-accent" />;
    }
  };

  const tools = bot.allowedTools || [];
  const visibleTools = tools.slice(0, 3);
  const remainingTools = tools.length - visibleTools.length;

  return (
    <div
      className="group flex flex-col justify-between rounded-2xl border border-zv-line bg-zv-raised/70 hover:bg-zv-raised hover:border-zv-line-accent p-4 transition-all shadow-xs hover:shadow-md select-none text-zv-primary"
      data-testid={`sovereign-bot-card-${bot.id}`}
    >
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-zv-sunken border border-zv-line flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
              {isSvgDataUri ? (
                <img
                  src={bot.avatar}
                  alt={bot.name}
                  className="w-full h-full object-contain"
                />
              ) : (
                renderPresetAvatar(bot.avatar)
              )}
            </div>

            <div className="min-w-0">
              <h3 className="text-[13px] font-semibold text-zv-primary truncate">
                {bot.name}
              </h3>
              <span className="text-[11px] font-mono text-zv-accent">@{bot.id}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-[9.5px] uppercase tracking-wider font-semibold px-2 py-0.5 rounded-full bg-zv-sunken border border-zv-line text-zv-secondary font-mono">
              {bot.composition}
            </span>
          </div>
        </div>

        {/* Role Description */}
        <p className="text-[12px] leading-relaxed text-zv-secondary line-clamp-2 mb-3">
          {bot.mandate || bot.role}
        </p>

        {/* Specs Badges: Model & Isolation */}
        <div className="flex items-center gap-1.5 flex-wrap mb-3 text-[10.5px] font-mono">
          {bot.modelPreference && (
            <span className="px-2 py-0.5 rounded bg-zv-overlay border border-zv-line text-zv-secondary">
              {bot.modelPreference}
            </span>
          )}
          <span className="px-2 py-0.5 rounded bg-zv-overlay border border-zv-line text-zv-muted">
            iso: {bot.isolationMode}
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
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken text-zv-disabled">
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
              title="Edit persona specification"
            >
              <IconEdit size={14} />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(bot.id)}
              className="p-1.5 text-zv-muted hover:text-zv-danger hover:bg-zv-danger-soft/20 rounded-lg transition-colors cursor-pointer"
              title="Delete persona"
            >
              <IconTrash size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onAddToSwarm(bot.id)}
            className="h-7 px-2.5 rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover text-zv-secondary hover:text-zv-primary text-[11px] font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            title="Deploy into active swarm room"
          >
            <IconUsers size={12} />
            <span>Swarm</span>
          </button>

          <button
            type="button"
            onClick={() => onSpawnChat(bot.id)}
            className="h-7 px-3 rounded-lg bg-zv-accent-solid text-zv-accent-contrast hover:bg-zv-accent-hover text-[11.5px] font-semibold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Start dedicated session with this persona"
          >
            <IconMessageCircle size={12} />
            <span>Chat</span>
          </button>
        </div>
      </div>
    </div>
  );
};
