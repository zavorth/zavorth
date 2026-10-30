import React from 'react'
import {
  FileText,
  Terminal,
  Search,
  Database,
  Globe,
  Wrench,
  Cpu,
  Layers3 as Layers,
  Shield,
  ExternalLink,
  Play
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import { type UniversalCapabilityItem } from '@/domain/capability/CapabilityModel'
import { cn } from '@/lib/utils'

export interface CapabilityBentoCardProps {
  item: UniversalCapabilityItem
  onInspectInRail?: () => void
  onToggleActive?: () => void
  onOpenSandbox?: () => void
}

function renderKindIcon(kind: string, id: string) {
  if (id.includes('read_file') || id.includes('write_file') || id.includes('edit_file')) {
    return <FileText className="size-4 text-emerald-400" />
  }
  if (id.includes('command') || id.includes('terminal')) {
    return <Terminal className="size-4 text-indigo-400" />
  }
  if (id.includes('search') || id.includes('grep')) {
    return <Search className="size-4 text-cyan-400" />
  }
  if (id.includes('database') || id.includes('sql')) {
    return <Database className="size-4 text-amber-400" />
  }
  if (id.includes('browser') || id.includes('playwright')) {
    return <Globe className="size-4 text-sky-400" />
  }
  if (kind === 'mcp') {
    return <Cpu className="size-4 text-violet-400" />
  }
  if (kind === 'skill') {
    return <Sparkles className="size-4 text-rose-400" />
  }
  if (kind === 'channel') {
    return <Layers className="size-4 text-blue-400" />
  }
  return <Wrench className="size-4 text-zinc-400" />
}

export const CapabilityBentoCard: React.FC<CapabilityBentoCardProps> = ({
  item,
  onInspectInRail,
  onToggleActive,
  onOpenSandbox
}) => {
  const isEnabled = item.enabled
  const paramCount = item.parameters?.length ?? 0

  return (
    <div
      className={cn(
        'group relative flex flex-col justify-between rounded-2xl border p-4 transition-all duration-200',
        isEnabled
          ? 'border-white/10 bg-zinc-900/50 hover:border-white/20 hover:bg-zinc-900/80 shadow-xs'
          : 'border-white/5 bg-zinc-950/40 opacity-60'
      )}
    >
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-zinc-800/80 shadow-xs">
              {renderKindIcon(item.kind, item.id)}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-xs font-semibold text-zinc-100">{item.label}</h3>
              <span className="font-mono text-[10px] text-zinc-400 truncate block">@{item.id}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Risk Badge */}
            <span
              className={cn(
                'rounded-md border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide',
                item.riskLevel === 'high' || item.riskLevel === 'critical'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  : item.riskLevel === 'medium'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                    : 'border-white/10 bg-zinc-800/60 text-zinc-400'
              )}
            >
              {item.riskLevel}
            </span>

            {/* Source Pill */}
            <span className="rounded-md border border-white/10 bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[9px] text-zinc-300">
              {item.source}
            </span>
          </div>
        </div>

        {/* Description */}
        <p className="mt-2.5 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">
          {item.description}
        </p>

        {/* Tags and Parameters Meta */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-white/5 bg-zinc-800/40 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            {paramCount} {paramCount === 1 ? 'param' : 'params'}
          </span>

          {item.tags.slice(0, 2).map(tag => (
            <span
              key={tag}
              className="rounded-md border border-white/5 bg-zinc-800/40 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400"
            >
              #{tag}
            </span>
          ))}

          {item.requiresApproval && (
            <span className="flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
              <Shield className="size-2.5" />
              <span>Governed</span>
            </span>
          )}
        </div>
      </div>

      {/* Card Actions Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
        <div className="flex items-center gap-1">
          {onInspectInRail && (
            <button
              type="button"
              onClick={onInspectInRail}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
            >
              <ExternalLink className="size-3 text-zinc-400" />
              <span>Inspect</span>
            </button>
          )}

          {onOpenSandbox && (
            <button
              type="button"
              onClick={onOpenSandbox}
              className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
            >
              <Play className="size-3 text-emerald-400" />
              <span>Sandbox</span>
            </button>
          )}
        </div>

        {/* Toggle Active Switch */}
        {onToggleActive && (
          <button
            type="button"
            onClick={onToggleActive}
            className={cn(
              'relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden',
              isEnabled ? 'bg-emerald-500' : 'bg-zinc-700'
            )}
            title={isEnabled ? 'Disable Capability' : 'Enable Capability'}
          >
            <span
              className={cn(
                'pointer-events-none inline-block size-3 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out',
                isEnabled ? 'translate-x-3' : 'translate-x-0'
              )}
            />
          </button>
        )}
      </div>
    </div>
  )
}
