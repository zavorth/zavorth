/**
 * Codex Create View
 *
 * Minimalist, intentional creation interface matching the Gemini reference aesthetic.
 * Focuses on intent clarity: "No que você está trabalhando?" with preset intent cards.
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
  readonly tags: readonly string[]
}

const INTENT_OPTIONS: readonly IntentOption[] = [
  {
    id: 'organize',
    title: 'Organizar suas ideias',
    description: 'Agrupe conversas por tema e use suas fontes como base.',
    icon: 'lightbulb',
    scope: 'strict_sources',
    tags: ['ideias', 'grounding'],
  },
  {
    id: 'study',
    title: 'Estudar e aprender',
    description: 'Gere resumos, flashcards, quizzes e discussões em áudio.',
    icon: 'mortar-board',
    scope: 'strict_sources',
    tags: ['estudos', 'podcast'],
  },
  {
    id: 'research',
    title: 'Pesquisa e Engenharia',
    description: 'Aterramento estrito, citações de código e checagem factual sem alucinação.',
    icon: 'beaker',
    scope: 'sources_and_agent_web',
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
    <div className="flex h-full w-full min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-12 bg-(--ui-background)">
      <div className="flex w-full max-w-xl flex-col items-center text-center">
        {/* Top Minimal Notebook Icon */}
        <div className="mb-6 flex size-12 items-center justify-center rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-foreground shadow-sm">
          <Codicon name="book" className="size-6" />
        </div>

        {/* Question Header */}
        <p className="text-sm font-medium text-(--ui-text-secondary) mb-1.5">
          No que você está trabalhando?
        </p>

        {/* Big Clean Title Input & Continue Button */}
        <form onSubmit={handleCreate} className="relative mb-10 w-full">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Dê um nome ao seu Codex..."
            autoFocus
            className="w-full rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) py-4 pl-6 pr-16 text-xl font-medium tracking-tight text-foreground placeholder:text-(--ui-text-tertiary) focus:border-(--ui-stroke-primary) focus:outline-hidden focus:ring-2 focus:ring-(--ui-stroke-tertiary) shadow-sm transition-all"
          />

          <button
            type="submit"
            disabled={!title.trim()}
            title="Criar Codex"
            className={cn(
              'absolute right-3.5 top-1/2 -translate-y-1/2 flex size-10 items-center justify-center rounded-full transition-all',
              title.trim()
                ? 'bg-foreground text-background shadow-sm hover:opacity-90 hover:scale-105 active:scale-95'
                : 'bg-(--ui-control-hover-background) text-(--ui-text-tertiary) opacity-50 cursor-not-allowed'
            )}
          >
            <Codicon name="arrow-right" className="size-5 stroke-[2]" />
          </button>
        </form>

        {/* Intent Preset Cards */}
        <div className="grid w-full grid-cols-1 md:grid-cols-3 gap-3.5">
          {INTENT_OPTIONS.map((intent) => {
            const isSelected = intent.id === selectedIntentId

            return (
              <button
                key={intent.id}
                type="button"
                onClick={() => setSelectedIntentId(intent.id)}
                className={cn(
                  'relative flex flex-col items-start gap-2.5 rounded-2xl border p-5 text-left transition-all duration-150',
                  isSelected
                    ? 'border-(--ui-stroke-primary) bg-(--ui-control-active-background) shadow-sm text-foreground ring-1 ring-(--ui-stroke-tertiary)'
                    : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-secondary) hover:border-(--ui-stroke-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
                )}
              >
                {/* Checkmark Badge */}
                {isSelected && (
                  <div className="absolute right-3.5 top-3.5 flex size-4.5 items-center justify-center rounded-full bg-foreground text-background">
                    <Codicon name="check" className="size-3 stroke-[2.5]" />
                  </div>
                )}

                <div
                  className={cn(
                    'flex size-8 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary)',
                    isSelected ? 'bg-(--ui-background) text-foreground' : 'bg-(--ui-background) text-(--ui-text-tertiary)'
                  )}
                >
                  <Codicon name={intent.icon} className="size-4.5" />
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-foreground">{intent.title}</span>
                  <p className="text-[11px] leading-relaxed text-(--ui-text-tertiary)">{intent.description}</p>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
