/**
 * Dynamic Source Tray Component
 *
 * Horizontal grounding drawer displaying active and inactive sources.
 * Allows instant toggle-to-ground or detach without polluting the conversation view.
 */

import React, { memo } from 'react'
import { Codicon } from '@/components/ui/codicon'
import {
  type CodexSourceItem,
  toggleSourceActive,
  deleteSource,
} from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexSourceTrayProps {
  readonly codexId: string
  readonly sources: readonly CodexSourceItem[]
  readonly onOpenAddSource: () => void
}

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic'
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe'
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text'
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code'
  return 'file'
}

export const CodexSourceTray = memo(function CodexSourceTray({
  codexId,
  sources,
  onOpenAddSource,
}: CodexSourceTrayProps) {
  const activeCount = sources.filter((s) => s.isActive).length

  return (
    <div className="flex w-full flex-col gap-2 border-b border-(--ui-stroke-tertiary) bg-(--ui-background) px-6 py-2.5 transition-all">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-wider uppercase text-(--ui-text-tertiary)">
            Bandeja de Fontes
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-medium',
              activeCount > 0
                ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-tertiary)'
                : 'bg-(--ui-control-hover-background) text-(--ui-text-tertiary)'
            )}
          >
            {activeCount} de {sources.length} ativas para aterramento
          </span>
        </div>

        <button
          onClick={onOpenAddSource}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-(--ui-text-secondary) transition-colors hover:bg-(--ui-control-hover-background) hover:text-foreground"
          type="button"
        >
          <Codicon name="add" className="size-3.5" />
          <span>Adicionar fonte</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {sources.length === 0 ? (
          <div className="flex items-center gap-2 py-1 text-xs text-(--ui-text-tertiary)">
            <Codicon name="info" className="size-4 opacity-60" />
            <span>Nenhuma fonte anexada. Adicione documentos, notas ou links para começar o aterramento.</span>
          </div>
        ) : (
          sources.map((source) => {
            const icon = resolveSourceIcon(source.mimeType, source.title)
            return (
              <div
                key={source.id}
                className={cn(
                  'group relative flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition-all duration-150',
                  source.isActive
                    ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-xs'
                    : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary) opacity-70 hover:opacity-100'
                )}
              >
                {/* Checkbox toggle */}
                <button
                  type="button"
                  onClick={() => toggleSourceActive(codexId, source.id)}
                  title={source.isActive ? 'Desativar aterramento desta fonte' : 'Ativar aterramento desta fonte'}
                  className={cn(
                    'flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors',
                    source.isActive
                      ? 'border-(--ui-stroke-primary) bg-foreground text-background'
                      : 'border-(--ui-stroke-tertiary) bg-transparent hover:border-(--ui-stroke-secondary)'
                  )}
                >
                  {source.isActive && <Codicon name="check" className="size-3 stroke-[2.5]" />}
                </button>

                <Codicon
                  name={icon}
                  className={cn('size-3.5 shrink-0', source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)')}
                />

                <span className="max-w-[200px] truncate font-medium" title={source.title}>
                  {source.title}
                </span>

                <span className="text-[10px] opacity-60">
                  {source.chunkCount} {source.chunkCount === 1 ? 'trecho' : 'trechos'}
                </span>

                {/* Remove button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteSource(codexId, source.id)
                  }}
                  title="Remover fonte do codex"
                  className="ml-1 rounded-sm p-0.5 opacity-0 transition-opacity hover:bg-red-500/20 hover:text-red-400 group-hover:opacity-100"
                >
                  <Codicon name="close" className="size-3" />
                </button>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
})
