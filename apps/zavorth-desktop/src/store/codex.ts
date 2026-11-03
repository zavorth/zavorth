/**
 * MNEMOS Codex Desktop Store
 *
 * Reactive state management for Codex workspaces, active sources dynamic tray,
 * grounding scope modes, and multi-format studio synthesis artifacts.
 */

import { atom } from 'nanostores'
import { persistentAtom, Codecs } from '@/lib/persisted'

export type CodexScopeMode = 'strict_sources' | 'sources_and_agent_web'

export type StudioArtifactType =
  | 'audio_overview'
  | 'slide_deck'
  | 'mind_map'
  | 'report'
  | 'flashcards'
  | 'quiz'
  | 'data_table'

export interface CodexWorkspaceItem {
  readonly id: string
  readonly title: string
  readonly description: string
  readonly scopeMode: CodexScopeMode
  readonly tags: readonly string[]
  readonly sourceCount: number
  readonly artifactCount: number
  readonly createdAt: string
  readonly updatedAt: string
}

export interface CodexSourceItem {
  readonly id: string
  readonly codexId: string
  readonly title: string
  readonly originalFilename: string
  readonly mimeType: string
  readonly chunkCount: number
  readonly totalTokens: number
  readonly isActive: boolean
  readonly contentPreview: string
  readonly aiSummary?: string
  readonly fullContent?: string
  readonly createdAt: string
}

export interface CodexPodcastSpeaker {
  readonly id: string
  readonly name: string
  readonly role: string
  readonly personality?: string
  readonly style?: string
}

export interface CodexStudioArtifactItem {
  readonly id: string
  readonly codexId: string
  readonly artifactType: StudioArtifactType
  readonly title: string
  readonly format: 'markdown' | 'mermaid' | 'json' | 'audio/mp3' | 'audio/wav'
  readonly content: string
  readonly metadata?: {
    readonly durationSeconds?: number
    readonly waveform?: readonly number[]
    readonly speakers?: readonly CodexPodcastSpeaker[]
    readonly turnCount?: number
    readonly slideCount?: number
    readonly cardCount?: number
  }
  readonly createdAt: string
}

export interface AudioPlaybackState {
  readonly isPlaying: boolean
  readonly artifactId: string | null
  readonly currentTime: number
  readonly duration: number
}

// ── Default Seed Data (Mirrors User Gemini Screenshots) ─────────────────────

const SEED_CODICES: CodexWorkspaceItem[] = [
  {
    id: 'codex-teste',
    title: 'TESTE',
    description: 'Ambiente de testes para aterramento e síntese de fontes.',
    scopeMode: 'strict_sources',
    tags: ['teste', 'grounding'],
    sourceCount: 3,
    artifactCount: 3,
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'codex-hyperos',
    title: 'Guia de Downgrade do HyperOS',
    description: 'Documentação e procedimentos passo-a-passo para downgrade seguro de ROMs.',
    scopeMode: 'strict_sources',
    tags: ['android', 'xiaomi', 'rom'],
    sourceCount: 4,
    artifactCount: 2,
    createdAt: new Date(Date.now() - 3600000 * 48).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 5).toISOString(),
  },
  {
    id: 'codex-programacao',
    title: 'Explicação de Apostila de Programação',
    description: 'Fundamentos de Algoritmos, Tipagem Estrita e Arquitetura Limpa.',
    scopeMode: 'strict_sources',
    tags: ['estudos', 'clean-code'],
    sourceCount: 6,
    artifactCount: 4,
    createdAt: new Date(Date.now() - 3600000 * 72).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
  },
  {
    id: 'codex-videos-ia',
    title: 'Resumos de Vídeos sobre IA',
    description: 'Transcrições de palestras, novos modelos fundacionais e benchmarks.',
    scopeMode: 'sources_and_agent_web',
    tags: ['ia', 'youtube', 'transcrições'],
    sourceCount: 5,
    artifactCount: 3,
    createdAt: new Date(Date.now() - 3600000 * 96).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 20).toISOString(),
  },
  {
    id: 'codex-claude',
    title: 'Análise das Atualizações do Claude',
    description: 'Novidades de engenharia de prompt, Computer Use e Artifacts 2.0.',
    scopeMode: 'sources_and_agent_web',
    tags: ['anthropic', 'claude', 'pesquisa'],
    sourceCount: 2,
    artifactCount: 1,
    createdAt: new Date(Date.now() - 3600000 * 120).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 30).toISOString(),
  },
]

