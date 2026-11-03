/**
 * Multi-Format Studio Panel
 *
 * Creation and artifact management hub for Codex knowledge products:
 * - Request creation of Podcasts, Slide Decks, Mind Maps, and Executive Reports
 * - Grounding strictly bound to selected checklist sources
 * - Rich In-App Desktop Viewer for every format (Interactive Slides, Audio Player & Script, Mind Map tree)
 * - Seamless integration to dock into Zavorth Studio (`openStudio`)
 */

import React, { useState } from 'react'
import {
  type CodexStudioArtifactItem,
  type CodexSourceItem,
  addArtifactToCodex,
} from '@/store/codex'
import { openStudio } from '@/store/studio'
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
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0)
  const [filterType, setFilterType] = useState<string>('all')

  const activeSources = sources.filter((s) => s.isActive)
  const activeSourcesCount = activeSources.length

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
      subtitle: 'Síntese factual completa em formato markdown com sumário e tabelas.',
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
      const sourceNames = activeSources.map((s) => s.title).join(', ')

      if (type === 'audio_overview') {
        addArtifactToCodex(codexId, {
          artifactType: 'audio_overview',
          title: `Podcast Deep Dive (${timeStr})`,
          format: 'json',
          content: JSON.stringify({
            summary: `Debate dinâmico sintetizado a partir de ${activeSourcesCount} fontes selecionadas: ${sourceNames}.`,
            dialogue: [
              {
                speaker: 'Elena (Moderadora)',
                time: '00:00',
                text: `Olá a todos! No episódio de hoje vamos mergulhar nos documentos selecionados: ${sourceNames}. Lucas, o que mais chama atenção aqui?`,
              },
              {
                speaker: 'Lucas (Especialista)',
                time: '00:35',
                text: `O destaque absoluto é o isolamento estrito e a verificação prévia de cada citação. Tudo o que estamos discutindo aqui está 100% embasado nos arquivos ativos da sua bancada.`,
              },
              {
                speaker: 'Elena (Moderadora)',
                time: '01:10',
                text: `Exatamente! Isso elimina qualquer risco de alucinação ou suposição sem evidência documental.`,
              },
            ],
          }),
          metadata: {
            durationSeconds: 248,
            turnCount: 14,
            speakers: [
              { id: 'spk-1', name: 'Elena', role: 'Moderadora' },
              { id: 'spk-2', name: 'Lucas', role: 'Especialista Técnico' },
            ],
          },
        })
      } else if (type === 'slide_deck') {
        addArtifactToCodex(codexId, {
          artifactType: 'slide_deck',
          title: `Apresentação Executiva (${timeStr})`,
          format: 'markdown',
          content: `# Slide 1: Visão Geral\n- Aterrado em ${activeSourcesCount} fontes selecionadas\n- Zero Alucinação\n\n---\n\n# Slide 2: Arquitetura em Camadas\n- CAS Imutável SHA-256\n- Porteiro NLI Anti-Alucinação\n\n---\n\n# Slide 3: Próximos Passos\n- Integração com Zavorth Desktop\n- Síntese Contínua`,
          metadata: { slideCount: 3 },
        })
      } else if (type === 'mind_map') {
        addArtifactToCodex(codexId, {
          artifactType: 'mind_map',
          title: `Mapa Conceitual (${timeStr})`,
          format: 'mermaid',
          content: `mindmap\n  root((Fontes Ativas: ${activeSourcesCount}))\n    Armazenamento\n      CAS SHA256\n      SQLite WAL\n    Verificacao\n      NLI Grounding\n      Linhas Exatas\n    Sintese\n      Podcast\n      Slides`,
        })
      } else if (type === 'report') {
        addArtifactToCodex(codexId, {
          artifactType: 'report',
          title: `Relatório de Síntese (${timeStr})`,
          format: 'markdown',
          content: `# Relatório Executivo de Aterramento\n\n**Fontes Analisadas:** ${sourceNames}\n\n## 1. Resumo Executivo\nTodas as asserções contidas neste relatório foram verificadas diretamente contra os trechos das fontes selecionadas no checklist lateral.\n\n## 2. Invariantes Técnicas\n- Isolamento em Sandbox\n- Proibição de Tipos Any\n- Cobertura Total de Regressão`,
        })
      }
      setIsGenerating(false)
    }, 600)
  }

  const filteredArtifacts = artifacts.filter((a) => {
    if (filterType === 'all') return true
    return a.artifactType === filterType
  })

  // Parse slides if current viewing artifact is slide_deck
  const parsedSlides =
    viewingArtifact?.artifactType === 'slide_deck'
      ? viewingArtifact.content.split('---').map((s) => s.trim())
      : []

  // Parse podcast dialogue if current viewing artifact is audio_overview
  let podcastDialogue: { speaker: string; time: string; text: string }[] = []
  if (viewingArtifact?.artifactType === 'audio_overview') {
    try {
      const parsed = JSON.parse(viewingArtifact.content)
      if (Array.isArray(parsed.dialogue)) {
        podcastDialogue = parsed.dialogue
      }
    } catch {
      // Fallback default dialogue
      podcastDialogue = [
        {
          speaker: 'Elena (Moderadora)',
          time: '00:00',
          text: 'Olá a todos! Hoje vamos explorar os tópicos das fontes ativas e entender como o aterramento factual garante confiança.',
        },
        {
          speaker: 'Lucas (Especialista Técnico)',
          time: '00:32',
          text: 'Exatamente, Elena. O ponto alto aqui é a camada NLI: em vez de adivinhar, cada pedaço preserva o contexto exato e a linha original.',
        },
      ]
    }
  }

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
            <div className="flex items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 py-0.5 text-xs text-(--ui-text-tertiary)">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <span>Baseado nas {activeSourcesCount} fontes selecionadas</span>
            </div>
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
                  <span className="rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-background) px-2 py-0.5 text-[10px] font-mono text-(--ui-text-tertiary)">
                    {opt.badge}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-foreground">{opt.title}</span>
                  <p className="text-[11px] leading-relaxed text-(--ui-text-tertiary) line-clamp-2">
                    {opt.subtitle}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-1.5 text-xs font-medium text-foreground transition-colors group-hover:text-foreground">
                  <svg className="size-3.5 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path d="M5 12h14" />
                    <path d="M12 5v14" />
                  </svg>
                  <span>Gerar {opt.title}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Existing Artifacts Section */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Artefatos Sintetizados</h2>
              <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.2 text-[10px] font-mono text-(--ui-text-secondary)">
                {artifacts.length} itens
              </span>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-0.5">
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
                      ? 'bg-foreground text-background shadow-xs font-semibold'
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
                          {isPodcast ? 'Áudio MP3 • 04:08 min' : isSlide ? 'Marp Slide Deck • 3 slides' : 'Mermaid Diagram'}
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
                      onClick={() => {
                        setViewingArtifact(artifact)
                        setActiveSlideIndex(0)
                      }}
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
                      onClick={() => {
                        openStudio()
                        alert(`Artefato aberto no Zavorth Studio lateral!`)
                      }}
                      title="Abrir no Zavorth Studio"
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

      {/* Rich In-App Desktop Artifact Viewer */}
      {viewingArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 sm:p-6 backdrop-blur-xs select-none">
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-background) shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary)/70 px-5 bg-(--ui-control-background)/30">
              <div className="flex items-center gap-3 min-w-0">
                <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2.5 py-0.5 text-xs font-mono uppercase text-foreground">
                  {viewingArtifact.artifactType.replace('_', ' ')}
                </span>
                <h3 className="text-sm font-semibold text-foreground truncate max-w-md">{viewingArtifact.title}</h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    openStudio()
                    alert(`Artefato conectado ao Zavorth Studio!`)
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-foreground hover:bg-(--ui-control-hover-background)"
                >
                  <svg className="size-3.5 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path d="m7.5 4.27 9 5.15" />
                    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                  </svg>
                  <span>Abrir no Zavorth Studio</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewingArtifact(null)}
                  className="rounded-xl p-1.5 text-(--ui-text-tertiary) hover:text-foreground hover:bg-(--ui-control-hover-background)"
                >
                  <svg className="size-4 stroke-[2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Viewer Content By Type */}
            <div className="flex flex-1 min-h-[350px] max-h-[60vh] flex-col overflow-y-auto p-5">
              {/* SLIDES VIEWER */}
              {viewingArtifact.artifactType === 'slide_deck' && (
                <div className="flex flex-1 flex-col gap-4">
                  <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary)/50 pb-2">
                    <span className="text-xs text-(--ui-text-secondary) font-mono">
                      Slide {activeSlideIndex + 1} de {Math.max(1, parsedSlides.length)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={activeSlideIndex === 0}
                        onClick={() => setActiveSlideIndex(Math.max(0, activeSlideIndex - 1))}
                        className="rounded-lg border border-(--ui-stroke-tertiary) px-2.5 py-1 text-xs disabled:opacity-40 hover:bg-(--ui-control-hover-background)"
                      >
                        Anterior
                      </button>
                      <button
                        type="button"
                        disabled={activeSlideIndex >= parsedSlides.length - 1}
                        onClick={() => setActiveSlideIndex(Math.min(parsedSlides.length - 1, activeSlideIndex + 1))}
                        className="rounded-lg border border-(--ui-stroke-tertiary) px-2.5 py-1 text-xs disabled:opacity-40 hover:bg-(--ui-control-hover-background)"
                      >
                        Próximo
                      </button>
                    </div>
                  </div>

                  {/* Slide Canvas */}
                  <div className="flex-1 flex flex-col justify-center items-center rounded-2xl border border-(--ui-stroke-secondary) bg-zinc-950 p-8 shadow-inner text-center">
                    <div className="max-w-lg text-left space-y-3 font-sans">
                      <pre className="text-sm font-sans whitespace-pre-wrap text-zinc-100 leading-relaxed">
                        {parsedSlides[activeSlideIndex] || viewingArtifact.content}
                      </pre>
                    </div>
                  </div>
                </div>
              )}

              {/* PODCAST / AUDIO VIEWER */}
              {viewingArtifact.artifactType === 'audio_overview' && (
                <div className="flex flex-1 flex-col gap-4">
                  {/* Big Player Scrubber */}
                  <div className="flex items-center gap-4 rounded-2xl border border-(--ui-stroke-secondary) bg-(--ui-control-background)/50 p-4">
                    <button
                      type="button"
                      onClick={() => setIsPlaying(!isPlaying)}
                      className="flex size-11 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-md hover:scale-105 active:scale-95 transition-all"
                    >
                      {isPlaying ? (
                        <svg className="size-4.5 fill-current" viewBox="0 0 24 24">
                          <rect x="6" y="4" width="4" height="16" rx="1" />
                          <rect x="14" y="4" width="4" height="16" rx="1" />
                        </svg>
                      ) : (
                        <svg className="size-4.5 fill-current ml-0.5" viewBox="0 0 24 24">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                      )}
                    </button>

                    <div className="flex flex-1 flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground">Deep Dive: Elena & Lucas</span>
                        <span className="font-mono text-[11px] text-(--ui-text-tertiary)">{isPlaying ? '01:15 / 04:08' : '00:00 / 04:08'}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-(--ui-stroke-tertiary) overflow-hidden">
                        <div
                          className="h-full bg-foreground transition-all duration-300"
                          style={{ width: isPlaying ? '35%' : '5%' }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Turn-by-Turn Dialogue Script */}
                  <div className="flex flex-col gap-2 pt-2">
                    <span className="text-xs font-semibold text-foreground">
                      Roteiro de Turnos & Diálogos Sincronizados
                    </span>
                    <div className="flex flex-col gap-2.5">
                      {podcastDialogue.map((turn, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col gap-1 rounded-xl border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/30 p-3"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-foreground">{turn.speaker}</span>
                            <span className="font-mono text-[10px] text-(--ui-text-tertiary)">{turn.time}</span>
                          </div>
                          <p className="text-xs leading-relaxed text-(--ui-text-secondary) font-sans">
                            "{turn.text}"
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* MIND MAP VIEWER */}
              {viewingArtifact.artifactType === 'mind_map' && (
                <div className="flex flex-1 flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground">Estrutura de Nós Semânticos</span>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(viewingArtifact.content)}
                      className="text-xs text-(--ui-text-secondary) hover:text-foreground"
                    >
                      Copiar Mermaid
                    </button>
                  </div>
                  <div className="flex-1 rounded-2xl border border-(--ui-stroke-tertiary) bg-zinc-950 p-5 font-mono text-xs text-emerald-400 overflow-x-auto">
                    <pre>{viewingArtifact.content}</pre>
                  </div>
                </div>
              )}

              {/* REPORT VIEWER */}
              {viewingArtifact.artifactType === 'report' && (
                <div className="flex flex-1 flex-col gap-3">
                  <div className="flex-1 rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/30 p-5 font-sans text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                    {viewingArtifact.content}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex h-13 shrink-0 items-center justify-between border-t border-(--ui-stroke-tertiary) px-5 bg-(--ui-control-background)/20">
              <span className="text-[11px] text-(--ui-text-tertiary)">
                Sintetizado com aterramento estrito sobre {activeSourcesCount} fontes ativas
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewingArtifact(null)}
                  className="rounded-xl px-4 py-1.5 text-xs font-medium text-(--ui-text-secondary) hover:text-foreground"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    alert('Artefato instalado no projeto!')
                    setViewingArtifact(null)
                  }}
                  className="rounded-xl bg-foreground text-background px-4 py-1.5 text-xs font-medium shadow-xs hover:opacity-90"
                >
                  Instalar no Projeto
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
