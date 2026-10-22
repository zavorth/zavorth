import React from 'react'
import {
  Bot,
  Database,
  Shield,
  Cloud,
  Globe,
  Sparkles,
  Terminal,
  ExternalLink,
  Edit3,
  Trash2,
  Users
} from 'lucide-react'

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
  if (norm === 'database') return <Database className="size-4 text-emerald-400" />
  if (norm === 'shield') return <Shield className="size-4 text-amber-400" />
  if (norm === 'cloud') return <Cloud className="size-4 text-sky-400" />
  if (norm === 'globe') return <Globe className="size-4 text-cyan-400" />
  if (norm === 'sparkle' || norm === 'sparkles') return <Sparkles className="size-4 text-violet-400" />
  if (norm === 'terminal') return <Terminal className="size-4 text-emerald-300" />
  return <Bot className="size-4 text-indigo-400" />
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
          ? 'border-emerald-500/40 bg-zinc-900/90 shadow-md ring-1 ring-emerald-500/20'
          : 'border-white/10 bg-zinc-900/50 hover:border-white/20 hover:bg-zinc-900/80'
      )}
    >
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-zinc-800/80 shadow-xs">
              {renderAvatarIcon(bot.avatar)}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-xs font-semibold text-zinc-100">{bot.name}</h3>
              <span className="font-mono text-[10px] text-emerald-400">@{bot.id}</span>
            </div>
          </div>

          <span
            className={cn(
              'shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wide',
              bot.isolationMode === 'docker'
                ? 'border-blue-500/30 bg-blue-500/10 text-blue-300'
                : bot.isolationMode === 'temp-worktree'
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-white/10 bg-zinc-800/80 text-zinc-300'
            )}
          >
            {bot.isolationMode}
          </span>
        </div>

        {/* Role & Intent Description */}
        <p className="mt-2.5 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">{bot.role}</p>

        {/* Tool badges */}
        {tools.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {visibleTools.map(tool => (
              <span
                key={tool}
                className="rounded-md border border-white/5 bg-zinc-800/60 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
              >
                {tool}
              </span>
            ))}
            {remainingCount > 0 && (
              <span className="rounded-md border border-white/5 bg-zinc-800/40 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">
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
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
            >
              <ExternalLink className="size-3 text-zinc-400" />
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
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
            >
              <Users className="size-3 text-indigo-400" />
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
              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-colors cursor-pointer"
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
              className="rounded-md p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400 transition-colors cursor-pointer"
            >
              <Trash2 className="size-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
