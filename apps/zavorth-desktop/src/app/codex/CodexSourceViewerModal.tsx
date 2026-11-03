/**
 * Codex Source Viewer Modal
 *
 * In-app document and transcript reader inspired by NotebookLM & Google Gemini:
 * - AI Summary card at the top highlighting main topics and extracted concepts
 * - Exact verbatim document / audio transcript below with line numbers & search
 * - Instant toggle to include/exclude from active grounding
 * - Zero context leaving: stays 100% inside the desktop workspace
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { type CodexSourceItem, toggleSourceActive } from '@/store/codex'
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
  codexId,
  source,
  isOpen,
  onClose,
}: CodexSourceViewerModalProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [isCopied, setIsCopied] = useState(false)

  if (!isOpen || !source) return null

  const icon = resolveSourceIcon(source.mimeType, source.title)
  const fullText = source.fullContent || source.contentPreview || 'Nenhum conteúdo disponível para esta fonte.'
  const aiSummary =
    source.aiSummary ||
    'Documento indexado e particionado em trechos semânticos para aterramento factual estrito.'

  const lines = fullText.split('\n')
  const filteredLineIndices = searchTerm.trim()
    ? lines
        .map((line, idx) => (line.toLowerCase().includes(searchTerm.toLowerCase()) ? idx : -1))
        .filter((idx) => idx !== -1)
    : null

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 sm:p-6 backdrop-blur-xs select-none">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 px-5 bg-(--ui-control-background)/30">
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
            {/* Grounding toggle pill */}
            <button
              type="button"
              onClick={() => toggleSourceActive(codexId, source.id)}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all border',
                source.isActive
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <span className={cn('size-1.5 rounded-full', source.isActive ? 'bg-emerald-400' : 'bg-zinc-500')} />
              <span>{source.isActive ? 'Ativa no Aterramento' : 'Desmarcada'}</span>
            </button>

            {/* Copy button */}
            <button
              type="button"
              onClick={handleCopy}
              title="Copiar texto completo"
              className="flex items-center justify-center size-8 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background) transition-colors"
            >
              <Codicon name={isCopied ? 'check' : 'copy'} className="size-3.5" />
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
        <div className="flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto p-5">
          {/* AI Summary Section (Top Card) */}
          <div className="flex flex-col gap-2 rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 transition-all">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sky-400">
                <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
                </svg>
                <span className="text-xs font-semibold tracking-wide uppercase">Resumo de IA</span>
              </div>
              <span className="text-[10px] text-sky-400/80 font-mono">
                Sintetizado a partir de {source.chunkCount} trechos
              </span>
            </div>

            <p className="text-xs leading-relaxed text-foreground/90 font-sans">
              {aiSummary}
            </p>
          </div>

          {/* Document Content Header & Search */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-foreground">
                {source.mimeType.includes('audio') ? 'Transcrição Completa' : 'Conteúdo do Documento'}
              </span>
              <span className="text-[11px] text-(--ui-text-tertiary) font-mono">
                ({lines.length} linhas)
              </span>
            </div>

            {/* In-Document Search Bar */}
            <div className="relative flex items-center">
              <Codicon name="search" className="absolute left-2.5 size-3.5 text-(--ui-text-tertiary)" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Localizar no texto..."
                className="h-7 w-48 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) pl-7 pr-2 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 text-(--ui-text-tertiary) hover:text-foreground"
                >
                  <Codicon name="close" className="size-3" />
                </button>
              )}
            </div>
          </div>

          {/* Full Text / Transcript Viewer */}
          <div className="flex-1 min-h-[220px] rounded-xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/40 p-4 font-mono text-xs overflow-y-auto">
            {lines.map((line, idx) => {
              const isMatch = filteredLineIndices ? filteredLineIndices.includes(idx) : false
              const isAudioTimestamp = line.startsWith('[') && line.includes(']')

              return (
                <div
                  key={idx}
                  className={cn(
                    'flex items-start gap-3 py-0.5 leading-relaxed rounded-xs px-1 transition-colors',
                    isMatch && 'bg-amber-500/15 text-amber-200 font-medium',
                    !isMatch && isAudioTimestamp && 'text-sky-300'
                  )}
                >
                  <span className="w-8 shrink-0 select-none text-right text-[10px] text-(--ui-text-tertiary)/60 font-mono">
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
        <div className="flex h-12 shrink-0 items-center justify-between border-t border-(--ui-stroke-tertiary)/60 px-5 bg-(--ui-control-background)/20">
          <span className="text-[11px] text-(--ui-text-tertiary)">
            Indexado no armazenamento imutável CAS SHA-256
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-foreground text-background px-4 py-1.5 text-xs font-medium shadow-xs hover:opacity-90 transition-opacity"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  )
}
