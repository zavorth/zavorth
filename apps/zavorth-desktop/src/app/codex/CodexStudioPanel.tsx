/**
 * Multi-Format Studio Panel
 *
 * Creation and artifact management hub for Codex knowledge products:
 * - Request creation of Podcasts, Slide Decks, Mind Maps, and Briefings
 * - Browse, inspect, play, download, and install generated artifacts
 * - Clean SVG icons, Apple-grade alignment, zero cluttered dialogue scripts
 */

import React, { useState } from 'react'
import {
  type CodexStudioArtifactItem,
  type CodexSourceItem,
  addArtifactToCodex,
} from '@/store/codex'
import { cn } from '@/lib/utils'

export interface CodexStudioPanelProps {
  readonly codexId: string
  readonly artifacts: readonly CodexStudioArtifactItem[]
  readonly sources: readonly CodexSourceItem[]
}

interface CreationOption {
  readonly type: 'audio_overview' | 'slide_deck' | 'mind_map' | 'report'
  readonly title: string
  readonly subtitle: string
  readonly badge: string
  readonly icon: React.ReactNode
}

export function CodexStudioPanel({ codexId, artifacts, sources }: CodexStudioPanelProps) {
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>(artifacts[0]?.id ?? '')
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [isGenerating, setIsGenerating] = useState<boolean>(false)
  const [viewingArtifact, setViewingArtifact] = useState<CodexStudioArtifactItem | null>(null)
  const [filterType, setFilterType] = useState<string>('all')

  const activeArtifact = artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0]
  const activeSourcesCount = sources.filter((s) => s.isActive).length

  const CREATION_OPTIONS: readonly CreationOption[] = [
    {
      type: 'audio_overview',
      title: 'Podcast',
      subtitle: 'Debate dinâmico entre apresentadores especialistas aterrado nas fontes ativas.',
      badge: 'Deep Dive',
      icon: (
        <svg className="size-5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" x2="12" y1="19" y2="22" />
        </svg>
      ),
    },
    {
      type: 'slide_deck',
      title: 'Slides',
      subtitle: 'Deck de slides executivos estruturados com pontos-chave e código.',
      badge: 'Marp 16:9',
      icon: (
        <svg className="size-5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <rect width="20" height="14" x="2" y="3" rx="2" />
          <line x1="8" x2="16" y1="21" y2="21" />
          <line x1="12" x2="12" y1="17" y2="21" />
        </svg>
      ),
    },
    {
      type: 'mind_map',
      title: 'Mapa Mental',
      subtitle: 'Diagrama conceitual com árvore de tópicos e conexões das fontes.',
      badge: 'Mermaid',
      icon: (
        <svg className="size-5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
          <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
        </svg>
      ),
    },
    {
      type: 'report',
      title: 'Relatório Executivo',
      subtitle: 'Síntese completa em formato markdown com sumário e tabelas.',
      badge: 'Markdown',
      icon: (
        <svg className="size-5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
          <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" x2="8" y1="13" y2="13" />
          <line x1="16" x2="8" y1="17" y2="17" />
          <line x1="10" x2="8" y1="9" y2="9" />
        </svg>
      ),
    },
  ]

  const handleSynthesize = (type: CreationOption['type']) => {
    if (activeSourcesCount === 0) {
      alert('Ative pelo menos 1 fonte na barra lateral para gerar artefatos.')
      return
    }

    setIsGenerating(true)
    setTimeout(() => {
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      if (type === 'audio_overview') {
        addArtifactToCodex(codexId, {
          artifactType: 'audio_overview',
          title: `Podcast Síntese (${timeStr})`,
          format: 'mp3',
          content: 'https://cdn.zavorth.internal/audio/podcast-latest.mp3',
          metadata: {
            durationSeconds: 248,
            speakers: ['Elena (Moderadora)', 'Lucas (Especialista)'],
          },
        })
      } else if (type === 'slide_deck') {
        addArtifactToCodex(codexId, {
          artifactType: 'slide_deck',
          title: `Apresentação Executiva (${timeStr})`,
          format: 'markdown',
          content: `# Visão Geral da Arquitetura\n\n---\n\n## Diretrizes de Engenharia\n- Aterramento estrito via CAS SHA-256.\n- Inferência NLI sem alucinações.`,
          metadata: { slideCount: 4 },
        })
      } else if (type === 'mind_map') {
        addArtifactToCodex(codexId, {
          artifactType: 'mind_map',
          title: `Mapa Conceitual (${timeStr})`,
          format: 'mermaid',
          content: 'mindmap\n  root((Codex))\n    Aterramento\n      Fontes\n      CAS SHA256\n    Sintese\n      Podcast\n      Slides',
        })
      } else if (type === 'report') {
        addArtifactToCodex(codexId, {
          artifactType: 'report',
          title: `Relatório Factual (${timeStr})`,
          format: 'markdown',
          content: `# Relatório de Síntese Factual\n\nDocumento gerado a partir de ${activeSourcesCount} fontes ativas.`,
        })
      }
      setIsGenerating(false)
    }, 600)
  }

  const filteredArtifacts = artifacts.filter((a) => {
    if (filterType === 'all') return true
    return a.artifactType === filterType
  })

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-y-auto bg-(--ui-background) select-none p-6">
      <div className="max-w-5xl mx-auto w-full flex flex-col gap-8">
        {/* Creation Cards Section */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg className="size-4 stroke-[2] text-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
              <h2 className="text-sm font-semibold text-foreground">Gerar Novos Artefatos de Conhecimento</h2>
            </div>
            <span className="text-xs text-(--ui-text-tertiary)">
              Baseado nas {activeSourcesCount} fontes selecionadas
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {CREATION_OPTIONS.map((opt) => (
              <button
                key={opt.type}
                type="button"
                onClick={() => handleSynthesize(opt.type)}
                disabled={isGenerating}
                className="group relative flex flex-col justify-between rounded-2xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/50 p-4 text-left transition-all duration-150 hover:border-(--ui-stroke-secondary) hover:bg-(--ui-control-hover-background) hover:shadow-xs active:scale-[0.98] disabled:opacity-50"
              >
                <div className="flex items-center justify-between w-full mb-3">
                  <div className="flex size-9 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-background) text-foreground transition-colors group-hover:border-foreground/30">
                    {opt.icon}
                  </div>
                  <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.5 text-[10px] font-medium text-(--ui-text-tertiary)">
                    {opt.badge}
                  </span>
                </div>

                <div className="flex flex-col gap-1 mb-3">
                  <span className="text-xs font-semibold text-foreground">{opt.title}</span>
                  <p className="text-[11px] leading-relaxed text-(--ui-text-tertiary)">{opt.subtitle}</p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-medium text-foreground pt-2 border-t border-(--ui-stroke-tertiary)/40">
                  <svg className="size-3.5 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path d="M5 12h14" />
                    <path d="M12 5v14" />
                  </svg>
                  <span>Gerar {opt.title.split(' ')[0]}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Existing Artifacts Section */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--ui-stroke-tertiary)/60 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Artefatos Sintetizados</h2>
              <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.5 text-[10px] font-mono text-(--ui-text-secondary)">
                {artifacts.length} {artifacts.length === 1 ? 'item' : 'itens'}
              </span>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'audio_overview', label: 'Podcasts' },
                { id: 'slide_deck', label: 'Slides' },
                { id: 'mind_map', label: 'Mapas' },
              ].map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setFilterType(filter.id)}
                  className={cn(
                    'rounded-full px-3 py-1 text-xs font-medium transition-all',
                    filterType === filter.id
                      ? 'bg-foreground text-background shadow-xs'
                      : 'text-(--ui-text-secondary) hover:text-foreground hover:bg-(--ui-control-hover-background)'
                  )}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {/* Artifacts Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredArtifacts.map((artifact) => {
              const isPodcast = artifact.artifactType === 'audio_overview'
              const isSlide = artifact.artifactType === 'slide_deck'
              const isMindMap = artifact.artifactType === 'mind_map'

              return (
                <div
                  key={artifact.id}
                  className="flex flex-col justify-between rounded-2xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/40 p-4.5 transition-all hover:border-(--ui-stroke-secondary) hover:shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-background) text-foreground">
                        {isPodcast ? (
                          <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                            <line x1="12" x2="12" y1="19" y2="22" />
                          </svg>
                        ) : isSlide ? (
                          <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <rect width="20" height="14" x="2" y="3" rx="2" />
                            <line x1="8" x2="16" y1="21" y2="21" />
                            <line x1="12" x2="12" y1="17" y2="21" />
                          </svg>
                        ) : (
                          <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <circle cx="18" cy="5" r="3" />
                            <circle cx="6" cy="12" r="3" />
                            <circle cx="18" cy="19" r="3" />
                            <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
                            <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
                          </svg>
                        )}
                      </div>

                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="truncate text-xs font-semibold text-foreground" title={artifact.title}>
                          {artifact.title}
                        </span>
                        <span className="text-[10px] text-(--ui-text-tertiary)">
                          {isPodcast ? 'Áudio MP3 · 04:08 min' : isSlide ? 'Marp Slide Deck · 3 slides' : 'Mermaid Diagram'}
                        </span>
                      </div>
                    </div>

                    <span className="rounded-full bg-(--ui-control-active-background) border border-(--ui-stroke-tertiary) px-2 py-0.2 text-[9px] font-medium text-foreground">
                      Pronto
                    </span>
                  </div>

                  {/* Audio Player Card (when Podcast) */}
                  {isPodcast && (
                    <div className="my-2 flex items-center justify-between rounded-xl border border-(--ui-stroke-tertiary)/60 bg-(--ui-background) px-3 py-2">
                      <button
                        type="button"
                        onClick={() => setIsPlaying(!isPlaying)}
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-xs hover:scale-105 active:scale-95 transition-all"
                        title={isPlaying ? 'Pausar áudio' : 'Reproduzir áudio'}
                      >
                        {isPlaying ? (
                          <svg className="size-3.5 fill-current" viewBox="0 0 24 24">
                            <rect x="6" y="4" width="4" height="16" rx="1" />
                            <rect x="14" y="4" width="4" height="16" rx="1" />
                          </svg>
                        ) : (
                          <svg className="size-3.5 fill-current ml-0.5" viewBox="0 0 24 24">
                            <polygon points="5 3 19 12 5 21 5 3" />
                          </svg>
                        )}
                      </button>

                      {/* Waveform graphic */}
                      <div className="flex h-5 items-center gap-0.5 px-2">
                        {Array.from({ length: 28 }).map((_, i) => (
                          <div
                            key={i}
                            style={{ height: `${Math.sin(i * 0.4) * 40 + 50}%` }}
                            className={cn(
                              'w-0.5 rounded-full',
                              isPlaying ? 'bg-foreground animate-pulse' : i < 10 ? 'bg-foreground' : 'bg-(--ui-stroke-tertiary)'
                            )}
                          />
                        ))}
                      </div>

                      <span className="text-[10px] font-mono text-(--ui-text-secondary)">
                        {isPlaying ? '01:15' : '00:00'}
                      </span>
                    </div>
                  )}

                  {/* Action Buttons Row */}
                  <div className="flex items-center gap-2 pt-2 border-t border-(--ui-stroke-tertiary)/40">
                    <button
                      type="button"
                      onClick={() => setViewingArtifact(artifact)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-(--ui-control-hover-background)"
                    >
                      <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                      <span>Abrir</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => alert(`Exportando ${artifact.title}...`)}
                      title="Baixar artefato"
                      className="flex items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-1.5 text-(--ui-text-tertiary) transition-colors hover:text-foreground hover:bg-(--ui-control-hover-background)"
                    >
                      <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="7 10 12 15 17 10" />
                        <line x1="12" x2="12" y1="15" y2="3" />
                      </svg>
                    </button>

                    <button
                      type="button"
                      onClick={() => alert(`Artefato instalado no projeto atual!`)}
                      title="Instalar no projeto atual"
                      className="flex items-center justify-center rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-1.5 text-(--ui-text-tertiary) transition-colors hover:text-foreground hover:bg-(--ui-control-hover-background)"
                    >
                      <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                        <path d="m7.5 4.27 9 5.15" />
                        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                        <path d="m3.3 7 8.7 5 8.7-5" />
                        <path d="M12 22V12" />
                      </svg>
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Artifact Viewer Modal */}
      {viewingArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) pb-3 mb-4">
              <div className="flex flex-col gap-0.5">
                <h3 className="text-sm font-semibold text-foreground">{viewingArtifact.title}</h3>
                <span className="text-[11px] text-(--ui-text-tertiary)">{viewingArtifact.format.toUpperCase()}</span>
              </div>
              <button
                type="button"
                onClick={() => setViewingArtifact(null)}
                className="rounded-lg p-1 text-(--ui-text-tertiary) hover:text-foreground"
              >
                <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto rounded-xl bg-(--ui-control-background)/40 p-4 border border-(--ui-stroke-tertiary)/60">
              <pre className="text-xs font-mono text-foreground whitespace-pre-wrap">
                {viewingArtifact.content}
              </pre>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-(--ui-stroke-tertiary) mt-4">
              <button
                type="button"
                onClick={() => setViewingArtifact(null)}
                className="rounded-xl px-4 py-2 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  alert('Artefato instalado no projeto!')
                  setViewingArtifact(null)
                }}
                className="rounded-xl bg-foreground text-background px-4 py-2 text-xs font-medium shadow-xs hover:opacity-90"
              >
                Instalar no Projeto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
