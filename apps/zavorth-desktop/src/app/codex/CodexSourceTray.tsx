/**
 * Dynamic Source Tray Component
 *
 * Gemini & Apple-grade horizontal source pill strip.
 * Rounded capsules, tactile micro-toggles, and clean typography.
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
    <div className="flex w-full items-center justify-between border-b border-(--ui-stroke-tertiary)/60 bg-(--ui-background)/90 px-6 py-2 select-none backdrop-blur-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground">Bandeja de Fontes</span>
          <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.2 text-[10px] text-(--ui-text-tertiary)">
            {activeCount} de {sources.length} ativas para aterramento
          </span>
        </div>

        {sources.length === 0 ? (
          <span className="text-xs text-(--ui-text-tertiary) italic">
            Nenhuma fonte anexada.
          </span>
        ) : (
          sources.map((source) => {
            const icon = resolveSourceIcon(source.mimeType, source.title)
            return (
              <div
                key={source.id}
                className={cn(
                  'group flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-all duration-150',
                  source.isActive
                    ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                    : 'border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/40 text-(--ui-text-tertiary) opacity-70 hover:opacity-100'
                )}
              >
                {/* Micro Toggle Checkbox */}
                <button
                  type="button"
                  onClick={() => toggleSourceActive(codexId, source.id)}
                  title={source.isActive ? 'Desativar aterramento' : 'Ativar aterramento'}
                  className={cn(
                    'flex size-3.5 shrink-0 items-center justify-center rounded-full border transition-all',
                    source.isActive
                      ? 'border-foreground bg-foreground text-background'
                      : 'border-(--ui-stroke-secondary) bg-transparent hover:border-foreground'
                  )}
                >
                  {source.isActive && <Codicon name="check" className="size-2 stroke-[3]" />}
                </button>

                <Codicon
                  name={icon}
                  className={cn('size-3.5 shrink-0', source.isActive ? 'text-foreground' : 'text-(--ui-text-tertiary)')}
                />

                <span className="max-w-[180px] truncate font-medium text-xs text-foreground" title={source.title}>
                  {source.title}
                </span>

                <span className="text-[10px] text-(--ui-text-tertiary)">
                  {source.chunkCount} trechos
                </span>

                {/* Remove button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    deleteSource(codexId, source.id)
                  }}
                  title="Remover fonte"
                  className="ml-0.5 rounded-full p-0.5 text-(--ui-text-tertiary) opacity-60 hover:text-foreground hover:opacity-100"
                >
                  <Codicon name="close" className="size-2.5" />
                </button>
              </div>
            )
          })
        )}
      </div>

      <button
        onClick={onOpenAddSource}
        className="flex items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 px-3 py-1 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) shadow-2xs"
        type="button"
      >
        <Codicon name="add" className="size-3 text-(--ui-text-tertiary)" />
        <span>Adicionar</span>
      </button>
    </div>
  )
})
