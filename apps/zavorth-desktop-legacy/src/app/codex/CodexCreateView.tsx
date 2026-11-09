/**
 * Codex Create View
 *
 * Gemini & Apple-grade minimalist creation interface.
 * Prominent book icon, clean header, borderless headline input,
 * and elegant rounded intent selection cards.
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { createCodex, type CodexScopeMode } from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexCreateViewProps {
  readonly onCreated: (newCodexId: string) => void
  readonly initialTitle?: string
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

export function CodexCreateView({ onCreated, initialTitle = '' }: CodexCreateViewProps) {
  const [title, setTitle] = useState(initialTitle)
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
    <div className="flex h-full w-full min-h-0 flex-1 flex-col items-center justify-center px-6 py-12 bg-(--ui-background) select-none">
      <div className="flex w-full max-w-2xl flex-col items-center text-center">
        {/* Prominent, elegant Book Icon */}
        <div className="mb-4 flex items-center justify-center text-foreground/80 transition-transform duration-200 hover:scale-105">
          <svg
            className="size-16 stroke-[1.5] text-foreground/90"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
            <path d="M6 6h10" />
            <path d="M6 10h10" />
            <path d="M6 14h6" />
          </svg>
        </div>

        {/* Clean Subtitle */}
        <p className="text-base font-normal text-(--ui-text-secondary) mb-3">
          No que você está trabalhando?
        </p>

        {/* Headline Input with Dynamic Submit Arrow */}
        <form onSubmit={handleCreate} className="relative flex items-center justify-center w-full max-w-2xl mb-10">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Dê um nome ao seu Codex..."
            autoFocus
            className="w-full text-center text-2xl sm:text-3xl font-semibold tracking-tight text-foreground placeholder:text-(--ui-text-tertiary)/50 bg-transparent border-0 focus:outline-hidden px-14"
          />

          {title.trim() && (
            <button
              type="submit"
              title="Criar Codex"
              className="absolute right-2 flex size-10 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-all hover:scale-110 active:scale-95"
            >
              <svg
                className="size-5 stroke-[2.5]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </button>
          )}
        </form>

        {/* Intent Cards (Gemini Rounded Capsules) */}
        <div className="flex flex-wrap items-stretch justify-center gap-3.5 w-full">
          {INTENT_OPTIONS.map((intent) => {
            const isSelected = intent.id === selectedIntentId

            return (
              <button
                key={intent.id}
                type="button"
                onClick={() => setSelectedIntentId(intent.id)}
                className={cn(
                  'relative flex flex-col justify-between w-48 rounded-2xl p-4.5 text-left transition-all duration-150',
                  isSelected
                    ? 'bg-(--ui-control-active-background) text-foreground border border-(--ui-stroke-secondary) shadow-sm ring-1 ring-(--ui-stroke-secondary)/40'
                    : 'bg-(--ui-control-background)/60 text-(--ui-text-secondary) border border-transparent hover:bg-(--ui-control-hover-background) hover:text-foreground'
                )}
              >
                <div className="flex items-center justify-between w-full mb-3">
                  <div className="text-foreground opacity-90 flex items-center justify-center">
                    <Codicon name={intent.icon} className="size-5" />
                  </div>

                  {isSelected && (
                    <div className="flex size-4.5 items-center justify-center rounded-full bg-foreground text-background shadow-xs">
                      <svg
                        className="size-3 stroke-[3]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </div>
                  )}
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
