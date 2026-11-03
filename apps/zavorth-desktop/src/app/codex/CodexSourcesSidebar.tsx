/**
 * Codex Sources Sidebar Component
 *
 * NotebookLM-style collapsible checklist sidebar for active grounding sources.
 * Features:
 * - Scope toggle (Apenas fontes vs Fontes + Web)
 * - Add sources action
 * - Bulk select/deselect all
 * - Checklist of active sources for per-turn strict grounding
 */

import React, { memo } from 'react'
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
}

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic'
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe'
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text'
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code'
  return 'file'
}

export const CodexSourcesSidebar = memo(function CodexSourcesSidebar({
  codexId,
  sources,
  scopeMode,
  isOpen,
  onClose,
  onOpenAddSource,
}: CodexSourcesSidebarProps) {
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

  return (
    <aside className="flex h-full w-76 shrink-0 flex-col border-l border-(--ui-stroke-tertiary)/70 bg-(--ui-background) select-none transition-all">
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

      <div className="flex flex-1 flex-col gap-3 p-4 overflow-y-auto">
        {/* Scope Control Segmented Toggle */}
        <div className="flex flex-col gap-1.5">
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
          className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background) text-xs font-medium text-foreground shadow-2xs transition-all hover:bg-(--ui-control-hover-background) active:scale-[0.98]"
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

        {/* Sources Checklist Section */}
        <div className="flex flex-col gap-2 pt-2">
          <div className="flex items-center justify-between px-1">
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

          {sources.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-(--ui-stroke-tertiary) p-6 text-center text-xs text-(--ui-text-tertiary)">
              <Codicon name="inbox" className="size-6 opacity-60" />
              <span>Nenhuma fonte anexada. Clique em Adicionar fontes acima.</span>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {sources.map((source) => {
                const icon = resolveSourceIcon(source.mimeType, source.title)
                return (
                  <div
                    key={source.id}
                    className={cn(
                      'group flex items-center gap-2.5 rounded-xl border p-2.5 text-xs transition-all duration-150',
                      source.isActive
                        ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                        : 'border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/40 text-(--ui-text-tertiary) opacity-70 hover:opacity-100'
                    )}
                  >
                    {/* Checkbox */}
                    <button
                      type="button"
                      onClick={() => toggleSourceActive(codexId, source.id)}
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

                    <Codicon
                      name={icon}
                      className={cn(
                        'size-4 shrink-0',
                        source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)'
                      )}
                    />

                    <div className="flex flex-1 min-w-0 flex-col gap-0.5">
                      <span className="truncate font-medium text-xs text-foreground" title={source.title}>
                        {source.title}
                      </span>
                      <span className="text-[10px] text-(--ui-text-tertiary) font-mono">
                        {source.chunkCount} {source.chunkCount === 1 ? 'trecho' : 'trechos'}
                      </span>
                    </div>

                    {/* Delete button on hover */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteSource(codexId, source.id)
                      }}
                      title="Excluir fonte do caderno"
                      className="opacity-0 group-hover:opacity-100 p-1 text-(--ui-text-tertiary) hover:text-foreground transition-opacity"
                    >
                      <Codicon name="trash" className="size-3" />
                    </button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  )
})
