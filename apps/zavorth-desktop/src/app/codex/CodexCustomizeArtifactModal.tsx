/**
 * Codex Customize Artifact Modal
 *
 * Pre-generation configuration dialog for synthesized artifacts:
 * - Format & Style selection (e.g. Dynamic 2-speaker debate vs Executive briefing)
 * - Duration selector cards (Curto ~2-3 min, Padrão ~5-8 min, Aprofundado ~12-15 min)
 * - Production language dropdown (defaults to user's locale)
 * - Custom guidance prompt input ("No que você quer que este artefato foque?")
 * - Confirmation with strict grounding badge
 */

import React, { useState } from 'react'
import { cn } from '@/lib/utils'

export type ArtifactKind = 'audio_overview' | 'slide_deck' | 'mind_map' | 'report'

export interface CodexCustomizeArtifactModalProps {
  readonly isOpen: boolean
  readonly type: ArtifactKind
  readonly activeSourcesCount: number
  readonly activeSourceNames: string
  readonly onClose: () => void
  readonly onGenerate: (config: {
    duration: 'short' | 'standard' | 'deep'
    language: string
    style: string
    focusPrompt: string
  }) => void
}

export function CodexCustomizeArtifactModal({
  isOpen,
  type,
  activeSourcesCount,
  activeSourceNames,
  onClose,
  onGenerate,
}: CodexCustomizeArtifactModalProps) {
  const [duration, setDuration] = useState<'short' | 'standard' | 'deep'>('standard')
  const [language, setLanguage] = useState('Português (Brasil)')
  const [style, setStyle] = useState('debate')
  const [focusPrompt, setFocusPrompt] = useState('')

  if (!isOpen) return null

  const typeTitles: Record<ArtifactKind, string> = {
    audio_overview: 'Personalizar Podcast Deep Dive',
    slide_deck: 'Personalizar Slides Executivos',
    mind_map: 'Personalizar Mapa Mental',
    report: 'Personalizar Relatório Executivo',
  }

  const durationOptions =
    type === 'audio_overview'
      ? [
          { id: 'short', label: 'Rápido', desc: '~2-3 minutos', sub: 'Visão geral pontual' },
          { id: 'standard', label: 'Padrão', desc: '~5-8 minutos', sub: 'Debate equilibrado' },
          { id: 'deep', label: 'Aprofundado', desc: '~12-15 minutos', sub: 'Análise técnica minuciosa' },
        ]
      : [
          { id: 'short', label: 'Compacto', desc: '3 a 5 itens', sub: 'Resumo essencial' },
          { id: 'standard', label: 'Padrão', desc: '8 a 12 itens', sub: 'Cobertura estruturada' },
          { id: 'deep', label: 'Completo', desc: '20+ itens', sub: 'Mapeamento exaustivo' },
        ]

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onGenerate({
      duration,
      language,
      style,
      focusPrompt: focusPrompt.trim(),
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs select-none">
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 px-6 bg-(--ui-control-background)/30">
          <div className="flex items-center gap-2.5">
            <svg className="size-4.5 stroke-[2] text-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M4 21v-7" />
              <path d="M4 10V3" />
              <path d="M12 21v-9" />
              <path d="M12 8V3" />
              <path d="M20 21v-5" />
              <path d="M20 12V3" />
              <path d="M1 14h6" />
              <path d="M9 8h6" />
              <path d="M17 16h6" />
            </svg>
            <h2 className="text-sm font-semibold text-foreground">{typeTitles[type]}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background)"
          >
            <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
          {/* Executive Source Grounding Card */}
          <div className="flex items-center justify-between rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/40 px-4 py-3">
            <div className="flex items-center gap-2.5 text-xs">
              <span className="flex size-6 items-center justify-center rounded-lg bg-foreground/10 text-foreground">
                <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" />
                  <path d="M6 6h10" />
                  <path d="M6 10h10" />
                </svg>
              </span>
              <div className="flex flex-col">
                <span className="font-semibold text-foreground">{activeSourcesCount} fontes ativas selecionadas</span>
                <span className="text-[10px] text-(--ui-text-tertiary)">Base documental para a síntese</span>
              </div>
            </div>
            <span className="truncate max-w-[240px] text-[11px] font-mono text-(--ui-text-secondary) bg-(--ui-background) px-2.5 py-1 rounded-lg border border-(--ui-stroke-tertiary)" title={activeSourceNames}>
              {activeSourceNames}
            </span>
          </div>

          {/* Duration Selector Cards */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-semibold text-foreground">Extensão & Duração</label>
            <div className="grid grid-cols-3 gap-2.5">
              {durationOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDuration(opt.id as typeof duration)}
                  className={cn(
                    'flex flex-col items-start rounded-xl border p-3 text-left transition-all',
                    duration === opt.id
                      ? 'border-foreground bg-foreground text-background shadow-xs font-semibold'
                      : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
                  )}
                >
                  <span className="text-xs">{opt.label}</span>
                  <span className={cn('text-[11px] font-mono mt-0.5', duration === opt.id ? 'text-background/90' : 'text-foreground')}>
                    {opt.desc}
                  </span>
                  <span className={cn('text-[9px] mt-1', duration === opt.id ? 'text-background/70' : 'text-(--ui-text-tertiary)')}>
                    {opt.sub}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Language Selector */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-foreground">Idioma de Produção</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="h-9 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs text-foreground focus:border-foreground focus:outline-hidden"
            >
              <option value="Português (Brasil)">Português (Brasil)</option>
              <option value="English (US)">English (US)</option>
              <option value="Español">Español</option>
              <option value="Français">Français</option>
            </select>
          </div>

          {/* Style Selector (when Podcast) */}
          {type === 'audio_overview' && (
            <div className="flex flex-col gap-2">
              <label className="text-xs font-semibold text-foreground">Formato do Diálogo</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'debate', label: 'Debate com 2 Apresentadores', desc: 'Elena (Host) & Lucas (Especialista)' },
                  { id: 'lecture', label: 'Aula Técnica / Monólogo', desc: 'Explicação aprofundada estruturada' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStyle(s.id)}
                    className={cn(
                      'flex flex-col items-start rounded-xl border p-2.5 text-left transition-all',
                      style === s.id
                        ? 'border-foreground bg-foreground text-background font-semibold shadow-xs'
                        : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 text-(--ui-text-secondary) hover:text-foreground'
                    )}
                  >
                    <span className="text-xs">{s.label}</span>
                    <span className={cn('text-[10px] mt-0.5', style === s.id ? 'text-background/80' : 'text-(--ui-text-tertiary)')}>
                      {s.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Custom Focus Prompt Input */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">Foco Específico (Opcional)</label>
              <span className="text-[10px] text-(--ui-text-tertiary)">Diretriz de síntese</span>
            </div>
            <textarea
              rows={3}
              value={focusPrompt}
              onChange={(e) => setFocusPrompt(e.target.value)}
              placeholder="Ex: Foque exclusivamente na arquitetura de segurança CAS SHA-256 e ignore partes de marketing..."
              className="rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-3 text-xs text-foreground placeholder:text-(--ui-text-tertiary) focus:border-foreground focus:outline-hidden resize-none leading-relaxed"
            />
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-(--ui-stroke-tertiary)/60 mt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl bg-foreground text-background px-5 py-2 text-xs font-medium shadow-xs hover:opacity-90 transition-opacity"
            >
              <svg className="size-3.5 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path d="M5 12h14" />
                <path d="M12 5v14" />
              </svg>
              <span>Gerar Artefato</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
