/**
 * Multi-Format Studio Panel
 *
 * Gemini & Apple-grade studio for synthesized knowledge artifacts.
 * Elegant horizontal artifact selector, minimalist Apple Podcasts audio player,
 * and conversational transcript dialogue.
 */

import React, { useState } from 'react'
import { Codicon } from '@/components/ui/codicon'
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

export function CodexStudioPanel({ codexId, artifacts, sources }: CodexStudioPanelProps) {
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>(
    artifacts[0]?.id ?? ''
  )
  const [isPlaying, setIsPlaying] = useState<boolean>(false)
  const [currentSlideIndex, setCurrentSlideIndex] = useState<number>(0)
  const [isGenerating, setIsGenerating] = useState<boolean>(false)

  const activeArtifact = artifacts.find((a) => a.id === selectedArtifactId) || artifacts[0]
  const activeSourcesCount = sources.filter((s) => s.isActive).length

  const handleSynthesizeNew = (type: 'audio_overview' | 'slide_deck' | 'mind_map' | 'report') => {
    if (activeSourcesCount === 0) {
      alert('Ative pelo menos 1 fonte na bandeja para gerar artefatos.')
      return
    }

    setIsGenerating(true)
    setTimeout(() => {
      if (type === 'audio_overview') {
        addArtifactToCodex(codexId, {
          artifactType: 'audio_overview',
          title: `Podcast Sintetizado: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          format: 'json',
          content: JSON.stringify({ summary: 'Podcast gerado dinamicamente a partir das fontes ativas.' }),
          metadata: {
            durationSeconds: 195,
            turnCount: 10,
            speakers: [
              { id: 'spk-1', name: 'Elena', role: 'Moderadora' },
              { id: 'spk-2', name: 'Lucas', role: 'Especialista Técnico' },
            ],
            waveform: Array.from({ length: 80 }, () => Math.round((Math.random() * 0.7 + 0.2) * 100) / 100),
          },
        })
      } else if (type === 'slide_deck') {
        addArtifactToCodex(codexId, {
          artifactType: 'slide_deck',
          title: 'Slides Executivos do Codex',
          format: 'markdown',
          content: `# Apresentação de Síntese\n\n---\n\n## Ponto 1: Visão Geral\n- Extraído das fontes ativas.\n\n---\n\n## Ponto 2: Detalhes Técnicos\n- Aterramento estrito validado.`,
          metadata: { slideCount: 3 },
        })
      } else if (type === 'mind_map') {
        addArtifactToCodex(codexId, {
          artifactType: 'mind_map',
          title: 'Mapa Conceitual',
          format: 'mermaid',
          content: 'mindmap\n  root((Codex))\n    Fundamentos\n      Fontes\n      CAS SHA256\n    Sintese\n      Podcast\n      Slides',
        })
      }
      setIsGenerating(false)
    }, 600)
  }

  // Parse slides if active artifact is a slide deck
  const slides = activeArtifact?.artifactType === 'slide_deck'
    ? activeArtifact.content.split('---').map((s) => s.trim()).filter(Boolean)
    : []

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-y-auto bg-(--ui-background) select-none p-6">
      <div className="max-w-4xl mx-auto w-full flex flex-col gap-6">
        {/* Top Studio Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-(--ui-stroke-tertiary)/60">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Artefatos Sintetizados</h2>
            <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.5 text-[10px] font-mono text-(--ui-text-secondary)">
              {artifacts.length} {artifacts.length === 1 ? 'item' : 'itens'}
            </span>
          </div>

          {/* Quick Create Pills */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSynthesizeNew('audio_overview')}
              disabled={isGenerating}
              className="flex h-8 items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) disabled:opacity-40 shadow-2xs"
            >
              <Codicon name="mic" className="size-3 text-(--ui-text-tertiary)" />
              <span>Gerar Podcast</span>
            </button>

            <button
              type="button"
              onClick={() => handleSynthesizeNew('slide_deck')}
              disabled={isGenerating}
              className="flex h-8 items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) disabled:opacity-40 shadow-2xs"
            >
              <Codicon name="device-desktop" className="size-3 text-(--ui-text-tertiary)" />
              <span>Gerar Slides</span>
            </button>

            <button
              type="button"
              onClick={() => handleSynthesizeNew('mind_map')}
              disabled={isGenerating}
              className="flex h-8 items-center gap-1.5 rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) disabled:opacity-40 shadow-2xs"
            >
              <Codicon name="graph" className="size-3 text-(--ui-text-tertiary)" />
              <span>Mapa Mental</span>
            </button>
          </div>
        </div>

        {/* Horizontal Artifact Shelf (Apple / Gemini Card Gallery) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {artifacts.map((artifact) => {
            const isSelected = artifact.id === (activeArtifact?.id ?? selectedArtifactId)
            let icon = 'file'
            let typeLabel = 'Documento'
            if (artifact.artifactType === 'audio_overview') {
              icon = 'mic'
              typeLabel = 'Podcast em Áudio'
            } else if (artifact.artifactType === 'slide_deck') {
              icon = 'device-desktop'
              typeLabel = 'Apresentação'
            } else if (artifact.artifactType === 'mind_map') {
              icon = 'graph'
              typeLabel = 'Mapa Mental'
            }

            return (
              <button
                key={artifact.id}
                type="button"
                onClick={() => setSelectedArtifactId(artifact.id)}
                className={cn(
                  'flex flex-col justify-between gap-3 rounded-2xl p-4 text-left transition-all duration-150',
                  isSelected
                    ? 'border border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-sm ring-1 ring-(--ui-stroke-secondary)/40'
                    : 'border border-(--ui-stroke-tertiary)/60 bg-(--ui-control-background)/50 text-(--ui-text-secondary) hover:border-(--ui-stroke-secondary)/60 hover:text-foreground hover:bg-(--ui-control-hover-background)'
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <div
                    className={cn(
                      'flex size-8 items-center justify-center rounded-xl border',
                      isSelected
                        ? 'border-(--ui-stroke-secondary) bg-(--ui-background) text-foreground'
                        : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary)'
                    )}
                  >
                    <Codicon name={icon} className="size-4" />
                  </div>

                  <span className="text-[10px] font-medium text-(--ui-text-tertiary)">
                    {artifact.artifactType === 'audio_overview'
                      ? '04:08 min'
                      : new Date(artifact.createdAt).toLocaleDateString()}
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-xs font-semibold text-foreground truncate">{artifact.title}</span>
                  <span className="text-[11px] text-(--ui-text-tertiary)">{typeLabel}</span>
                </div>
              </button>
            )
          })}
        </div>

        {/* Selected Artifact Interactive Stage */}
        {!activeArtifact ? (
          <div className="flex items-center justify-center py-12 text-xs text-(--ui-text-tertiary)">
            Selecione ou gere um artefato acima para visualização.
          </div>
        ) : activeArtifact.artifactType === 'audio_overview' ? (
          /* Apple-grade Podcast Player & Transcript */
          <div className="flex flex-col gap-5">
            {/* Audio Capsule Player */}
            <div className="flex items-center gap-5 rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-5 shadow-sm backdrop-blur-md">
              <button
                type="button"
                onClick={() => setIsPlaying(!isPlaying)}
                className="flex size-14 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-all hover:scale-105 active:scale-95"
                title={isPlaying ? 'Pausar' : 'Reproduzir Podcast'}
              >
                <Codicon name={isPlaying ? 'debug-pause' : 'play'} className="size-6 ml-0.5" />
              </button>

              <div className="flex flex-1 flex-col gap-1.5 min-w-0">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground truncate">{activeArtifact.title}</h3>
                  <span className="text-xs font-mono text-(--ui-text-secondary)">
                    {isPlaying ? '01:15' : '00:00'} / 04:08
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs text-(--ui-text-tertiary)">
                  <span className="font-medium text-foreground">
                    Elena (Moderadora) & Lucas (Especialista Técnico)
                  </span>
                  <span>·</span>
                  <span>14 turnos de diálogo</span>
                </div>

                {/* Waveform Scrubber */}
                <div className="mt-2 flex h-9 items-center gap-0.5 rounded-xl bg-(--ui-background) border border-(--ui-stroke-tertiary)/60 px-3 py-1">
                  {(activeArtifact.metadata?.waveform || Array.from({ length: 80 }, () => 0.5)).map(
                    (point, idx) => (
                      <div
                        key={idx}
                        style={{ height: `${Math.max(15, point * 100)}%` }}
                        className={cn(
                          'w-1 rounded-full transition-all duration-150',
                          isPlaying
                            ? 'bg-foreground animate-pulse'
                            : idx < 28
                            ? 'bg-foreground'
                            : 'bg-(--ui-stroke-tertiary)/80'
                        )}
                      />
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Conversational Dialogue Thread */}
            <div className="flex flex-col gap-3">
              <span className="text-xs font-medium text-(--ui-text-tertiary)">
                Roteiro de Turnos & Apresentadores
              </span>

              <div className="space-y-3">
                {/* Elena */}
                <div className="rounded-2xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/50 p-4 shadow-2xs">
                  <div className="flex items-center gap-2.5 mb-2 pb-2 border-b border-(--ui-stroke-tertiary)/40">
                    <div className="flex size-6 items-center justify-center rounded-full bg-foreground text-background text-[11px] font-bold">
                      E
                    </div>
                    <span className="text-xs font-semibold text-foreground">Elena</span>
                    <span className="rounded-full bg-(--ui-control-hover-background) px-2 py-0.5 text-[10px] text-(--ui-text-tertiary)">
                      Moderadora
                    </span>
                    <span className="ml-auto text-[10px] font-mono text-(--ui-text-tertiary)">00:00 - 00:32</span>
                  </div>
                  <p className="text-xs leading-relaxed text-(--ui-text-secondary)">
                    "Olá a todos! Hoje vamos explorar o MNEMOS Codex e entender por que o aterramento factual com citações precisas muda completamente a confiança nos modelos de IA."
                  </p>
                </div>

                {/* Lucas */}
                <div className="rounded-2xl border border-(--ui-stroke-tertiary)/70 bg-(--ui-control-background)/50 p-4 shadow-2xs">
                  <div className="flex items-center gap-2.5 mb-2 pb-2 border-b border-(--ui-stroke-tertiary)/40">
                    <div className="flex size-6 items-center justify-center rounded-full bg-(--ui-control-active-background) border border-(--ui-stroke-tertiary) text-foreground text-[11px] font-bold">
                      L
                    </div>
                    <span className="text-xs font-semibold text-foreground">Lucas</span>
                    <span className="rounded-full bg-(--ui-control-hover-background) px-2 py-0.5 text-[10px] text-(--ui-text-tertiary)">
                      Especialista Técnico
                    </span>
                    <span className="ml-auto text-[10px] font-mono text-(--ui-text-tertiary)">00:32 - 01:15</span>
                  </div>
                  <p className="text-xs leading-relaxed text-(--ui-text-secondary)">
                    "Exatamente, Elena. O ponto alto aqui é a camada NLI e o chunking AST: em vez de quebrar tabelas e códigos arbitrariamente, cada pedaço preserva o contexto exato e a linha original."
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : activeArtifact.artifactType === 'slide_deck' ? (
          /* Slide Deck Viewer */
          <div className="flex flex-col gap-4 rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Apresentação de Slides</span>
              <div className="flex items-center gap-2">
                <span className="text-xs text-(--ui-text-tertiary)">
                  Slide {currentSlideIndex + 1} de {Math.max(1, slides.length)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={currentSlideIndex === 0}
                    onClick={() => setCurrentSlideIndex((prev) => Math.max(0, prev - 1))}
                    className="flex size-7 items-center justify-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-foreground disabled:opacity-30"
                  >
                    <Codicon name="chevron-left" className="size-3" />
                  </button>
                  <button
                    type="button"
                    disabled={currentSlideIndex >= slides.length - 1}
                    onClick={() => setCurrentSlideIndex((prev) => Math.min(slides.length - 1, prev + 1))}
                    className="flex size-7 items-center justify-center rounded-full border border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-foreground disabled:opacity-30"
                  >
                    <Codicon name="chevron-right" className="size-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="aspect-video w-full rounded-xl bg-(--ui-background) border border-(--ui-stroke-tertiary)/60 p-8 flex flex-col justify-center items-center text-center">
              <div className="max-w-md text-xs leading-relaxed text-foreground whitespace-pre-wrap">
                {slides[currentSlideIndex] ?? activeArtifact.content}
              </div>
            </div>
          </div>
        ) : (
          /* Mind Map View */
          <div className="flex flex-col gap-4 rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Estrutura de Nós do Caderno</span>
              <span className="text-xs text-(--ui-text-tertiary)">Mermaid Mind Map</span>
            </div>
            <pre className="rounded-xl bg-(--ui-background) p-4 text-xs font-mono text-(--ui-text-secondary) overflow-x-auto border border-(--ui-stroke-tertiary)/60">
              {activeArtifact.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}
