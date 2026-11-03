/**
 * Codex Source Viewer Modal
 *
 * In-app document and transcript reader:
 * - Refined, subtle executive Summary card at the top with collapsible expansion
 * - Verbatim document / audio transcript below with line numbers & copy action
 * - Zero engineering jargon: clean, focused, serious visual language
 * - 100% inside desktop workspace without context switching
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { type CodexSourceItem } from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexSourceViewerModalProps {
  readonly codexId: string
  readonly source: CodexSourceItem | null
  readonly isOpen: boolean
  readonly onClose: () => void
}

function resolveSourceIcon(mimeType: string, filename: string): string {
  if (mimeType.includes('audio')) return 'mic'
  if (mimeType.includes('html') || filename.startsWith('http')) return 'globe'
  if (filename.endsWith('.md') || filename.endsWith('.txt')) return 'file-text'
  if (filename.endsWith('.ts') || filename.endsWith('.js') || filename.endsWith('.json')) return 'file-code'
  return 'file'
}

export function CodexSourceViewerModal({
  source,
  isOpen,
  onClose,
}: CodexSourceViewerModalProps) {
  const [isCopied, setIsCopied] = useState(false)
  const [isSummaryExpanded, setIsSummaryExpanded] = useState(true)

  if (!isOpen || !source) return null

  const icon = resolveSourceIcon(source.mimeType, source.title)
  const fullText = source.fullContent || source.contentPreview || 'Nenhum conteúdo disponível para esta fonte.'
  const aiSummary =
    source.aiSummary ||
    'Documento indexado e particionado em trechos semânticos para consulta rápida e citações precisas.'

  const lines = fullText.split('\n')

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fullText)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), 2000)
    } catch {
      // Fallback
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 sm:p-6 backdrop-blur-xs select-none">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 px-6 bg-(--ui-control-background)/30">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-background) text-foreground">
              <Codicon name={icon} className="size-4.5" />
            </div>

            <div className="flex flex-col min-w-0">
              <h2 className="text-sm font-semibold text-foreground truncate max-w-md" title={source.title}>
                {source.title}
              </h2>
              <div className="flex items-center gap-2 text-[11px] text-(--ui-text-tertiary) font-mono">
                <span>{source.mimeType}</span>
                <span>•</span>
                <span>{source.chunkCount} trechos</span>
                <span>•</span>
                <span>~{source.totalTokens} tokens</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Copy button */}
            <button
              type="button"
              onClick={handleCopy}
              title="Copiar texto completo"
              className="flex items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs text-foreground hover:bg-(--ui-control-hover-background) transition-colors"
            >
              <Codicon name={isCopied ? 'check' : 'copy'} className="size-3.5" />
              <span>{isCopied ? 'Copiado' : 'Copiar Texto'}</span>
            </button>

            {/* Close button */}
            <button
              type="button"
              onClick={onClose}
              className="flex items-center justify-center size-8 rounded-xl text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background) transition-colors"
            >
              <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Body Container */}
        <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto p-6">
          {/* Refined Executive AI Summary Card with Expand/Collapse */}
          <div className="flex flex-col gap-2 rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/50 p-4 transition-all">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-foreground">
                <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
                </svg>
                <span className="text-xs font-semibold tracking-wide uppercase text-foreground">Resumo do Conteúdo</span>
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-[10px] text-(--ui-text-tertiary) font-mono">
                  {source.chunkCount} trechos analisados
                </span>
                <button
                  type="button"
                  onClick={() => setIsSummaryExpanded(!isSummaryExpanded)}
                  className="flex size-6 items-center justify-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background) transition-colors cursor-pointer"
                  title={isSummaryExpanded ? 'Recolher resumo' : 'Expandir resumo'}
                >
                  <svg
                    className={cn('size-3.5 stroke-[2] transition-transform duration-200', !isSummaryExpanded && 'rotate-180')}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                  >
                    <path d="m18 15-6-6-6 6" />
                  </svg>
                </button>
              </div>
            </div>

            {isSummaryExpanded ? (
              <p className="text-xs leading-relaxed text-(--ui-text-secondary) font-sans animate-in fade-in duration-150">
                {aiSummary}
              </p>
            ) : (
              <p className="truncate text-xs text-(--ui-text-tertiary) font-sans">
                {aiSummary}
              </p>
            )}
          </div>

          {/* Document Content Header */}
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-semibold text-foreground">
              {source.mimeType.includes('audio') ? 'Transcrição Integral do Áudio' : 'Texto na Íntegra'}
            </span>
            <span className="text-[11px] text-(--ui-text-tertiary) font-mono">
              {lines.length} linhas
            </span>
          </div>

          {/* Full Text / Transcript Viewer */}
          <div className="flex-1 min-h-[240px] rounded-xl border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/30 p-4 font-mono text-xs overflow-y-auto">
            {lines.map((line, idx) => {
              const isAudioTimestamp = line.startsWith('[') && line.includes(']')

              return (
                <div
                  key={idx}
                  className={cn(
                    'flex items-start gap-3 py-0.5 leading-relaxed rounded-xs px-1',
                    isAudioTimestamp && 'text-blue-300'
                  )}
                >
                  <span className="w-8 shrink-0 select-none text-right text-[10px] text-(--ui-text-tertiary)/50 font-mono">
                    {idx + 1}
                  </span>
                  <span className="flex-1 whitespace-pre-wrap break-all text-foreground/90">
                    {line}
                  </span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex h-13 shrink-0 items-center justify-between border-t border-(--ui-stroke-tertiary)/60 px-6 bg-(--ui-control-background)/20">
          <span className="text-[11px] text-(--ui-text-tertiary)">
            Documento mantido em cache local seguro
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-foreground text-background px-5 py-1.5 text-xs font-medium shadow-xs hover:opacity-90 transition-opacity"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  )
}