const SEED_SOURCES: Record<string, CodexSourceItem[]> = {
  'codex-teste': [
    {
      id: 'src-manual-arq',
      codexId: 'codex-teste',
      title: 'Manual_Arquitetura_Zavorth.md',
      originalFilename: 'Manual_Arquitetura_Zavorth.md',
      mimeType: 'text/markdown',
      chunkCount: 18,
      totalTokens: 1420,
      isActive: true,
      contentPreview: 'Zavorth é um harness de agente autônomo com isolamento total em sandbox...',
      aiSummary: 'Este documento detalha os pilares centrais do Zavorth: isolamento atômico em sandbox, armazenamento imutável CAS indexado por SHA-256, e o barramento desacoplado com arquitetura limpa sem vendor lock-in.',
      fullContent: `# Manual de Arquitetura Zavorth v2.4

## 1. Princípios de Isolamento
O Zavorth foi concebido desde o primeiro commit sob o princípio de Inversão de Controle e Aterramento Estrito. Nenhum subsistema acessa credenciais ou recursos de SO diretamente sem atravessar o barramento de segurança.

## 2. Armazenamento CAS SHA-256
Todo arquivo, snippet e artefato sintetizado possui seu hash criptográfico calculado e deduplicado em storage local:
- Prevenção de corrupção e integridade garantida.
- Pointers imutáveis de linha para citações precisas [1#L10-L15].
- Zero redundância física em disco.

## 3. Barramento Cognitivo e Porteiros
As inferências passam obrigatoriamente pelo porteiro NLI (Natural Language Inference), que extrai afirmações atômicas e valida premissas lógicas contra as fontes carregadas antes de autorizar a entrega ao usuário.`,
      createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    },
    {
      id: 'src-diretrizes-qualidade',
      codexId: 'codex-teste',
      title: 'Diretrizes_Engenharia_CleanCode.txt',
      originalFilename: 'Diretrizes_Engenharia_CleanCode.txt',
      mimeType: 'text/plain',
      chunkCount: 12,
      totalTokens: 980,
      isActive: true,
      contentPreview: 'Proibição de qualquer tipo any. Cobertura estrita e invariantes arquiteturais...',
      aiSummary: 'Regras inegociáveis de engenharia de software para o repositório: proibição rigorosa do tipo any, testes unitários sem mocks frágeis, internacionalização (i18n) desacoplada e código 100% autodocumentado.',
      fullContent: `DIRETRIZES DE ENGENHARIA DE SOFTWARE - ZAVORTH

1. TIPAGEM ESTRITA INEGOCIÁVEL:
   - Proibição absoluta do tipo 'any' ou coerções dinâmicas não seguras.
   - Todo contrato público de API deve possuir schema validado e tipagem estrita de borda.

2. CÓDIGO LIMPO E HIGIENE DO REPOSITÓRIO:
   - Zero código morto, blocos comentados ou variáveis órfãs.
   - Comentários apenas para invariantes críticas de segurança ou complexidade algorítmica não trivial.

3. INTERNACIONALIZAÇÃO (i18n):
   - 100% do código-fonte (nomes de funções, variáveis e commits) em inglês técnico.
   - Toda interface de usuário suporta catálogo dinâmico de localização.`,
      createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
    },
    {
      id: 'src-transcricao-reuniao',
      codexId: 'codex-teste',
      title: 'Podcast_Briefing_Alinhamento.mp3',
      originalFilename: 'Podcast_Briefing_Alinhamento.mp3',
      mimeType: 'audio/mp3',
      chunkCount: 8,
      totalTokens: 640,
      isActive: false,
      contentPreview: '[00:15] Elena: Vamos iniciar a checagem da esteira de automação do Codex...',
      aiSummary: 'Transcrição do alinhamento executivo entre Elena e Lucas: discussão dos requisitos de UX do estúdio, integração de reprodutor de áudio nativo e divisão modular do painel de fontes.',
      fullContent: `[00:00] Elena: Olá a todos! Bem-vindos ao briefing de alinhamento da esteira MNEMOS Codex.
[00:15] Lucas: Bom dia Elena. Nosso foco hoje é garantir que a experiência do usuário seja fluida: fontes selecionáveis, síntese multiformato e visualização de documentos sem sair do app.
[00:45] Elena: Exato! No NotebookLM, o usuário clica numa fonte e lê a transcrição na hora com o resumo de IA no topo. Precisamos exatamente dessa paridade no Zavorth Desktop.
[01:20] Lucas: Já estruturamos os endpoints de fatiamento AST e os validadores de citação. As fontes selecionadas no checklist também definem rigorosamente o que entra no podcast e nos slides.
[02:10] Elena: Perfeito, isso garante aterramento factual sem alucinações.`,
      createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
    },
    {
      id: 'src-especificacao-marp',
      codexId: 'codex-teste',
      title: 'Especificacao_Marp_Decks.md',
      originalFilename: 'Especificacao_Marp_Decks.md',
      mimeType: 'text/markdown',
      chunkCount: 14,
      totalTokens: 1120,
      isActive: false,
      contentPreview: 'Padrão executivo para geração de slides corporativos em Marp 16:9...',
      aiSummary: 'Especificação técnica para o gerador de slides do Estúdio: estrutura de temas CSS escuros, cabeçalhos pontuais e diagramas compactos.',
      fullContent: `# Especificação de Slides Marp Executivos

- Proporção: 16:9 widescreen
- Tema: Uncover Invert (Dark Mode corporativo)
- Formato: Markdown delimitado por '---'
- Regra: Máximo de 4 tópicos por slide para garantir legibilidade instantânea`,
      createdAt: new Date(Date.now() - 3600000 * 1.5).toISOString(),
    },
    {
      id: 'src-web-grounding-spec',
      codexId: 'codex-teste',
      title: 'https://docs.zavorth.internal/grounding',
      originalFilename: 'grounding.html',
      mimeType: 'text/html',
      chunkCount: 22,
      totalTokens: 1850,
      isActive: false,
      contentPreview: 'Especificação do protocolo de aterramento com verificação criptográfica...',
      aiSummary: 'Documentação web oficial sobre os modos de busca: Apenas Fontes (Strict Grounding) versus Fontes + Web com agentes autônomos.',
      fullContent: `URL: https://docs.zavorth.internal/grounding
Título: Protocolo de Aterramento e Citações Fatuais

O Codex implementa dois modos de operação fundamentais:
1. Strict Grounding (Apenas Fontes): Apenas os arquivos com checklist ativo são injetados no contexto. Qualquer afirmação externa é rejeitada pelo validador NLI.
2. Grounding + Agent Web: Permite consultas ao DuckDuckGo e documentações oficiais para complementar lacunas técnicas.`,
      createdAt: new Date(Date.now() - 3600000 * 1).toISOString(),
    },
  ],
}

