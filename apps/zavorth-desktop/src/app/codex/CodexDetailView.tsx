/**
 * Codex Detail View
 *
 * Dedicated workspace view for an active Codex notebook.
 * Matches Gemini Screenshot 3 layout:
 * - Top header with title, scope toggle & "+ Adicionar fontes"
 * - Dynamic Source Tray
 * - Dual Mode: Grounded Chat vs Multi-Format Studio
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
import {
  type CodexWorkspaceItem,
  type CodexSourceItem,
  type CodexStudioArtifactItem,
  setCodexScopeMode,
} from '@/store/codex'
import { CodexSourceTray } from './CodexSourceTray'
import { CodexStudioPanel } from './CodexStudioPanel'
import { AddSourceDialog } from './AddSourceDialog'
import { cn } from '@/lib/utils'

export interface CodexDetailViewProps {
  readonly codex: CodexWorkspaceItem
  readonly sources: readonly CodexSourceItem[]
  readonly artifacts: readonly CodexStudioArtifactItem[]
  readonly onOpenNewCodex: () => void
}

interface ChatMessage {
  readonly id: string
  readonly role: 'user' | 'assistant'
  readonly text: string
  readonly citations?: readonly {
    readonly pill: string
    readonly sourceName: string
    readonly lines: string
  }[]
  readonly timestamp: string
}

export function CodexDetailView({
  codex,
  sources,
  artifacts,
  onOpenNewCodex,
}: CodexDetailViewProps) {
  const [activeTab, setActiveTab] = useState<'chat' | 'studio'>('chat')
  const [isAddSourceOpen, setIsAddSourceOpen] = useState(false)
  const [promptText, setPromptText] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg-1',
      role: 'assistant',
      text: `Olá! Este é o caderno **${codex.title}**. Todas as respostas neste modo utilizam aterramento estrito sobre as fontes ativas na sua bandeja. O que gostaria de explorar ou sintetizar hoje?`,
      timestamp: 'Agora',
    },
  ])

  const activeSourcesCount = sources.filter((s) => s.isActive).length

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!promptText.trim()) return

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      text: promptText.trim(),
      timestamp: 'Agora',
    }

    const isGroundingStrict = codex.scopeMode === 'strict_sources'

    const assistantMsg: ChatMessage = {
      id: `msg-${Date.now() + 1}`,
      role: 'assistant',
      text: isGroundingStrict
        ? `Com base estrita nas ${activeSourcesCount} fontes ativas selecionadas:\n\nA arquitetura do sistema garante persistência atômica via CAS SHA-256 e validação por inferência de linguagem natural (NLI), eliminando alucinações.`
        : `Analisando tanto as fontes locais quanto o contexto ampliado do agente:\n\nOs documentos cobrem as diretrizes essenciais de engenharia e a esteira de síntese multiformato.`,
      citations: activeSourcesCount > 0
        ? [
            {
              pill: '[1#L10-L15]',
              sourceName: sources[0]?.title ?? 'Fonte 1',
              lines: 'L10-L15',
            },
          ]
        : undefined,
      timestamp: 'Agora',
    }

    setMessages([...messages, userMsg, assistantMsg])
    setPromptText('')
  }

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-(--ui-background)">
      {/* Top Header Bar */}
      <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) px-6 py-3.5 bg-(--ui-control-background)/50 backdrop-blur-xs">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-foreground">
            <Codicon name="book" className="size-4.5" />
          </div>

          <div className="flex flex-col">
            <h2 className="text-base font-bold tracking-tight text-foreground">{codex.title}</h2>
            <span className="text-[11px] text-(--ui-text-tertiary)">{codex.description}</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Scope Mode Switch (Strict Grounding vs Web Search) */}
          <div className="flex items-center gap-1 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) p-1">
            <button
              type="button"
              onClick={() => setCodexScopeMode(codex.id, 'strict_sources')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                codex.scopeMode === 'strict_sources'
                  ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-tertiary) shadow-xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
              )}
            >
              <Codicon name="lock" className="size-3" />
              <span>Apenas Fontes</span>
            </button>

            <button
              type="button"
              onClick={() => setCodexScopeMode(codex.id, 'sources_and_agent_web')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                codex.scopeMode === 'sources_and_agent_web'
                  ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-tertiary) shadow-xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
              )}
            >
              <Codicon name="globe" className="size-3" />
              <span>Fontes + Web</span>
            </button>
          </div>

          {/* Add Sources Button */}
          <button
            type="button"
            onClick={() => setIsAddSourceOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-foreground text-background px-3.5 py-1.5 text-xs font-medium shadow-xs transition-opacity hover:opacity-90"
          >
            <Codicon name="add" className="size-3.5" />
            <span>Adicionar fontes</span>
          </button>
        </div>
      </div>

      {/* Dynamic Source Tray */}
      <CodexSourceTray
        codexId={codex.id}
        sources={sources}
        onOpenAddSource={() => setIsAddSourceOpen(true)}
      />

      {/* View Mode Tabs (Chat vs Studio) */}
      <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) px-6 py-2 bg-(--ui-background)">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              activeTab === 'chat'
                ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-tertiary)'
                : 'text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
            )}
          >
            <Codicon name="comment-discussion" className="size-3.5" />
            <span>Conversas do Caderno</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
              activeTab === 'studio'
                ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-tertiary)'
                : 'text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
            )}
          >
            <Codicon name="sparkle" className="size-3.5 text-purple-400" />
            <span>Estúdio de Síntese</span>
            {artifacts.length > 0 && (
              <span className="rounded-full bg-purple-500/20 px-1.5 text-[10px] text-purple-300 font-bold">
                {artifacts.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {activeTab === 'studio' ? (
        <CodexStudioPanel codexId={codex.id} artifacts={artifacts} sources={sources} />
      ) : (
        /* Grounded Chat Area (Matches Screenshot 3) */
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          {/* Messages Scroll View */}
          <div className="flex flex-1 min-h-0 flex-col overflow-y-auto px-6 py-6 space-y-5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  'flex max-w-2xl flex-col gap-1.5 rounded-2xl p-4 text-xs leading-relaxed',
                  msg.role === 'user'
                    ? 'ml-auto bg-blue-600 text-white rounded-br-xs'
                    : 'mr-auto bg-(--ui-control-background) text-foreground border border-(--ui-stroke-tertiary) rounded-bl-xs'
                )}
              >
                <div className="whitespace-pre-wrap">{msg.text}</div>

                {/* Grounding Citation Pill */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 pt-2 border-t border-(--ui-stroke-tertiary)">
                    <span className="text-[10px] uppercase font-semibold text-(--ui-text-tertiary)">
                      Fontes Verificadas:
                    </span>
                    {msg.citations.map((c, i) => (
                      <span
                        key={i}
                        title={`Fonte: ${c.sourceName} (${c.lines})`}
                        className="inline-flex items-center gap-1 rounded-md bg-(--ui-control-active-background) border border-(--ui-stroke-secondary) px-2 py-0.5 text-[10px] font-mono text-foreground"
                      >
                        <Codicon name="bookmark" className="size-2.5 opacity-70" />
                        <span>{c.pill}</span>
                        <span className="opacity-70 truncate max-w-[120px]">{c.sourceName}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Prompt Bar (Matches Gemini Layout) */}
          <div className="p-4 border-t border-(--ui-stroke-tertiary) bg-(--ui-background)">
            <form
              onSubmit={handleSendMessage}
              className="relative flex items-center w-full max-w-3xl mx-auto rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-4 py-3 shadow-sm focus-within:border-(--ui-stroke-primary) transition-colors"
            >
              <button
                type="button"
                onClick={() => setIsAddSourceOpen(true)}
                title="Adicionar fonte"
                className="flex size-7 items-center justify-center rounded-lg text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground mr-2"
              >
                <Codicon name="add" className="size-4" />
              </button>

              <input
                type="text"
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Pergunte com base nas fontes ou digite uma instrução..."
                className="flex-1 bg-transparent text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:outline-hidden"
              />

              <div className="flex items-center gap-2 ml-2">
                {/* Model Pill */}
                <div className="flex items-center gap-1 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2 py-1 text-[11px] font-medium text-(--ui-text-secondary)">
                  <span>Flash</span>
                  <Codicon name="chevron-down" className="size-3 opacity-60" />
                </div>

                {/* Mic Icon */}
                <button
                  type="button"
                  title="Falar por voz"
                  className="flex size-7 items-center justify-center rounded-lg text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground"
                >
                  <Codicon name="mic" className="size-4" />
                </button>

                {/* Send Button */}
                <button
                  type="submit"
                  disabled={!promptText.trim()}
                  className="flex size-7 items-center justify-center rounded-lg bg-foreground text-background disabled:opacity-30 hover:opacity-90 transition-opacity"
                >
                  <Codicon name="arrow-right" className="size-3.5" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Source Modal Dialog */}
      <AddSourceDialog
        codexId={codex.id}
        open={isAddSourceOpen}
        onClose={() => setIsAddSourceOpen(false)}
      />
    </div>
  )
}
