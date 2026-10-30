import React, { useEffect, useState } from 'react'
import { useStore } from '@nanostores/react'
import {
  Wrench,
  Search,
  Plus,
  Cpu,
  Shield,
  Layers3 as Layers,
  Activity,
  CheckCircle2
} from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'

import {
  $capabilitiesFilterCategory,
  $capabilitiesList,
  $capabilitiesSearchQuery,
  $capabilitiesStats,
  $filteredCapabilities,
  loadCapabilities,
  openCapabilityInRail,
  toggleCapabilityActive
} from '@/store/capabilities'
import { CapabilityBentoCard } from './CapabilityBentoCard'
import { SkillSynthesizerModal } from './SkillSynthesizerModal'
import { cn } from '@/lib/utils'

export const CapabilitiesHubView: React.FC = () => {
  const capabilities = useStore($filteredCapabilities)
  const stats = useStore($capabilitiesStats)
  const activeCategory = useStore($capabilitiesFilterCategory)
  const searchQuery = useStore($capabilitiesSearchQuery)

  const [isSynthesizeOpen, setIsSynthesizeOpen] = useState(false)

  useEffect(() => {
    loadCapabilities()
  }, [])

  return (
    <div className="flex h-full w-full flex-col bg-zinc-950 text-zinc-100 select-none overflow-hidden">
      {/* Top Header Ribbon */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-zinc-900/60 px-6 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
            <Wrench className="size-4.5" />
          </div>
          <div>
            <h1 className="text-xs font-semibold tracking-wide text-zinc-100">
              Universal Capabilities & Introspection Hub
            </h1>
            <p className="text-[10px] text-zinc-400">
              Living Agent Self-Knowledge • Dynamic Tool Introspection • Dry-Run Sandbox
            </p>
          </div>
        </div>

        {/* Dynamic Metric Stats Badges */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg bg-zinc-900/80 px-2.5 py-1 text-xs font-mono border border-white/10">
            <CheckCircle2 className="size-3.5 text-emerald-400" />
            <span className="text-zinc-400">Ready:</span>
            <span className="text-emerald-300 font-semibold">{stats.ready}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg bg-zinc-900/80 px-2.5 py-1 text-xs font-mono border border-white/10">
            <Cpu className="size-3.5 text-violet-400" />
            <span className="text-zinc-400">MCP:</span>
            <span className="text-violet-300 font-semibold">{stats.mcpCount}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg bg-zinc-900/80 px-2.5 py-1 text-xs font-mono border border-white/10">
            <Sparkles className="size-3.5 text-rose-400" />
            <span className="text-zinc-400">Skills:</span>
            <span className="text-rose-300 font-semibold">{stats.skillCount}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg bg-zinc-900/80 px-2.5 py-1 text-xs font-mono border border-white/10">
            <Shield className="size-3.5 text-amber-400" />
            <span className="text-zinc-400">Governed:</span>
            <span className="text-amber-300 font-semibold">{stats.highRiskCount}</span>
          </div>
        </div>
      </header>

      {/* Main Body */}
      <div className="flex flex-1 flex-col min-h-0 p-6 overflow-y-auto space-y-5">
        {/* Sub-header Filter & Actions Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4">
          {/* Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => $capabilitiesFilterCategory.set('all')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeCategory === 'all'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              )}
            >
              All ({stats.total})
            </button>

            <button
              type="button"
              onClick={() => $capabilitiesFilterCategory.set('tools')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeCategory === 'tools'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              )}
            >
              Runtime Tools ({stats.toolCount})
            </button>

            <button
              type="button"
              onClick={() => $capabilitiesFilterCategory.set('mcp')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeCategory === 'mcp'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              )}
            >
              MCP Servers ({stats.mcpCount})
            </button>

            <button
              type="button"
              onClick={() => $capabilitiesFilterCategory.set('skills')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeCategory === 'skills'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              )}
            >
              Autonomous Skills ({stats.skillCount})
            </button>

            <button
              type="button"
              onClick={() => $capabilitiesFilterCategory.set('governed')}
              className={cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                activeCategory === 'governed'
                  ? 'bg-zinc-800 text-zinc-100 border border-white/10 shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
              )}
            >
              Governed ({stats.highRiskCount})
            </button>
          </div>

          {/* Search Bar & Add Button */}
          <div className="flex items-center gap-2">
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 size-3.5 text-zinc-500" />
              <input
                type="text"
                placeholder="Search tools, schemas, tags..."
                value={searchQuery}
                onChange={e => $capabilitiesSearchQuery.set(e.target.value)}
                className="w-64 rounded-lg border border-white/10 bg-zinc-900/80 py-1.5 pl-8 pr-3 text-xs text-zinc-200 placeholder-zinc-500 focus:border-emerald-500/50 focus:outline-hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => setIsSynthesizeOpen(true)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-emerald-500 transition-colors cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Synthesize Skill</span>
            </button>
          </div>
        </div>

        {/* Bento Cards Grid */}
        {capabilities.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {capabilities.map(item => (
              <CapabilityBentoCard
                key={item.id}
                item={item}
                onInspectInRail={() => openCapabilityInRail(item.id)}
                onOpenSandbox={() => openCapabilityInRail(item.id)}
                onToggleActive={() => toggleCapabilityActive(item.id)}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 p-12 text-center bg-zinc-900/20">
            <Wrench className="size-10 text-zinc-600 mb-3" />
            <h3 className="text-sm font-semibold text-zinc-200">No Capabilities Found</h3>
            <p className="mt-1 text-xs text-zinc-400 max-w-sm">
              No registered capabilities match your search query or selected category filter.
            </p>
          </div>
        )}
      </div>

      {/* Synthesizer Modal */}
      <SkillSynthesizerModal
        isOpen={isSynthesizeOpen}
        onClose={() => setIsSynthesizeOpen(false)}
      />
    </div>
  )
}
export default CapabilitiesHubView