// Generate realistic 100-point normalized waveform data
function generateWaveformData(points = 100): number[] {
  const data: number[] = []
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 4
    const base = Math.sin(angle) * 0.4 + 0.5
    const jitter = Math.sin(i * 1.5) * 0.1
    data.push(Math.max(0.08, Math.min(0.98, Math.round((base + jitter) * 100) / 100)))
  }
  return data
}

const SEED_ARTIFACTS: Record<string, CodexStudioArtifactItem[]> = {
  'codex-teste': [
    {
      id: 'art-podcast-1',
      codexId: 'codex-teste',
      artifactType: 'audio_overview',
      title: 'Deep Dive: Visão Geral e Arquitetura',
      format: 'json',
      content: JSON.stringify({
        summary: 'Discussão detalhada entre Elena (Moderadora) e Lucas (Especialista Técnico) sobre o MNEMOS Codex.',
      }),
      metadata: {
        durationSeconds: 248,
        turnCount: 14,
        speakers: [
          { id: 'spk-1', name: 'Elena', role: 'Moderadora', personality: 'Clara, investigativa e pontual' },
          { id: 'spk-2', name: 'Lucas', role: 'Especialista Técnico', personality: 'Analítico, focado em código e precisão' },
        ],
        waveform: generateWaveformData(100),
      },
      createdAt: new Date(Date.now() - 3600000).toISOString(),
    },
    {
      id: 'art-slides-1',
      codexId: 'codex-teste',
      artifactType: 'slide_deck',
      title: 'Apresentação: Princípios Fundamentais do Codex',
      format: 'markdown',
      content: `---
marp: true
theme: uncover
class: invert
---

# MNEMOS Codex
### Aterramento Factual e Inteligência Documental

---

## 1. Armazenamento CAS Imutável
- Deduplicação por hash SHA-256
- Zero redundância de arquivos
- Escrita atômica garantida

---

## 2. Fatiador AST Sem Cortes Cegos
- Tabelas Markdown preservadas
- Fórmulas matemáticas KaTeX intactas
- Pointers com numeração exata de linhas

---

## 3. Porteiro NLI Anti-Alucinação
- Extração de asserções atômicas
- Validação lógica de premissas
- Selo de verificação [1#L10-L15]`,
      metadata: { slideCount: 4 },
      createdAt: new Date(Date.now() - 1800000).toISOString(),
    },
    {
      id: 'art-mindmap-1',
      codexId: 'codex-teste',
      artifactType: 'mind_map',
      title: 'Mapa Mental: Arquitetura em Camadas',
      format: 'mermaid',
      content: `mindmap
  root((MNEMOS Codex))
    Storage
      CAS Store SHA-256
      SQLite WAL
      BM25 FTS5
    Ingestion
      AST Markdown Parser
      Multimodal Audio
      Anti-SSRF Web Fetch
    Truth Gate
      Atomic Claims
      NLI Entailment
      Line Pointers
    Studio
      Multi-Speaker Podcast
      Marp Slide Decks
      Mermaid Maps`,
      createdAt: new Date(Date.now() - 900000).toISOString(),
    },
  ],
}

