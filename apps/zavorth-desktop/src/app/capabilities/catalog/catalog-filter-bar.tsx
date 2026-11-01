import type { FC } from 'react'

import { Input } from '@/components/ui/input'
import { Search } from '@/lib/icons'

export interface EcosystemFilterBarProps {
  query: string
  onQueryChange: (query: string) => void
  activeArchetype: string
  onArchetypeChange: (archetype: string) => void
  categories: readonly { id: string; label: string }[]
}

export const EcosystemFilterBar: FC<EcosystemFilterBarProps> = ({
  query,
  onQueryChange,
  activeArchetype,
  onArchetypeChange,
  categories
}) => {
  return (
    <div className="catalog-filter-bar mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex-1 max-w-md">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="h-9 pl-9 text-xs border-white/10 bg-white/5 focus-visible:ring-emerald-500/40 rounded-xl"
          onChange={e => onQueryChange(e.target.value)}
          placeholder="Search tools, connectors, MCP and skills..."
          value={query}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
        {categories.map(cat => {
          const isSelected = activeArchetype === cat.id
          return (
            <button
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                isSelected
                  ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 shadow-sm'
                  : 'border border-transparent bg-white/5 text-muted-foreground hover:bg-white/10 hover:text-foreground'
              }`}
              key={cat.id}
              onClick={() => onArchetypeChange(cat.id)}
              type="button"
            >
              {cat.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
