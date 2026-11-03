/**
 * Codex Detail View
 *
 * Dedicated workspace view for an active Codex notebook.
 * Refined Apple-grade layout:
 * - Frosted top header with segmented scope control and add source pill
 * - Dynamic Source Tray (active grounding drawer)
 * - Modern segmented view tabs (Conversas do Caderno vs Estúdio de Síntese)
 * - Elegant conversational thread with verified citation capsules
 * - Minimalist floating glass prompt bar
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
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-(--ui-background) select-none">
      {/* Sleek Frosted Top Header Bar */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary) px-6 bg-(--ui-background)/90 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-7.5 items-center justify-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-foreground shadow-2xs">
            <Codicon name="book" className="size-4 opacity-90" />
          </div>

          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-sm font-semibold tracking-tight text-foreground truncate">{codex.title}</h2>
            <span className="hidden sm:inline text-[11px] text-(--ui-text-tertiary) truncate max-w-sm">
              {codex.description}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Apple-style Segmented Control for Grounding Scope */}
          <div className="flex items-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5">
            <button
              type="button"
              onClick={() => setCodexScopeMode(codex.id, 'strict_sources')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                codex.scopeMode === 'strict_sources'
                  ? 'bg-(--ui-control-active-background) text-foreground shadow-2xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <Codicon name="lock" className="size-2.5 opacity-70" />
              <span>Apenas Fontes</span>
            </button>

            <button
              type="button"
              onClick={() => setCodexScopeMode(codex.id, 'sources_and_agent_web')}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-all',
                codex.scopeMode === 'sources_and_agent_web'
                  ? 'bg-(--ui-control-active-background) text-foreground shadow-2xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <Codicon name="globe" className="size-2.5 opacity-70" />
              <span>Fontes + Web</span>
            </button>
          </div>

          {/* Add Sources Action Pill */}
          <button
            type="button"
            onClick={() => setIsAddSourceOpen(true)}
            className="flex h-7 items-center gap-1.5 rounded-lg border border-(--ui-stroke-secondary) bg-(--ui-control-background) px-2.5 text-xs font-medium text-foreground shadow-2xs transition-all hover:bg-(--ui-control-hover-background)"
          >
            <Codicon name="add" className="size-3 text-(--ui-text-tertiary)" />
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

      {/* Refined Segmented Tab Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary) px-6 bg-(--ui-background)">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-1 text-xs font-medium transition-all',
              activeTab === 'chat'
                ? 'bg-(--ui-control-active-background) text-foreground shadow-2xs border border-(--ui-stroke-tertiary)'
                : 'text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
            )}
          >
            <Codicon name="comment-discussion" className="size-3 text-(--ui-text-tertiary)" />
            <span>Conversas do Caderno</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={cn(
              'flex items-center gap-2 rounded-md px-3 py-1 text-xs font-medium transition-all',
              activeTab === 'studio'
                ? 'bg-(--ui-control-active-background) text-foreground shadow-2xs border border-(--ui-stroke-tertiary)'
                : 'text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
            )}
          >
            <Codicon name="sparkle" className="size-3 text-(--ui-text-tertiary)" />
            <span>Estúdio de Síntese</span>
            {artifacts.length > 0 && (
              <span className="rounded-full bg-(--ui-control-hover-background) border border-(--ui-stroke-tertiary) px-1.5 py-0.2 text-[10px] font-mono text-(--ui-text-secondary)">
                {artifacts.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Body: Chat vs Studio */}
      {activeTab === 'studio' ? (
        <CodexStudioPanel
          codexId={codex.id}
          artifacts={artifacts}
          sources={sources}
        />
      ) : (
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          {/* Conversational Scroll Area */}
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4 max-w-3xl mx-auto w-full">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  'flex flex-col gap-1.5 transition-all',
                  msg.role === 'user' ? 'items-end' : 'items-start'
                )}
              >
                <div
                  className={cn(
                    'rounded-2xl p-4 text-xs leading-relaxed shadow-2xs max-w-2xl border',
                    msg.role === 'user'
                      ? 'bg-(--ui-control-active-background) border-(--ui-stroke-secondary) text-foreground'
                      : 'bg-(--ui-control-background)/80 border-(--ui-stroke-tertiary) text-foreground'
                  )}
                >
                  {msg.role === 'assistant' && (
                    <div className="mb-2 flex items-center gap-1.5 pb-2 border-b border-(--ui-stroke-tertiary)/60 text-[10px] text-(--ui-text-tertiary)">
                      <Codicon name="sparkle" className="size-3 text-foreground opacity-70" />
                      <span className="font-semibold text-foreground">MNEMOS Codex</span>
                      <span className="opacity-40">•</span>
                      <span>Aterramento Factual</span>
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">{msg.text}</div>

                  {/* Grounding Citation Pill */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pt-2 border-t border-(--ui-stroke-tertiary)/60">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-(--ui-text-tertiary)">
                        Fonte Verificada:
                      </span>
                      {msg.citations.map((c, i) => (
                        <span
                          key={i}
                          title={`Fonte: ${c.sourceName} (${c.lines})`}
                          className="inline-flex items-center gap-1 rounded-md bg-(--ui-control-active-background) border border-(--ui-stroke-secondary) px-2 py-0.5 text-[10px] font-mono text-foreground shadow-2xs"
                        >
                          <Codicon name="bookmark" className="size-2.5 opacity-60" />
                          <span>{c.pill}</span>
                          <span className="opacity-60 truncate max-w-[130px]">{c.sourceName}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Floating Apple-grade Glass Prompt Bar */}
          <div className="p-4 border-t border-(--ui-stroke-tertiary) bg-(--ui-background)">
            <form
              onSubmit={handleSendMessage}
              className="relative flex items-center w-full max-w-2xl mx-auto rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/90 backdrop-blur-md px-3 py-2 shadow-xs focus-within:border-(--ui-stroke-primary) transition-all"
            >
              <button
                type="button"
                onClick={() => setIsAddSourceOpen(true)}
                title="Adicionar fonte ao caderno"
                className="flex size-6.5 items-center justify-center rounded-md text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground mr-1.5 transition-colors"
              >
                <Codicon name="add" className="size-3.5" />
              </button>

              <input
                type="text"
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                placeholder="Pergunte com base nas fontes ou digite uma instrução..."
                className="flex-1 bg-transparent text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:outline-hidden"
              />

              <div className="flex items-center gap-1.5 ml-2">
                {/* Model Selector Pill */}
                <div className="flex items-center gap-1 rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2 py-0.5 text-[11px] font-medium text-(--ui-text-secondary)">
                  <span>Flash</span>
                  <Codicon name="chevron-down" className="size-2.5 opacity-60" />
                </div>

                {/* Voice Mic Button */}
                <button
                  type="button"
                  title="Falar por voz"
                  className="flex size-6.5 items-center justify-center rounded-md text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground transition-colors"
                >
                  <Codicon name="mic" className="size-3.5" />
                </button>

                {/* Send Button */}
                <button
                  type="submit"
                  disabled={!promptText.trim()}
                  className="flex size-6.5 items-center justify-center rounded-md bg-foreground text-background disabled:opacity-20 hover:opacity-90 active:scale-95 transition-all shadow-2xs"
                >
                  <Codicon name="arrow-right" className="size-3 stroke-[2]" />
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
