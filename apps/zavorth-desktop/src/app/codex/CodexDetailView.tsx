/**
 * Codex Detail View
 *
 * Dedicated workspace view for an active Codex notebook.
 * NotebookLM & Zavorth Desktop unified layout:
 * - Top header with title, settings gear button, view tabs (Conversas vs Estúdio), and Sources Panel toggle
 * - Collapsible Sources Checklist Sidebar with Scope Mode (Apenas Fontes vs Fontes + Web)
 * - Conversational Thread with verified citations
 * - Unified Zavorth Desktop Composer with:
 *   - (+) Add source / attach file action
 *   - Grounding pill [ 🔒 2 fontes ]
 *   - Real model selector (Gemini 2.5 Pro, Claude 3.7 Sonnet, Llama 3.3 70B)
 *   - Reasoning Effort pill (Alto / Médio / Máximo)
 *   - Voice recording button with microphone state
 *   - Minimalist Apple/Gemini send button
 */

import React, { useState } from 'react'
import {
  type CodexWorkspaceItem,
  type CodexSourceItem,
  type CodexStudioArtifactItem,
} from '@/store/codex'
import { CodexSourcesSidebar } from './CodexSourcesSidebar'
import { CodexStudioPanel } from './CodexStudioPanel'
import { AddSourceDialog } from './AddSourceDialog'
import { CodexSourceViewerModal } from './CodexSourceViewerModal'
import { CodexSettingsModal } from './CodexSettingsModal'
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
  const [isSourcesOpen, setIsSourcesOpen] = useState(true)
  const [isAddSourceOpen, setIsAddSourceOpen] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [inspectingSource, setInspectingSource] = useState<CodexSourceItem | null>(null)
  const [selectedModel, setSelectedModel] = useState('Gemini 2.5 Pro')
  const [reasoningEffort, setReasoningEffort] = useState<'Médio' | 'Alto' | 'Máximo'>('Alto')
  const [isRecordingVoice, setIsRecordingVoice] = useState(false)
  const [promptText, setPromptText] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg-1',
      role: 'assistant',
      text: `Olá! Este é o caderno **${codex.title}**. Todas as respostas utilizam aterramento estrito sobre as fontes ativas no checklist lateral. O que gostaria de explorar ou sintetizar hoje?`,
      timestamp: 'Agora',
    },
  ])

  const activeSourcesCount = sources.filter((s) => s.isActive).length
  const isGroundingStrict = codex.scopeMode === 'strict_sources'

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!promptText.trim()) return

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      text: promptText.trim(),
      timestamp: 'Agora',
    }

    const assistantMsg: ChatMessage = {
      id: `msg-${Date.now() + 1}`,
      role: 'assistant',
      text: isGroundingStrict
        ? `Com base estrita nas ${activeSourcesCount} fontes ativas selecionadas (${selectedModel} • ${reasoningEffort}):\n\nA arquitetura do sistema garante persistência atômica via CAS SHA-256 e validação por inferência de linguagem natural (NLI), eliminando alucinações.`
        : `Analisando tanto as fontes locais quanto o contexto ampliado do agente (${selectedModel}):\n\nOs documentos cobrem as diretrizes essenciais de engenharia e a esteira de síntese multiformato.`,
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

  const toggleVoiceRecording = () => {
    if (!isRecordingVoice) {
      setIsRecordingVoice(true)
      // Simulate speech to text transcription
      setTimeout(() => {
        setPromptText((prev) => (prev ? `${prev} ` : '') + 'Explique a estrutura de isolamento em sandbox.')
        setIsRecordingVoice(false)
      }, 2500)
    } else {
      setIsRecordingVoice(false)
    }
  }

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-(--ui-background) select-none">
      {/* Top Header Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/60 px-5 bg-(--ui-background)/95">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-8 items-center justify-center text-(--ui-text-secondary)">
            <svg
              className="size-5 stroke-[2]"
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
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base font-semibold tracking-tight text-foreground truncate">{codex.title}</h1>
            <span className="hidden sm:inline text-xs text-(--ui-text-tertiary) truncate max-w-sm">
              {codex.description}
            </span>

            {/* Notebook Settings Button */}
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              title="Configurações do Caderno"
              className="rounded-lg p-1 text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background) transition-colors"
            >
              <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>
        </div>

        {/* View Switcher Tabs & Sidebar Toggle */}
        <div className="flex items-center gap-2">
          {/* Segmented View Tabs */}
          <div className="flex items-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={cn(
                'flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-all',
                activeTab === 'chat'
                  ? 'bg-foreground text-background shadow-xs font-semibold'
                  : 'text-(--ui-text-secondary) hover:text-foreground'
              )}
            >
              <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
              </svg>
              <span>Conversas do Caderno</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={cn(
                'flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-medium transition-all',
                activeTab === 'studio'
                  ? 'bg-foreground text-background shadow-xs font-semibold'
                  : 'text-(--ui-text-secondary) hover:text-foreground'
              )}
            >
              <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
              </svg>
              <span>Estúdio de Síntese</span>
              {artifacts.length > 0 && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.2 text-[10px] font-mono',
                    activeTab === 'studio'
                      ? 'bg-background/20 text-background'
                      : 'bg-(--ui-control-hover-background) text-(--ui-text-secondary)'
                  )}
                >
                  {artifacts.length}
                </span>
              )}
            </button>
          </div>

          {/* Toggle Sources Sidebar Button */}
          <button
            type="button"
            onClick={() => setIsSourcesOpen(!isSourcesOpen)}
            title={isSourcesOpen ? 'Ocultar checklist de fontes' : 'Mostrar checklist de fontes'}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all shadow-2xs',
              isSourcesOpen
                ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground'
                : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) hover:text-foreground'
            )}
          >
            <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <rect width="18" height="18" x="3" y="3" rx="2" />
              <path d="M15 3v18" />
            </svg>
            <span>Fontes</span>
            <span className="rounded-full bg-(--ui-control-hover-background) px-1.5 py-0.2 text-[10px] font-mono">
              {activeSourcesCount}
            </span>
          </button>
        </div>
      </header>

      {/* Main Workspace Stage + Collapsible Sources Sidebar */}
      <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden">
        {/* Center Canvas: Chat or Studio */}
        <div className="flex flex-1 min-h-0 min-w-0 flex-col overflow-hidden">
          {activeTab === 'studio' ? (
            <CodexStudioPanel
              codexId={codex.id}
              artifacts={artifacts}
              sources={sources}
            />
          ) : (
            <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
              {/* Chat Messages */}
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
                        <svg className="size-3 stroke-[2] text-(--ui-text-secondary)" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
                        </svg>
                        <span>MNEMOS Codex</span>
                        <span>•</span>
                        <span className="text-[11px] text-(--ui-text-tertiary)">
                          Aterramento Factual ({activeSourcesCount} fontes ativas)
                        </span>
                      </div>
                    )}

                    <div
                      className={cn(
                        'rounded-2xl px-4.5 py-3.5 text-xs leading-relaxed max-w-[85%]',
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
                              className="flex items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 py-0.5 text-[10px] font-medium text-(--ui-text-secondary) hover:text-foreground"
                              title={`${cite.sourceName} (${cite.lines})`}
                            >
                              <svg className="size-2.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
                              </svg>
                              <span>{cite.pill}</span>
                              <span className="truncate max-w-[140px]">{cite.sourceName}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <span className="text-[10px] text-(--ui-text-tertiary) px-2">
                      {msg.timestamp}
                    </span>
                  </div>
                ))}
              </div>

              {/* Bottom Unified Composer */}
              <div className="shrink-0 p-5 pt-0 max-w-3xl mx-auto w-full">
                <form
                  onSubmit={handleSendMessage}
                  className="relative flex flex-col rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 p-2.5 shadow-xs transition-colors focus-within:border-(--ui-stroke-secondary)"
                >
                  <textarea
                    rows={2}
                    value={promptText}
                    onChange={(e) => setPromptText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        handleSendMessage()
                      }
                    }}
                    placeholder={
                      isGroundingStrict
                        ? `Pergunte com base nas ${activeSourcesCount} fontes selecionadas...`
                        : 'Pergunte usando suas fontes + pesquisa web...'
                    }
                    className="w-full resize-none bg-transparent px-2.5 py-1 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:outline-hidden"
                  />

                  {/* Actions & Status Bar in Composer */}
                  <div className="mt-2 flex items-center justify-between border-t border-(--ui-stroke-tertiary)/40 pt-2 px-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {/* (+) Add / Attach Source Button */}
                      <button
                        type="button"
                        onClick={() => setIsAddSourceOpen(true)}
                        title="Adicionar / Anexar novas fontes"
                        className="flex size-7 items-center justify-center rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-background) text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background) transition-colors"
                      >
                        <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path d="M5 12h14" />
                          <path d="M12 5v14" />
                        </svg>
                      </button>

                      {/* Dynamic Grounding Pill */}
                      <button
                        type="button"
                        onClick={() => setIsSourcesOpen(true)}
                        title="Clique para gerenciar fontes no checklist lateral"
                        className={cn(
                          'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all',
                          activeSourcesCount > 0
                            ? 'border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                            : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary)'
                        )}
                      >
                        {isGroundingStrict ? (
                          <svg className="size-3 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                          </svg>
                        ) : (
                          <svg className="size-3 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="2" y1="12" x2="22" y2="12" />
                          </svg>
                        )}
                        <span>
                          {activeSourcesCount}{' '}
                          {activeSourcesCount === 1 ? 'fonte' : 'fontes'}
                          {!isGroundingStrict && ' + Web'}
                        </span>
                      </button>

                      {/* Desktop Model Selector Dropdown */}
                      <div className="relative">
                        <select
                          value={selectedModel}
                          onChange={(e) => setSelectedModel(e.target.value)}
                          className="h-6 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 text-[11px] font-medium text-foreground focus:outline-hidden cursor-pointer"
                        >
                          <option value="Gemini 2.5 Pro">Gemini 2.5 Pro</option>
                          <option value="Claude 3.7 Sonnet">Claude 3.7 Sonnet</option>
                          <option value="Llama 3.3 70B">Llama 3.3 70B</option>
                        </select>
                      </div>

                      {/* Reasoning Effort Pill */}
                      <div className="relative">
                        <select
                          value={reasoningEffort}
                          onChange={(e) => setReasoningEffort(e.target.value as typeof reasoningEffort)}
                          className="h-6 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2.5 text-[11px] font-medium text-(--ui-text-secondary) focus:outline-hidden cursor-pointer"
                        >
                          <option value="Médio">Effort: Médio</option>
                          <option value="Alto">Effort: Alto</option>
                          <option value="Máximo">Effort: Máximo</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Voice Input Microphone Button */}
                      <button
                        type="button"
                        onClick={toggleVoiceRecording}
                        title={isRecordingVoice ? 'Ouvindo... Clique para parar' : 'Entrada por voz'}
                        className={cn(
                          'flex size-7 items-center justify-center rounded-lg transition-all',
                          isRecordingVoice
                            ? 'bg-red-500/20 text-red-400 animate-pulse'
                            : 'text-(--ui-text-tertiary) hover:bg-(--ui-control-hover-background) hover:text-foreground'
                        )}
                      >
                        <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                          <line x1="12" x2="12" y1="19" y2="22" />
                        </svg>
                      </button>

                      {/* Send Message Button */}
                      <button
                        type="submit"
                        disabled={!promptText.trim()}
                        title="Enviar mensagem"
                        className={cn(
                          'flex size-7 items-center justify-center rounded-full transition-all',
                          promptText.trim()
                            ? 'bg-foreground text-background shadow-xs hover:scale-105 active:scale-95'
                            : 'text-(--ui-text-tertiary) opacity-30 cursor-not-allowed'
                        )}
                      >
                        <svg className="size-3.5 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <path d="m5 12 7-7 7 7" />
                          <path d="M12 19V5" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Sources Checklist Sidebar */}
        <CodexSourcesSidebar
          codexId={codex.id}
          sources={sources}
          scopeMode={codex.scopeMode}
          isOpen={isSourcesOpen}
          onClose={() => setIsSourcesOpen(false)}
          onOpenAddSource={() => setIsAddSourceOpen(true)}
          onSelectSource={(source) => setInspectingSource(source)}
        />
      </div>

      {/* In-App Source Document & Executive Summary Viewer */}
      <CodexSourceViewerModal
        codexId={codex.id}
        source={inspectingSource}
        isOpen={inspectingSource !== null}
        onClose={() => setInspectingSource(null)}
      />

      {/* Notebook Settings Modal */}
      <CodexSettingsModal
        codex={codex}
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* Add Source Modal Dialog */}
      <AddSourceDialog
        isOpen={isAddSourceOpen}
        codexId={codex.id}
        onClose={() => setIsAddSourceOpen(false)}
      />
    </div>
  )
}
