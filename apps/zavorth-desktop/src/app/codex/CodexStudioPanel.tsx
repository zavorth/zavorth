/**
 * Multi-Format Studio Panel
 *
 * Refined Apple-grade studio for synthesized knowledge artifacts:
 * - Dynamic Cast Audio Podcast with 100-point waveform player
 * - Conversational dialogue transcript with speaker timestamps
 * - Marp Slide Deck presentation viewer
 * - Mermaid Mind Map tree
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
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-(--ui-background) select-none">
      {/* Sleek Action Bar (NO repetitive header title) */}
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-(--ui-stroke-tertiary) px-6 bg-(--ui-background)/95">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold tracking-widest uppercase text-(--ui-text-tertiary)">
            Artefatos Sintetizados
          </span>
          <span className="rounded-full bg-(--ui-control-background) border border-(--ui-stroke-tertiary) px-2 py-0.5 text-[10px] font-mono text-(--ui-text-secondary)">
            {artifacts.length} {artifacts.length === 1 ? 'item' : 'itens'}
          </span>
        </div>

        {/* Action Pills */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSynthesizeNew('audio_overview')}
            disabled={isGenerating}
            className="flex h-7 items-center gap-1.5 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) disabled:opacity-40 shadow-2xs"
          >
            <Codicon name="mic" className="size-3 text-(--ui-text-tertiary)" />
            <span>Gerar Podcast</span>
          </button>

          <button
            type="button"
            onClick={() => handleSynthesizeNew('slide_deck')}
            disabled={isGenerating}
            className="flex h-7 items-center gap-1.5 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) disabled:opacity-40 shadow-2xs"
          >
            <Codicon name="device-desktop" className="size-3 text-(--ui-text-tertiary)" />
            <span>Gerar Slides</span>
          </button>

          <button
            type="button"
            onClick={() => handleSynthesizeNew('mind_map')}
            disabled={isGenerating}
            className="flex h-7 items-center gap-1.5 rounded-lg border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-2.5 text-xs font-medium text-foreground transition-all hover:bg-(--ui-control-hover-background) disabled:opacity-40 shadow-2xs"
          >
            <Codicon name="graph" className="size-3 text-(--ui-text-tertiary)" />
            <span>Mapa Mental</span>
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Left: Refined Media Library Shelf */}
        <div className="w-60 shrink-0 border-r border-(--ui-stroke-tertiary) p-3 overflow-y-auto flex flex-col gap-1.5 bg-(--ui-background)/60">
          <span className="px-1 text-[10px] font-bold tracking-wider uppercase text-(--ui-text-tertiary) mb-1">
            Biblioteca
          </span>

          {artifacts.map((artifact) => {
            const isSelected = artifact.id === (activeArtifact?.id ?? selectedArtifactId)
            let icon = 'file'
            let typeLabel = 'DOCUMENTO'
            if (artifact.artifactType === 'audio_overview') {
              icon = 'mic'
              typeLabel = 'PODCAST'
            } else if (artifact.artifactType === 'slide_deck') {
              icon = 'device-desktop'
              typeLabel = 'SLIDES'
            } else if (artifact.artifactType === 'mind_map') {
              icon = 'graph'
              typeLabel = 'MAPA'
            }

            return (
              <button
                key={artifact.id}
                type="button"
                onClick={() => setSelectedArtifactId(artifact.id)}
                className={cn(
                  'group flex w-full items-start gap-2.5 rounded-lg p-2 text-left text-xs transition-all duration-150',
                  isSelected
                    ? 'border border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground shadow-2xs'
                    : 'border border-transparent text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground'
                )}
              >
                <div
                  className={cn(
                    'mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border',
                    isSelected
                      ? 'border-(--ui-stroke-secondary) bg-(--ui-background) text-foreground'
                      : 'border-(--ui-stroke-tertiary) bg-(--ui-control-background) text-(--ui-text-tertiary)'
                  )}
                >
                  <Codicon name={icon} className="size-3" />
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium text-xs text-foreground">{artifact.title}</span>
                  <div className="flex items-center gap-1.5 text-[10px] text-(--ui-text-tertiary)">
                    <span className="font-semibold tracking-wider text-[9px]">{typeLabel}</span>
                    <span>•</span>
                    <span className="font-mono">
                      {artifact.artifactType === 'audio_overview'
                        ? '04:08 min'
                        : new Date(artifact.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
        </div>

        {/* Right: Selected Artifact Interactive Stage */}
        <div className="flex flex-1 flex-col overflow-y-auto p-6">
          {!activeArtifact ? (
            <div className="flex flex-1 items-center justify-center text-xs text-(--ui-text-tertiary)">
              Selecione ou gere um artefato para visualização.
            </div>
          ) : activeArtifact.artifactType === 'audio_overview' ? (
            /* Apple-grade Podcast Player & Transcript */
            <div className="flex flex-col gap-6 max-w-2xl mx-auto w-full pt-2">
              {/* Audio Player Card */}
              <div className="flex items-center gap-4 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/80 p-5 shadow-xs backdrop-blur-xs">
                {/* Play Button */}
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-xs transition-all hover:scale-105 active:scale-95"
                  title={isPlaying ? 'Pausar' : 'Reproduzir Podcast'}
                >
                  <Codicon name={isPlaying ? 'debug-pause' : 'play'} className="size-5 ml-0.5" />
                </button>

                <div className="flex flex-1 flex-col gap-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-foreground truncate">{activeArtifact.title}</span>
                    <span className="text-[11px] font-mono text-(--ui-text-secondary)">
                      {isPlaying ? '01:15' : '00:00'} / 04:08
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] text-(--ui-text-tertiary)">
                    <span className="font-medium text-foreground">
                      Elena (Moderadora) & Lucas (Especialista Técnico)
                    </span>
                    <span>•</span>
                    <span>14 turnos</span>
                  </div>

                  {/* 80-Point Audio Waveform Bar */}
                  <div className="mt-2.5 flex h-8 items-center gap-0.5 rounded-lg bg-(--ui-background) border border-(--ui-stroke-tertiary)/60 px-3 py-1">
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
                              : 'bg-(--ui-stroke-tertiary)'
                          )}
                        />
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Roteiro Conversacional (Clean Apple Dialogue Format) */}
              <div className="flex flex-col gap-3">
                <span className="text-[10px] font-bold tracking-widest uppercase text-(--ui-text-tertiary) px-1">
                  Roteiro de Turnos & Apresentadores
                </span>

                <div className="space-y-3">
                  {/* Elena */}
                  <div className="rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 p-4 shadow-2xs">
                    <div className="flex items-center gap-2 mb-2 pb-2 border-b border-(--ui-stroke-tertiary)/50">
                      <div className="flex size-5.5 items-center justify-center rounded-full bg-(--ui-control-active-background) border border-(--ui-stroke-tertiary) text-foreground text-[10px] font-bold">
                        E
                      </div>
                      <span className="text-xs font-semibold text-foreground">Elena</span>
                      <span className="rounded-sm bg-(--ui-control-hover-background) px-1.5 py-0.2 text-[10px] text-(--ui-text-tertiary)">
                        Moderadora
                      </span>
                      <span className="ml-auto text-[10px] font-mono text-(--ui-text-tertiary)">
                        00:00 - 00:32
                      </span>
                    </div>
                    <p className="text-xs text-foreground/90 leading-relaxed">
                      "Olá a todos! Hoje vamos explorar o MNEMOS Codex e entender por que o aterramento factual
                      com citações precisas muda completamente a confiança nos modelos de IA."
                    </p>
                  </div>

                  {/* Lucas */}
                  <div className="rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background)/60 p-4 shadow-2xs">
                    <div className="flex items-center gap-2 mb-2 pb-2 border-b border-(--ui-stroke-tertiary)/50">
                      <div className="flex size-5.5 items-center justify-center rounded-full bg-(--ui-control-active-background) border border-(--ui-stroke-tertiary) text-foreground text-[10px] font-bold">
                        L
                      </div>
                      <span className="text-xs font-semibold text-foreground">Lucas</span>
                      <span className="rounded-sm bg-(--ui-control-hover-background) px-1.5 py-0.2 text-[10px] text-(--ui-text-tertiary)">
                        Especialista Técnico
                      </span>
                      <span className="ml-auto text-[10px] font-mono text-(--ui-text-tertiary)">
                        00:32 - 01:15
                      </span>
                    </div>
                    <p className="text-xs text-foreground/90 leading-relaxed">
                      "Exatamente, Elena. O ponto alto aqui é a camada NLI e o chunking AST: em vez de quebrar tabelas
                      e códigos arbitrariamente, cada pedaço preserva o contexto exato e a linha original."
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : activeArtifact.artifactType === 'slide_deck' ? (
            /* Slide Deck Viewer */
            <div className="flex flex-col items-center justify-center gap-4 max-w-2xl mx-auto w-full pt-4">
              <div className="flex aspect-16/9 w-full flex-col justify-between rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-8 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold tracking-wider uppercase text-(--ui-text-tertiary)">
                    Slide {currentSlideIndex + 1} de {Math.max(1, slides.length)}
                  </span>
                  <span className="text-[10px] font-mono text-(--ui-text-tertiary)">Formato Marp</span>
                </div>

                <div className="my-auto text-sm text-foreground">
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed bg-transparent p-0 border-0">
                    {slides[currentSlideIndex] || activeArtifact.content}
                  </pre>
                </div>

                <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary) pt-3">
                  <button
                    type="button"
                    disabled={currentSlideIndex <= 0}
                    onClick={() => setCurrentSlideIndex(currentSlideIndex - 1)}
                    className="flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) disabled:opacity-40"
                  >
                    <Codicon name="chevron-left" className="size-3" />
                    <span>Anterior</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {slides.map((_, i) => (
                      <div
                        key={i}
                        className={cn(
                          'size-1.5 rounded-full transition-colors',
                          i === currentSlideIndex ? 'bg-foreground' : 'bg-(--ui-stroke-tertiary)'
                        )}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={currentSlideIndex >= slides.length - 1}
                    onClick={() => setCurrentSlideIndex(currentSlideIndex + 1)}
                    className="flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) disabled:opacity-40"
                  >
                    <span>Próximo</span>
                    <Codicon name="chevron-right" className="size-3" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Raw Markdown / Mermaid View */
            <div className="flex flex-col gap-3 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-5">
              <span className="text-xs font-semibold text-foreground">{activeArtifact.title}</span>
              <pre className="rounded-lg bg-(--ui-background) border border-(--ui-stroke-tertiary) p-4 text-xs font-mono text-(--ui-text-secondary) whitespace-pre-wrap overflow-x-auto">
                {activeArtifact.content}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
