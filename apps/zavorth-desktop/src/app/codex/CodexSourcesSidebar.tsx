/**
 * Codex Sources Sidebar Component
 *
 * High-density, scalable NotebookLM-style checklist sidebar for active grounding sources.
 * Engineered for massive source collections (10 to 100+ sources) without clutter:
 * - Real-time instant search filter
 * - Quick category chips (Todas, Docs, Áudios, Web)
 * - Ultra-compact row density with clear visual hierarchy
 * - Click on any row to open the in-app Source Transcript & AI Summary viewer
 * - Bulk select/deselect and per-turn strict grounding checklist
 */

import React, { memo, useState, useMemo } from 'react'
import { Codicon } from '@/components/ui/codicon'
import {
  type CodexSourceItem,
  toggleSourceActive,
  deleteSource,
  setCodexScopeMode,
  type CodexScopeMode,
} from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexSourcesSidebarProps {
  readonly codexId: string
  readonly sources: readonly CodexSourceItem[]
  readonly scopeMode: CodexScopeMode
  readonly isOpen: boolean
  readonly onClose: () => void
  readonly onOpenAddSource: () => void
  readonly onSelectSource?: (source: CodexSourceItem) => void
}

type FilterCategory = 'all' | 'docs' | 'audio' | 'web'

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic'
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe'
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text'
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code'
  return 'file'
}

function resolveSourceCategory(mimeType: string, filename: string): 'docs' | 'audio' | 'web' {
  if (mimeType.includes('audio')) return 'audio'
  if (mimeType.includes('html') || filename.startsWith('http')) return 'web'
  return 'docs'
}

