/**
 * Multi-Format Studio Panel
 *
 * Interactive studio for synthesized artifacts:
 * - Dynamic Cast Audio Podcast with 100-point waveform player
 * - Marp Slide Deck presentation viewer
 * - Mermaid Mind Map tree
 * - Study Flashcards & Quizzes
 * - Executive Briefing Reports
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
              { id: 'spk-2', name: 'Lucas', role: 'Especialista' },
            ],
            waveform: Array.from({ length: 100 }, () => Math.round((Math.random() * 0.7 + 0.2) * 100) / 100),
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
    }, 700)
  }

  // Parse slides if active artifact is a slide deck
  const slides = activeArtifact?.artifactType === 'slide_deck'
    ? activeArtifact.content.split('---').map((s) => s.trim()).filter(Boolean)
    : []

  return (
    <div className="flex flex-1 min-h-0 flex-col overflow-hidden bg-(--ui-background)">
      {/* Top Studio Bar */}
      <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) px-6 py-3">
        <div className="flex items-center gap-2">
          <Codicon name="sparkle" className="size-4 text-purple-400" />
          <h3 className="text-sm font-semibold text-foreground">Estúdio de Síntese Multiformato</h3>
          <span className="text-xs text-(--ui-text-tertiary)">
            ({artifacts.length} {artifacts.length === 1 ? 'artefato gerado' : 'artefatos gerados'})
          </span>
        </div>

        {/* Quick Generation Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSynthesizeNew('audio_overview')}
            disabled={isGenerating}
            className="flex items-center gap-1.5 rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-(--ui-control-hover-background) disabled:opacity-50"
          >
            <Codicon name="mic" className="size-3.5 text-(--ui-text-secondary)" />
            <span>Gerar Podcast</span>
          </button>

          <button
            type="button"
            onClick={() => handleSynthesizeNew('slide_deck')}
            disabled={isGenerating}
            className="flex items-center gap-1.5 rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-(--ui-control-hover-background) disabled:opacity-50"
          >
            <Codicon name="presentation" className="size-3.5 text-(--ui-text-secondary)" />
            <span>Gerar Slides</span>
          </button>

          <button
            type="button"
            onClick={() => handleSynthesizeNew('mind_map')}
            disabled={isGenerating}
            className="flex items-center gap-1.5 rounded-md border border-(--ui-stroke-tertiary) bg-(--ui-control-background) px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-(--ui-control-hover-background) disabled:opacity-50"
          >
            <Codicon name="graph" className="size-3.5 text-(--ui-text-secondary)" />
            <span>Mapa Mental</span>
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Left: Artifact List */}
        <div className="w-64 shrink-0 border-r border-(--ui-stroke-tertiary) p-3 overflow-y-auto flex flex-col gap-1.5">
          <span className="px-2 text-[11px] font-semibold tracking-wider uppercase text-(--ui-text-tertiary)">
            Artefatos no Caderno
          </span>
          {artifacts.map((artifact) => {
            const isSelected = artifact.id === (activeArtifact?.id ?? selectedArtifactId)
            let icon = 'file'
            if (artifact.artifactType === 'audio_overview') icon = 'mic'
            if (artifact.artifactType === 'slide_deck') icon = 'presentation'
            if (artifact.artifactType === 'mind_map') icon = 'graph'

            return (
              <button
                key={artifact.id}
                type="button"
                onClick={() => setSelectedArtifactId(artifact.id)}
                className={cn(
                  'flex w-full items-start gap-2.5 rounded-lg p-2.5 text-left text-xs transition-colors',
                  isSelected
                    ? 'border border-(--ui-stroke-secondary) bg-(--ui-control-active-background) text-foreground'
                    : 'text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) hover:text-foreground'
                )}
              >
                <Codicon name={icon} className="mt-0.5 size-4 shrink-0 text-foreground" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-medium">{artifact.title}</span>
                  <span className="text-[10px] text-(--ui-text-tertiary)">
                    {artifact.artifactType.replace('_', ' ').toUpperCase()} •{' '}
                    {new Date(artifact.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </button>
            )
          })}
        </div>

        {/* Right: Selected Artifact Interactive Viewer */}
        <div className="flex flex-1 flex-col overflow-y-auto p-6">
          {!activeArtifact ? (
            <div className="flex flex-1 items-center justify-center text-xs text-(--ui-text-tertiary)">
              Selecione ou gere um artefato para visualização.
            </div>
          ) : activeArtifact.artifactType === 'audio_overview' ? (
            /* Podcast Audio Player with 100-Point Waveform */
            <div className="flex flex-col gap-6 max-w-2xl mx-auto w-full pt-4">
              <div className="flex items-center gap-4 rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-6">
                <button
                  type="button"
                  onClick={() => setIsPlaying(!isPlaying)}
                  className="flex size-14 shrink-0 items-center justify-center rounded-full bg-foreground text-background shadow-md transition-transform hover:scale-105"
                >
                  <Codicon name={isPlaying ? 'debug-pause' : 'play'} className="size-6 ml-0.5" />
                </button>

                <div className="flex flex-1 flex-col gap-1 min-w-0">
                  <span className="text-sm font-semibold text-foreground truncate">{activeArtifact.title}</span>
                  <div className="flex items-center gap-2 text-xs text-(--ui-text-secondary)">
                    <span className="font-medium text-foreground">
                      Elena (Moderadora) & Lucas (Especialista)
                    </span>
                    <span>•</span>
                    <span>
                      {Math.floor((activeArtifact.metadata?.durationSeconds || 180) / 60)}:
                      {String((activeArtifact.metadata?.durationSeconds || 180) % 60).padStart(2, '0')}
                    </span>
                  </div>

                  {/* 100-Point Normalized Audio Waveform Visualizer */}
                  <div className="mt-3 flex h-10 items-center gap-0.5 rounded-lg bg-(--ui-background) border border-(--ui-stroke-tertiary) px-3 py-1">
                    {(activeArtifact.metadata?.waveform || Array.from({ length: 100 }, () => 0.5)).map(
                      (point, idx) => (
                        <div
                          key={idx}
                          style={{ height: `${Math.max(15, point * 100)}%` }}
                          className={cn(
                            'w-1 rounded-full transition-all',
                            isPlaying
                              ? 'bg-foreground animate-pulse'
                              : idx < 30
                              ? 'bg-foreground'
                              : 'bg-(--ui-stroke-tertiary)'
                          )}
                        />
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Cast & Transcript Segment Preview */}
              <div className="flex flex-col gap-3 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-5">
                <span className="text-xs font-semibold text-(--ui-text-secondary) uppercase tracking-wider">
                  Roteiro de Turnos & Apresentadores
                </span>

                <div className="flex flex-col gap-3">
                  <div className="flex items-start gap-3 rounded-lg border border-(--ui-stroke-tertiary) p-3">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-(--ui-control-active-background) border border-(--ui-stroke-tertiary) text-foreground text-xs font-bold">
                      E
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">Elena</span>
                        <span className="text-[10px] text-(--ui-text-tertiary) font-medium">Moderadora</span>
                        <span className="text-[10px] text-(--ui-text-tertiary)">[00:00 - 00:32]</span>
                      </div>
                      <p className="text-xs text-(--ui-text-secondary) leading-relaxed">
                        "Olá a todos! Hoje vamos explorar o MNEMOS Codex e entender por que o aterramento factual
                        com citações precisas muda completamente a confiança nos modelos de IA."
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-lg border border-(--ui-stroke-tertiary) p-3">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-(--ui-control-active-background) border border-(--ui-stroke-tertiary) text-foreground text-xs font-bold">
                      L
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">Lucas</span>
                        <span className="text-[10px] text-(--ui-text-tertiary) font-medium">Especialista Técnico</span>
                        <span className="text-[10px] text-(--ui-text-tertiary)">[00:32 - 01:15]</span>
                      </div>
                      <p className="text-xs text-(--ui-text-secondary) leading-relaxed">
                        "Exatamente, Elena. O ponto alto aqui é a camada NLI e o chunking AST: em vez de quebrar tabelas
                        e códigos arbitrariamente, cada pedaço preserva o contexto exato e a linha original."
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : activeArtifact.artifactType === 'slide_deck' ? (
            /* Slide Deck Viewer */
            <div className="flex flex-col items-center justify-center gap-4 max-w-2xl mx-auto w-full pt-4">
              <div className="flex aspect-16/9 w-full flex-col justify-between rounded-2xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-8 shadow-md">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold tracking-wider uppercase text-(--ui-text-secondary)">
                    Slide {currentSlideIndex + 1} de {Math.max(1, slides.length)}
                  </span>
                  <span className="text-[10px] text-(--ui-text-tertiary)">Formato Marp</span>
                </div>

                <div className="prose prose-invert my-auto text-sm text-foreground">
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed bg-transparent p-0 border-0">
                    {slides[currentSlideIndex] || activeArtifact.content}
                  </pre>
                </div>

                <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary) pt-3">
                  <button
                    type="button"
                    disabled={currentSlideIndex <= 0}
                    onClick={() => setCurrentSlideIndex(currentSlideIndex - 1)}
                    className="flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) disabled:opacity-40"
                  >
                    <Codicon name="chevron-left" className="size-3.5" />
                    <span>Anterior</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {slides.map((_, i) => (
                      <div
                        key={i}
                        className={cn(
                          'size-2 rounded-full transition-colors',
                          i === currentSlideIndex ? 'bg-blue-500' : 'bg-(--ui-stroke-tertiary)'
                        )}
                      />
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={currentSlideIndex >= slides.length - 1}
                    onClick={() => setCurrentSlideIndex(currentSlideIndex + 1)}
                    className="flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium text-(--ui-text-secondary) hover:bg-(--ui-control-hover-background) disabled:opacity-40"
                  >
                    <span>Próximo</span>
                    <Codicon name="chevron-right" className="size-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Raw Markdown / Mermaid View */
            <div className="flex flex-col gap-3 rounded-xl border border-(--ui-stroke-tertiary) bg-(--ui-control-background) p-5">
              <span className="text-xs font-semibold text-(--ui-text-secondary)">{activeArtifact.title}</span>
              <pre className="rounded-lg bg-(--ui-background) p-4 text-xs font-mono text-(--ui-text-secondary) whitespace-pre-wrap overflow-x-auto">
                {activeArtifact.content}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