// ── Persistent & Reactive Atoms ─────────────────────────────────────────────

export const $codices = persistentAtom<CodexWorkspaceItem[]>('zavorth.codex.workspaces', SEED_CODICES)

export const $activeCodexId = persistentAtom<string | null>('zavorth.codex.active_id', 'codex-teste')

export const $sourcesByCodex = persistentAtom<Record<string, CodexSourceItem[]>>(
  'zavorth.codex.sources_map',
  SEED_SOURCES,
  Codecs.json
)

export const $artifactsByCodex = persistentAtom<Record<string, CodexStudioArtifactItem[]>>(
  'zavorth.codex.artifacts_map',
  SEED_ARTIFACTS,
  Codecs.json
)

export const $codexActiveTab = atom<'chat' | 'studio'>('chat')

export const $codexAudioPlayer = atom<AudioPlaybackState>({
  isPlaying: false,
  artifactId: null,
  currentTime: 0,
  duration: 0,
})

export const $isCodexBusy = atom<boolean>(false)

// ── Public Store Actions ────────────────────────────────────────────────────

export function selectCodex(id: string | null): void {
  $activeCodexId.set(id)
}

export function createCodex(params: {
  title: string
  description?: string
  scopeMode?: CodexScopeMode
  tags?: readonly string[]
}): CodexWorkspaceItem {
  const id = `codex-${Date.now()}`
  const newCodex: CodexWorkspaceItem = {
    id,
    title: params.title.trim() || 'Sem título',
    description: params.description ?? 'Caderno criado no MNEMOS Codex.',
    scopeMode: params.scopeMode ?? 'strict_sources',
    tags: params.tags ?? [],
    sourceCount: 0,
    artifactCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }

  $codices.set([newCodex, ...$codices.get()])
  $activeCodexId.set(id)
  return newCodex
}

