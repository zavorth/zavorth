import React from 'react'
import {
  Bot,
  Database,
  Shield,
  Cloud,
  Globe,
  Terminal,
  ExternalLink,
  Edit3,
  Trash2,
  Users,
  Sparkles
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import { type BotPersona } from '@/domain/bot/BotPersona'
import { cn } from '@/lib/utils'

export interface SovereignBotCardProps {
  bot: BotPersona
  isSelected?: boolean
  onSelect?: () => void
  onInspectInRail?: () => void
  onEdit?: () => void
  onDelete?: () => void
  onAddToSwarm?: () => void
}

function renderAvatarIcon(avatar: string) {
  const norm = String(avatar || '').toLowerCase()
  if (norm === 'database') return <Database className="size-4 text-(--ui-green)" />
  if (norm === 'shield') return <Shield className="size-4 text-(--ui-yellow)" />
  if (norm === 'cloud') return <Cloud className="size-4 text-(--ui-cyan)" />
  if (norm === 'globe') return <Globe className="size-4 text-(--ui-cyan)" />
  if (norm === 'sparkle' || norm === 'sparkles') return <Sparkles className="size-4 text-(--ui-purple)" />
  if (norm === 'terminal') return <Terminal className="size-4 text-(--ui-green)" />
  return <Bot className="size-4 text-(--ui-blue)" />
}

export const SovereignBotCard: React.FC<SovereignBotCardProps> = ({
  bot,
  isSelected,
  onSelect,
  onInspectInRail,
  onEdit,
  onDelete,
  onAddToSwarm
}) => {
  const tools = bot.allowedTools ?? []
  const visibleTools = tools.slice(0, 3)
  const remainingCount = tools.length - visibleTools.length

  return (
    <div
      onClick={onSelect}
      className={cn(
        'group relative flex flex-col justify-between rounded-xl border p-4 transition-all duration-150',
        isSelected
          ? 'border-(--ui-green)/40 bg-(--ui-bg-card) shadow-md ring-1 ring-(--ui-green)/20'
          : 'border-white/10 bg-(--ui-bg-card)/60 hover:border-white/20 hover:bg-(--ui-bg-card)'
      )}
    >
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-(--ui-bg-elevado)/80 shadow-xs">
              {renderAvatarIcon(bot.avatar)}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-xs font-semibold text-foreground">{bot.name}</h3>
              <span className="font-mono text-[10px] text-(--ui-green)">@{bot.id}</span>
            </div>
          </div>

          <span
            className={cn(
              'shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wide',
              bot.isolationMode === 'docker'
                ? 'border-(--ui-blue)/30 bg-(--ui-blue)/10 text-(--ui-blue)'
                : bot.isolationMode === 'temp-worktree'
                  ? 'border-(--ui-yellow)/30 bg-(--ui-yellow)/10 text-(--ui-yellow)'
                  : 'border-white/10 bg-(--ui-bg-elevado) text-muted-foreground'
            )}
          >
            {bot.isolationMode}
          </span>
        </div>

        {/* Role & Intent Description */}
        <p className="mt-2.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">{bot.role}</p>

        {/* Tool badges */}
        {tools.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {visibleTools.map(tool => (
              <span
                key={tool}
                className="rounded-md border border-white/5 bg-(--ui-bg-elevado)/60 px-1.5 py-0.5 font-mono text-[10px] text-foreground"
              >
                {tool}
              </span>
            ))}
            {remainingCount > 0 && (
              <span className="rounded-md border border-white/5 bg-(--ui-bg-elevado)/40 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                +{remainingCount}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Card Actions Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
        <div className="flex items-center gap-1">
          {onInspectInRail && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation()
                onInspectInRail()
              }}
              title="Inspect in Right Rail"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-foreground hover:bg-(--ui-bg-elevado) transition-colors cursor-pointer"
            >
              <ExternalLink className="size-3 text-muted-foreground" />
              <span>Inspect</span>
            </button>
          )}

          {onAddToSwarm && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation()
                onAddToSwarm()
              }}
              title="Add to Swarm Room"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-foreground hover:bg-(--ui-bg-elevado) transition-colors cursor-pointer"
            >
              <Users className="size-3 text-(--ui-blue)" />
              <span>Swarm</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation()
                onEdit()
              }}
              title="Edit Persona"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-(--ui-bg-elevado) hover:text-foreground transition-colors cursor-pointer"
            >
              <Edit3 className="size-3" />
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation()
                onDelete()
              }}
              title="Delete Persona"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-(--ui-red)/10 hover:text-(--ui-red) transition-colors cursor-pointer"
            >
              <Trash2 className="size-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
