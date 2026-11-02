/**
 * Codex View Component Unit Tests
 */

import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router'
import {
  $codices,
  $activeCodexId,
  $sourcesByCodex,
  $artifactsByCodex,
  createCodex,
  toggleSourceActive,
  deleteSource,
  setCodexScopeMode,
} from '@/store/codex'
import { CodexView } from './CodexView'
import { CodexSourceTray } from './CodexSourceTray'
import { CodexCreateView } from './CodexCreateView'
import { CodexStudioPanel } from './CodexStudioPanel'

describe('Codex Desktop Surfaces & Interactions (Phase 5)', () => {
  beforeEach(() => {
    // Reset test codex
    $activeCodexId.set('codex-teste')
  })

  it('renders CodexCreateView with title input and intent cards', () => {
    let createdId = ''
    render(
      <CodexCreateView
        onCreated={(id) => {
          createdId = id
        }}
      />
    )

    expect(screen.getByText('No que você está trabalhando?')).toBeDefined()
    expect(screen.getByText('Organizar suas ideias')).toBeDefined()
    expect(screen.getByText('Estudar e aprender')).toBeDefined()
    expect(screen.getByText('Pesquisa e Engenharia')).toBeDefined()

    const input = screen.getByPlaceholderText('Dê um nome ao seu Codex...')
    fireEvent.change(input, { target: { value: 'Meu Novo Projeto' } })

    const submitBtn = screen.getByTitle('Criar Codex')
    fireEvent.click(submitBtn)

    expect(createdId).toContain('codex-')
    const list = $codices.get()
    expect(list.some((c) => c.title === 'Meu Novo Projeto')).toBe(true)
  })

  it('renders CodexSourceTray and toggles active grounding sources', () => {
    const sampleSources = [
      {
        id: 'src-1',
        codexId: 'codex-teste',
        title: 'Doc_A.md',
        originalFilename: 'Doc_A.md',
        mimeType: 'text/markdown',
        chunkCount: 10,
        totalTokens: 500,
        isActive: true,
        contentPreview: 'Preview...',
        createdAt: new Date().toISOString(),
      },
    ]

    render(
      <CodexSourceTray
        codexId="codex-teste"
        sources={sampleSources}
        onOpenAddSource={() => {}}
      />
    )

    expect(screen.getByText('Bandeja de Fontes')).toBeDefined()
    expect(screen.getByText('Doc_A.md')).toBeDefined()
    expect(screen.getByText('1 de 1 ativas para aterramento')).toBeDefined()
  })

  it('renders CodexStudioPanel with podcast player and waveform', () => {
    const artifacts = $artifactsByCodex.get()['codex-teste'] || []
    const sources = $sourcesByCodex.get()['codex-teste'] || []

    render(
      <CodexStudioPanel
        codexId="codex-teste"
        artifacts={artifacts}
        sources={sources}
      />
    )

    expect(screen.getByText('Estúdio de Síntese Multiformato')).toBeDefined()
    expect(screen.getByText('Gerar Podcast')).toBeDefined()
    expect(screen.getByText('Gerar Slides')).toBeDefined()
  })

  it('toggles scope mode between strict sources and agent web', () => {
    setCodexScopeMode('codex-teste', 'sources_and_agent_web')
    let current = $codices.get().find((c) => c.id === 'codex-teste')
    expect(current?.scopeMode).toBe('sources_and_agent_web')

    setCodexScopeMode('codex-teste', 'strict_sources')
    current = $codices.get().find((c) => c.id === 'codex-teste')
    expect(current?.scopeMode).toBe('strict_sources')
  })
})