export function updateCodex(
  id: string,
  updates: Partial<Pick<CodexWorkspaceItem, 'title' | 'description' | 'scopeMode' | 'tags'>>
): void {
  const current = $codices.get()
  $codices.set(
    current.map((c) => (c.id === id ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c))
  )
}

export function deleteCodex(id: string): void {
  const current = $codices.get()
  $codices.set(current.filter((c) => c.id !== id))
  if ($activeCodexId.get() === id) {
    const remaining = $codices.get()
    $activeCodexId.set(remaining[0]?.id ?? null)
  }
}

export function setCodexScopeMode(id: string, scopeMode: CodexScopeMode): void {
  const current = $codices.get()
  $codices.set(
    current.map((c) => (c.id === id ? { ...c, scopeMode, updatedAt: new Date().toISOString() } : c))
  )
}

export function addSourceToCodex(
  codexId: string,
  params: {
    title: string
    content: string
    mimeType?: string
  }
): CodexSourceItem {
  const sourceId = `src-${Date.now()}`
  const chunkCount = Math.max(1, Math.ceil(params.content.length / 250))
  const totalTokens = Math.round(params.content.length / 4)

  const newSource: CodexSourceItem = {
    id: sourceId,
    codexId,
    title: params.title,
    originalFilename: params.title,
    mimeType: params.mimeType ?? 'text/plain',
    chunkCount,
    totalTokens,
    isActive: true,
    contentPreview: params.content.slice(0, 160) + (params.content.length > 160 ? '...' : ''),
    createdAt: new Date().toISOString(),
  }

  const map = { ...$sourcesByCodex.get() }
  const existing = map[codexId] ?? []
  map[codexId] = [newSource, ...existing]
  $sourcesByCodex.set(map)

  // Update codex counts
  const codices = $codices.get()
  $codices.set(
    codices.map((c) => (c.id === codexId ? { ...c, sourceCount: (c.sourceCount || 0) + 1 } : c))
  )

  return newSource
}

export function toggleSourceActive(codexId: string, sourceId: string): void {
  const map = { ...$sourcesByCodex.get() }
  const existing = map[codexId] ?? []
  map[codexId] = existing.map((s) => (s.id === sourceId ? { ...s, isActive: !s.isActive } : s))
  $sourcesByCodex.set(map)
}

export function deleteSource(codexId: string, sourceId: string): void {
  const map = { ...$sourcesByCodex.get() }
  const existing = map[codexId] ?? []
  map[codexId] = existing.filter((s) => s.id !== sourceId)
  $sourcesByCodex.set(map)

  const codices = $codices.get()
  $codices.set(
    codices.map((c) => (c.id === codexId ? { ...c, sourceCount: Math.max(0, (c.sourceCount || 1) - 1) } : c))
  )
}

export function addArtifactToCodex(
  codexId: string,
  artifact: Omit<CodexStudioArtifactItem, 'id' | 'codexId' | 'createdAt'>
): CodexStudioArtifactItem {
  const id = `art-${Date.now()}`
  const item: CodexStudioArtifactItem = {
    ...artifact,
    id,
    codexId,
    createdAt: new Date().toISOString(),
  }

  const map = { ...$artifactsByCodex.get() }
  const existing = map[codexId] ?? []
  map[codexId] = [item, ...existing]
  $artifactsByCodex.set(map)

  const codices = $codices.get()
  $codices.set(
    codices.map((c) => (c.id === codexId ? { ...c, artifactCount: (c.artifactCount || 0) + 1 } : c))
  )

  return item
}