export const CodexSourcesSidebar = memo(function CodexSourcesSidebar({
  codexId,
  sources,
  scopeMode,
  isOpen,
  onClose,
  onOpenAddSource,
  onSelectSource,
}: CodexSourcesSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('all')

  if (!isOpen) return null

  const activeCount = sources.filter((s) => s.isActive).length
  const allActive = sources.length > 0 && activeCount === sources.length

  const handleToggleAll = () => {
    const targetState = !allActive
    sources.forEach((s) => {
      if (s.isActive !== targetState) {
        toggleSourceActive(codexId, s.id)
      }
    })
  }

  // Filter sources by search term and category
  const filteredSources = useMemo(() => {
    return sources.filter((source) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        source.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (source.originalFilename && source.originalFilename.toLowerCase().includes(searchQuery.toLowerCase()))

      if (!matchesSearch) return false

      if (selectedCategory === 'all') return true
      const cat = resolveSourceCategory(source.mimeType, source.title)
      return cat === selectedCategory
    })
  }, [sources, searchQuery, selectedCategory])

  const countsByCategory = useMemo(() => {
    const docs = sources.filter((s) => resolveSourceCategory(s.mimeType, s.title) === 'docs').length
    const audio = sources.filter((s) => resolveSourceCategory(s.mimeType, s.title) === 'audio').length
    const web = sources.filter((s) => resolveSourceCategory(s.mimeType, s.title) === 'web').length
    return { all: sources.length, docs, audio, web }
  }, [sources])

  return (
    <aside className="flex h-full w-80 shrink-0 flex-col border-l border-(--ui-stroke-tertiary)/70 bg-(--ui-background) select-none transition-all">
      {/* Sidebar Header */}
      <div className="flex h-13 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/60 px-4">
        <div className="flex items-center gap-2">
          <svg
            className="size-4.5 stroke-[2] text-(--ui-text-secondary)"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
            <path d="M6 6h10" />
            <path d="M6 10h10" />
          </svg>
          <span className="text-xs font-semibold text-foreground">Fontes do Caderno</span>
          <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.2 text-[10px] font-mono text-(--ui-text-secondary)">
            {activeCount}/{sources.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Ocultar painel de fontes"
          className="rounded-lg p-1 text-(--ui-text-tertiary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
        >
          <svg
            className="size-4 stroke-[2]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect width="18" height="18" x="3" y="3" rx="2" />
            <path d="M15 3v18" />
            <path d="m10 15-3-3 3-3" />
          </svg>
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-2.5 p-3.5 overflow-hidden">
        {/* Scope Control Segmented Toggle */}
        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-medium text-(--ui-text-tertiary) px-0.5">
            Escopo de Aterramento
          </span>
          <div className="flex items-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setCodexScopeMode(codexId, 'strict_sources')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-medium transition-all',
                scopeMode === 'strict_sources'
                  ? 'bg-foreground text-background shadow-xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <svg
                className="size-3 stroke-[2.5]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Apenas Fontes</span>
            </button>

            <button
              type="button"
              onClick={() => setCodexScopeMode(codexId, 'sources_and_agent_web')}
              className={cn(
                'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1 text-xs font-medium transition-all',
                scopeMode === 'sources_and_agent_web'
                  ? 'bg-foreground text-background shadow-xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <svg
                className="size-3 stroke-[2.5]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="2" y1="12" x2="22" y2="12" />
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              <span>Fontes + Web</span>
            </button>
          </div>
        </div>

        {/* Add Source Button */}
        <button
          type="button"
          onClick={onOpenAddSource}
          className="flex h-8.5 w-full items-center justify-center gap-2 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background) text-xs font-medium text-foreground shadow-2xs transition-all hover:bg-(--ui-control-hover-background) active:scale-[0.98]"
        >
          <svg
            className="size-3.5 stroke-[2.5]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5 12h14" />
            <path d="M12 5v14" />
          </svg>
          <span>Adicionar fontes</span>
        </button>

        {/* Search & Density Control */}
        <div className="flex flex-col gap-1.5 pt-1">
          <div className="relative flex items-center">
            <Codicon name="search" className="absolute left-2.5 size-3.5 text-(--ui-text-tertiary)" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar fontes..."
              className="h-7.5 w-full rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/70 pl-8 pr-7 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 text-(--ui-text-tertiary) hover:text-foreground"
              >
                <Codicon name="close" className="size-3" />
              </button>
            )}
          </div>

          {/* Quick Category Chips */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
            {[
              { id: 'all', label: `Todas (${countsByCategory.all})` },
              { id: 'docs', label: `Docs (${countsByCategory.docs})` },
              { id: 'audio', label: `Áudios (${countsByCategory.audio})` },
              { id: 'web', label: `Web (${countsByCategory.web})` },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setSelectedCategory(chip.id as FilterCategory)}
                className={cn(
                  'whitespace-nowrap rounded-lg px-2 py-0.5 text-[10px] font-medium transition-colors',
                  selectedCategory === chip.id
                    ? 'bg-foreground text-background font-semibold'
                    : 'text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Checklist Header & Toggle All */}
        <div className="flex items-center justify-between px-1 pt-1 border-t border-(--ui-stroke-tertiary)/40">
          <span className="text-[11px] font-medium text-(--ui-text-tertiary)">
            Checklist de Aterramento
          </span>
          {sources.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAll}
              className="text-[10px] font-medium text-(--ui-text-secondary) hover:text-foreground transition-colors"
            >
              {allActive ? 'Desmarcar todas' : 'Selecionar todas'}
            </button>
          )}
        </div>

        {/* High-Density Compact List */}
        <div className="flex-1 overflow-y-auto pr-0.5 space-y-1">
          {sources.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-(--ui-stroke-tertiary) p-6 text-center text-xs text-(--ui-text-tertiary)">
              <Codicon name="inbox" className="size-6 opacity-60" />
              <span>Nenhuma fonte anexada. Clique em Adicionar fontes acima.</span>
            </div>
          ) : filteredSources.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1 py-8 text-center text-xs text-(--ui-text-tertiary)">
              <Codicon name="search" className="size-4 opacity-50 mb-1" />
              <span>Nenhuma fonte encontrada para "{searchQuery}"</span>
            </div>
          ) : (
            filteredSources.map((source) => {
              const icon = resolveSourceIcon(source.mimeType, source.title)
              return (
                <div
                  key={source.id}
                  onClick={() => onSelectSource?.(source)}
                  className={cn(
                    'group relative flex h-9.5 items-center gap-2 rounded-xl border px-2.5 text-xs transition-all duration-100 cursor-pointer',
                    source.isActive
                      ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs hover:border-foreground/40'
                      : 'border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/40 text-(--ui-text-tertiary) opacity-70 hover:opacity-100 hover:border-(--ui-stroke-secondary)'
                  )}
                  title={`Clique para ler documento e resumo de IA: ${source.title}`}
                >
                  {/* Checkbox */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleSourceActive(codexId, source.id)
                    }}
                    title={source.isActive ? 'Desativar desta consulta' : 'Ativar para esta consulta'}
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded-md border transition-all',
                      source.isActive
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-(--ui-stroke-secondary) bg-transparent hover:border-foreground'
                    )}
                  >
                    {source.isActive && (
                      <svg
                        className="size-2.5 stroke-[3]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </button>

                  {/* Icon */}
                  <Codicon
                    name={icon}
                    className={cn(
                      'size-3.5 shrink-0',
                      source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)'
                    )}
                  />

                  {/* Name and Trechos */}
                  <div className="flex flex-1 min-w-0 items-center justify-between gap-1.5">
                    <span className="truncate font-medium text-xs text-foreground" title={source.title}>
                      {source.title}
                    </span>
                    <span className="shrink-0 text-[10px] text-(--ui-text-tertiary) font-mono">
                      {source.chunkCount} tr.
                    </span>
                  </div>

                  {/* Open in Viewer Hint / Delete button */}
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span
                      title="Ver transcrição e resumo de IA"
                      className="p-1 text-(--ui-text-tertiary) hover:text-foreground"
                    >
                      <Codicon name="eye" className="size-3" />
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteSource(codexId, source.id)
                      }}
                      title="Excluir fonte do caderno"
                      className="p-1 text-(--ui-text-tertiary) hover:text-red-400"
                    >
                      <Codicon name="trash" className="size-3" />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </aside>
  )
})
