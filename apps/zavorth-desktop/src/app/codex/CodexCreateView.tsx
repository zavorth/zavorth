/**
 * Codex Create View
 *
 * Refined, Apple-grade minimalist creation interface.
 * Balanced typography, compact input with micro-interactions,
 * and elegant intent selection cards.
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { createCodex, type CodexScopeMode } from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexCreateViewProps {
  readonly onCreated: (newCodexId: string) => void
}

interface IntentOption {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly icon: string
  readonly scope: CodexScopeMode
  readonly scopeLabel: string
  readonly tags: readonly string[]
}

const INTENT_OPTIONS: readonly IntentOption[] = [
  {
    id: 'organize',
    title: 'Organizar suas ideias',
    description: 'Agrupe conversas por tema e use suas fontes como base estrita.',
    icon: 'lightbulb',
    scope: 'strict_sources',
    scopeLabel: 'Apenas Fontes',
    tags: ['ideias', 'grounding'],
  },
  {
    id: 'study',
    title: 'Estudar e aprender',
    description: 'Gere resumos, quizzes e discussões em áudio no estúdio.',
    icon: 'mortar-board',
    scope: 'strict_sources',
    scopeLabel: 'Apenas Fontes',
    tags: ['estudos', 'podcast'],
  },
  {
    id: 'research',
    title: 'Pesquisa e Engenharia',
    description: 'Aterramento estrito, citações de código e busca com agentes.',
    icon: 'beaker',
    scope: 'sources_and_agent_web',
    scopeLabel: 'Fontes + Web',
    tags: ['engenharia', 'pesquisa'],
  },
]

export function CodexCreateView({ onCreated }: CodexCreateViewProps) {
  const [title, setTitle] = useState('')
  const [selectedIntentId, setSelectedIntentId] = useState('organize')

  const selectedIntent = INTENT_OPTIONS.find((i) => i.id === selectedIntentId) ?? INTENT_OPTIONS[0]

  const handleCreate = (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!title.trim()) return

    const newCodex = createCodex({
      title: title.trim(),
      description: selectedIntent.description,
      scopeMode: selectedIntent.scope,
      tags: selectedIntent.tags,
    })

    onCreated(newCodex.id)
  }

  return (
    <div className="flex h-full w-full min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10 bg-(--ui-background) select-none">
      <div className="flex w-full max-w-xl flex-col items-center text-center">
        {/* Apple-grade Emblem Badge */}
        <div className="relative mb-4 flex size-13 items-center justify-center rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/80 shadow-xs backdrop-blur-md">
          <Codicon name="book" className="size-5.5 text-foreground opacity-90" />
          <span className="absolute -top-1 -right-1 flex size-3.5 items-center justify-center rounded-full bg-foreground text-background text-[9px] font-bold">
            +
          </span>
        </div>

        {/* Minimal Sub-label */}
        <span className="text-[10px] font-semibold uppercase tracking-widest text-(--ui-text-tertiary) mb-1">
          Novo Caderno
        </span>

        {/* Clean Confident Header */}
        <h1 className="text-xl font-semibold tracking-tight text-foreground mb-1.5">
          No que você está trabalhando?
        </h1>
        <p className="text-xs text-(--ui-text-tertiary) mb-7 max-w-sm">
          Dê um nome ao seu Codex para iniciar o aterramento das suas fontes.
        </p>

        {/* Compact, Refined Apple-style Input Form */}
        <form onSubmit={handleCreate} className="relative w-full max-w-md mb-8">
          <div className="relative flex items-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) shadow-xs transition-all focus-within:border-(--ui-stroke-primary) focus-within:ring-2 focus-within:ring-foreground/5">
            <div className="pl-3.5 pr-2 text-(--ui-text-tertiary)">
              <Codicon name="edit" className="size-3.5 opacity-60" />
            </div>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Dê um nome ao seu Codex..."
              autoFocus
              className="h-11 flex-1 bg-transparent pr-11 text-xs font-medium tracking-tight text-foreground placeholder:text-(--ui-text-tertiary) focus:outline-hidden"
            />

            <button
              type="submit"
              disabled={!title.trim()}
              title="Criar Codex"
              className={cn(
                'absolute right-1.5 flex size-8 items-center justify-center rounded-lg transition-all',
                title.trim()
                  ? 'bg-foreground text-background shadow-xs hover:opacity-90 active:scale-95'
                  : 'text-(--ui-text-tertiary) opacity-30 cursor-not-allowed'
              )}
            >
              <Codicon name="arrow-right" className="size-3.5 stroke-[2]" />
            </button>
          </div>
        </form>

        {/* Intent Cards (Apple-grade interactive tiles) */}
        <div className="grid w-full grid-cols-1 md:grid-cols-3 gap-3">
          {INTENT_OPTIONS.map((intent) => {
            const isSelected = intent.id === selectedIntentId

            return (
              <button
                key={intent.id}
                type="button"
                onClick={() => setSelectedIntentId(intent.id)}
                className={cn(
                  'group relative flex flex-col justify-between gap-3 rounded-xl border p-4 text-left transition-all duration-150',
                  isSelected
                    ? 'border-(--ui-stroke-primary) bg-(--ui-control-active-background) text-foreground shadow-xs ring-1 ring-(--ui-stroke-secondary)'
                    : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/70 text-(--ui-text-secondary) hover:border-(--ui-stroke-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <div
                    className={cn(
                      'flex size-7 items-center justify-center rounded-lg border transition-colors',
                      isSelected
                        ? 'border-(--ui-stroke-secondary) bg-(--ui-background) text-foreground'
                        : 'border-(--ui-stroke-tertiary) bg-(--ui-background) text-(--ui-text-tertiary) group-hover:text-foreground'
                    )}
                  >
                    <Codicon name={intent.icon} className="size-3.5" />
                  </div>

                  {isSelected ? (
                    <div className="flex size-4 items-center justify-center rounded-full bg-foreground text-background shadow-2xs">
                      <Codicon name="check" className="size-2.5 stroke-[3]" />
                    </div>
                  ) : (
                    <div className="size-4 rounded-full border border-(--ui-stroke-secondary)/60 bg-transparent transition-colors group-hover:border-foreground/50" />
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-foreground">{intent.title}</span>
                  <p className="text-[11px] leading-relaxed text-(--ui-text-tertiary)">{intent.description}</p>
                </div>

                <div className="pt-1 border-t border-(--ui-stroke-tertiary)/60">
                  <span className="text-[10px] font-medium text-(--ui-text-tertiary)">
                    {intent.scopeLabel}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
