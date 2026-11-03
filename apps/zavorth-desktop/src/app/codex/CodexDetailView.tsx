/**
 * Codex Detail View
 *
 * Dedicated workspace view for an active Codex notebook.
 * Gemini & Apple-grade layout:
 * - Clean top navigation bar with large title, scope toggle pill, and add source button
 * - Horizontal Source Tray with capsule pills
 * - Rounded segmented pills for Conversas do Caderno vs Estúdio de Síntese
 * - Chat thread with verified citations
 * - Floating rounded-full prompt pill bar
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
      text: `Olá! Este é o caderno **${codex.title}**. Todas as respostas utilizam aterramento estrito sobre as fontes ativas na sua bandeja. O que gostaria de explorar ou sintetizar hoje?`,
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
      {/* Top Header Bar */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/60 px-6 bg-(--ui-background)/95">
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-(--ui-text-secondary) opacity-80">
            <Codicon name="book" className="size-5" />
          </div>

          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-foreground truncate">{codex.title}</h1>
            <span className="hidden sm:inline text-xs text-(--ui-text-tertiary) truncate max-w-sm">
              {codex.description}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Rounded-full Scope Toggle */}
          <div className="flex items-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setCodexScopeMode(codex.id, 'strict_sources')}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all',
                codex.scopeMode === 'strict_sources'
                  ? 'bg-foreground text-background shadow-xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <Codicon name="lock" className="size-2.5 opacity-80" />
              <span>Apenas Fontes</span>
            </button>

            <button
              type="button"
              onClick={() => setCodexScopeMode(codex.id, 'sources_and_agent_web')}
              className={cn(
                'flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all',
                codex.scopeMode === 'sources_and_agent_web'
                  ? 'bg-foreground text-background shadow-xs font-semibold'
                  : 'text-(--ui-text-tertiary) hover:text-foreground'
              )}
            >
              <Codicon name="globe" className="size-2.5 opacity-80" />
              <span>Fontes + Web</span>
            </button>
          </div>

          {/* Add Sources Pill */}
          <button
            type="button"
            onClick={() => setIsAddSourceOpen(true)}
            className="flex h-8 items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3.5 text-xs font-medium text-foreground shadow-2xs transition-all hover:bg-(--ui-control-hover-background)"
          >
            <Codicon name="add" className="size-3 text-(--ui-text-tertiary)" />
            <span>Adicionar fontes</span>
          </button>
        </div>
      </div>

      {/* Horizontal Dynamic Source Tray */}
      <CodexSourceTray
        codexId={codex.id}
        sources={sources}
        onOpenAddSource={() => setIsAddSourceOpen(true)}
      />

      {/* View Tabs: Conversas do Caderno vs Estúdio de Síntese */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/60 px-6 bg-(--ui-background)">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={cn(
              'flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-all',
              activeTab === 'chat'
                ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-secondary) shadow-2xs'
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
              'flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-all',
              activeTab === 'studio'
                ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-secondary) shadow-2xs'
                : 'text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
            )}
          >
            <Codicon name="sparkle" className="size-3 text-(--ui-text-tertiary)" />
            <span>Estúdio de Síntese</span>
            {artifacts.length > 0 && (
              <span className="rounded-full bg-(--ui-control-hover-background) border border-(--ui-stroke-tertiary) px-2 py-0.2 text-[10px] font-mono text-(--ui-text-secondary)">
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
                  'flex flex-col gap-1.5',
                  msg.role === 'user' ? 'items-end' : 'items-start'
                )}
              >
                {msg.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 text-xs font-medium text-(--ui-text-tertiary)">
                    <Codicon name="sparkle" className="size-3 text-(--ui-text-secondary)" />
                    <span>MNEMOS Codex</span>
                    <span>·</span>
                    <span className="text-[11px] text-(--ui-text-tertiary)">Aterramento Factual</span>
                  </div>
                )}

                <div
                  className={cn(
                    'rounded-2xl px-4 py-3 text-xs leading-relaxed max-w-[85%]',
                    msg.role === 'user'
                      ? 'bg-foreground text-background font-medium shadow-xs'
                      : 'bg-(--ui-control-background)/80 text-foreground border border-(--ui-stroke-tertiary)/60 shadow-2xs'
                  )}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>

                  {/* Grounded Citation Badges */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 pt-2 border-t border-(--ui-stroke-tertiary)/40">
                      <span className="text-[10px] font-medium text-(--ui-text-tertiary)">
                        Fontes citadas:
                      </span>
                      {msg.citations.map((cite, idx) => (
                        <span
                          key={idx}
                          className="flex items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2 py-0.5 text-[10px] font-medium text-(--ui-text-secondary) hover:text-foreground"
                          title={`${cite.sourceName} (${cite.lines})`}
                        >
                          <Codicon name="bookmark" className="size-2.5 text-(--ui-text-tertiary)" />
                          <span>{cite.pill}</span>
                          <span className="truncate max-w-[120px]">{cite.sourceName}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <span className="text-[10px] text-(--ui-text-tertiary) px-1">
                  {msg.timestamp}
                </span>
              </div>
            ))}
          </div>

          {/* Floating Pill Prompt Bar (Gemini-style) */}
          <div className="shrink-0 p-4 max-w-3xl mx-auto w-full">
            <form
              onSubmit={handleSendMessage}
              className="relative flex items-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-4 py-2.5 shadow-md transition-all focus-within:border-(--ui-stroke-primary) focus-within:ring-2 focus-within:ring-foreground/5"
            >
              <button
                type="button"
                onClick={() => setIsAddSourceOpen(true)}
                title="Adicionar fonte ao prompt"
                className="mr-2 text-(--ui-text-tertiary) hover:text-foreground transition-colors"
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

              <div className="flex items-center gap-2 pl-2">
                <span className="rounded-full bg-(--ui-control-hover-background) px-2.5 py-0.5 text-[11px] font-medium text-(--ui-text-secondary)">
                  Flash
                </span>

                <button
                  type="button"
                  title="Entrada por voz"
                  className="text-(--ui-text-tertiary) hover:text-foreground transition-colors"
                >
                  <Codicon name="mic" className="size-4" />
                </button>

                <button
                  type="submit"
                  disabled={!promptText.trim()}
                  title="Enviar mensagem"
                  className={cn(
                    'flex size-7 items-center justify-center rounded-full transition-all',
                    promptText.trim()
                      ? 'bg-foreground text-background shadow-xs hover:opacity-90 active:scale-95'
                      : 'text-(--ui-text-tertiary) opacity-30 cursor-not-allowed'
                  )}
                >
                  <Codicon name="arrow-up" className="size-3.5 stroke-[2]" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Source Modal Dialog */}
      <AddSourceDialog
        isOpen={isAddSourceOpen}
        codexId={codex.id}
        onClose={() => setIsAddSourceOpen(false)}
      />
    </div>
  )
}
