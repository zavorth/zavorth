/**
 * Dynamic Source Tray Component
 *
 * Sleek, Apple-grade horizontal shelf displaying active and inactive grounding sources.
 * Micro-interactions for toggling, deleting, and adding sources.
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
    <div className="flex w-full flex-col gap-2 border-b border-(--ui-stroke-tertiary) bg-(--ui-background)/95 px-6 py-2.5 backdrop-blur-xs select-none">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold tracking-widest uppercase text-(--ui-text-tertiary)">
            Bandeja de Fontes
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors',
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
          <Codicon name="add" className="size-3 text-(--ui-text-tertiary)" />
          <span>Adicionar fonte</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {sources.length === 0 ? (
          <div className="flex items-center gap-2 py-1 text-xs text-(--ui-text-tertiary)">
            <Codicon name="info" className="size-3.5 opacity-60" />
            <span>Nenhuma fonte anexada. Adicione documentos ou notas para aterrar as respostas.</span>
          </div>
        ) : (
          sources.map((source) => {
            const icon = resolveSourceIcon(source.mimeType, source.title)
            return (
              <div
                key={source.id}
                className={cn(
                  'group relative flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs transition-all duration-150',
                  source.isActive
                    ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                    : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-tertiary) opacity-70 hover:opacity-100'
                )}
              >
                {/* Micro Toggle Checkbox */}
                <button
                  type="button"
                  onClick={() => toggleSourceActive(codexId, source.id)}
                  title={source.isActive ? 'Desativar aterramento' : 'Ativar aterramento'}
                  className={cn(
                    'flex size-3.5 shrink-0 items-center justify-center rounded-xs border transition-all',
                    source.isActive
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-(--ui-stroke-tertiary) bg-transparent hover:border-(--ui-stroke-secondary)'
                  )}
                >
                  {source.isActive && <Codicon name="check" className="size-2.5 stroke-[3]" />}
                </button>

                <Codicon
                  name={icon}
                  className={cn('size-3.5 shrink-0', source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)')}
                />

                <span className="max-w-[210px] truncate font-medium text-xs text-foreground" title={source.title}>
                  {source.title}
                </span>

                <span className="text-[10px] font-mono text-(--ui-text-tertiary)">
                  {source.chunkCount} {source.chunkCount === 1 ? 'trecho' : 'trechos'}
                </span>

                {/* Remove on hover */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteSource(codexId, source.id)
                  }}
                  title="Remover fonte"
                  className="ml-0.5 rounded-xs p-0.5 text-(--ui-text-tertiary) opacity-0 transition-opacity hover:bg-(--ui-control-hover-background) hover:text-foreground group-hover:opacity-100"
                >
                  <Codicon name="close" className="size-2.5" />
                </button>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
})
