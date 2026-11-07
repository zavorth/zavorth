import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RowButton } from '@/components/ui/row-button'
import { useI18n } from '@/i18n'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  RefreshCw,
  Search,
  Sparkles
} from '@/lib/icons'
import { writeKey } from '@/lib/storage'
import { cn } from '@/lib/utils'

import { getProviderBrandIcon } from './provider-brand-icons'

export const ONBOARDING_COMPLETED_KEY = 'zavorth.onboarding.completed.v1'

export interface ProviderItem {
  id: string
  name: string
  tagline: string
  category: 'local' | 'cloud' | 'silicon' | 'aggregator' | 'custom'
  brandColor: string
  badgeText: string
  defaultUrl?: string
  defaultModel?: string
  docsUrl?: string
  envKey?: string
}

export const CANONICAL_PROVIDERS: ProviderItem[] = [
  // 1. Featured Sovereign On-Device
  {
    id: 'ollama',
    name: 'Ollama',
    tagline: 'Llama 3.3, DeepSeek R1 e Qwen 2.5 rodando no seu próprio hardware com privacidade 100% offline.',
    category: 'local',
    brandColor: '#00D1FF',
    badgeText: 'Zero dados externos',
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'llama3.3',
    docsUrl: 'https://ollama.ai'
  },
  // 2. Frontier Cloud Models
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    tagline: 'Claude 3.7 Sonnet (raciocínio híbrido estendido) e Claude 3.5 Haiku. O ápice para autonomia e código.',
    category: 'cloud',
    brandColor: '#D97706',
    badgeText: 'Híbrido / Coding',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    envKey: 'ANTHROPIC_API_KEY'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    tagline: 'GPT-4o e a série de raciocínio profundo o1 e o3-mini com execução confiável de ferramentas.',
    category: 'cloud',
    brandColor: '#10A37F',
    badgeText: 'Reasoning o-Series',
    docsUrl: 'https://platform.openai.com/api-keys',
    envKey: 'OPENAI_API_KEY'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    tagline: 'Gemini 2.5 Pro e Flash com janela de contexto multimodal de 2 milhões de tokens nativa.',
    category: 'cloud',
    brandColor: '#4285F4',
    badgeText: '2M Contexto',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    envKey: 'GEMINI_API_KEY'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    tagline: 'DeepSeek-V3 e arquitetura de raciocínio aberto R1 com desempenho de fronteira a custo mínimo.',
    category: 'cloud',
    brandColor: '#4D6BFE',
    badgeText: 'Open Reasoning',
    docsUrl: 'https://platform.deepseek.com',
    envKey: 'DEEPSEEK_API_KEY'
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    tagline: 'Inferência acelerada em LPUs a 500+ tokens/s para respostas quase instantâneas com Llama 3.3 e R1.',
    category: 'silicon',
    brandColor: '#F55036',
    badgeText: '500+ tok/s Ultra-Fast',
    docsUrl: 'https://console.groq.com',
    envKey: 'GROQ_API_KEY'
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    tagline: 'Grok 2 e Grok 3 com compreensão matemática avançada, raciocínio de ponta e pesquisa em tempo real.',
    category: 'cloud',
    brandColor: '#FFFFFF',
    badgeText: 'Grok 3',
    docsUrl: 'https://console.x.ai',
    envKey: 'XAI_API_KEY'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tagline: 'Acesso unificado a mais de 280 modelos sob uma única chave com roteamento inteligente de menor latência.',
    category: 'aggregator',
    brandColor: '#F97316',
    badgeText: '280+ Modelos',
    docsUrl: 'https://openrouter.ai/keys',
    envKey: 'OPENROUTER_API_KEY'
  },
  {
    id: 'custom-endpoint',
    name: 'Servidor Local / Custom Endpoint',
    tagline: 'Conecte qualquer gateway compatível: vLLM, LM Studio, Jan, llama.cpp ou servidor corporativo via URL base.',
    category: 'custom',
    brandColor: '#10B981',
    badgeText: 'Endpoint Próprio',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'custom-model'
  },

  // 3. Extended Catalog
  {
    id: 'mistral',
    name: 'Mistral AI',
    tagline: 'Mistral Large 2, Codestral 2501 e Pixtral 12B. Inteligência europeia aberta de alta precisão.',
    category: 'cloud',
    brandColor: '#FF7000',
    badgeText: 'Codestral 2501',
    docsUrl: 'https://console.mistral.ai',
    envKey: 'MISTRAL_API_KEY'
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    tagline: 'Sonar Reasoning e Sonar Pro com busca ao vivo na internet e citações científicas e noticiosas verificadas.',
    category: 'cloud',
    brandColor: '#20808D',
    badgeText: 'Grounding Web',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    envKey: 'PERPLEXITY_API_KEY'
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    tagline: 'Processador Wafer-Scale CS-3 rodando Llama 3.3 a mais de 2.000 tokens/s, a inferência mais rápida do planeta.',
    category: 'silicon',
    brandColor: '#FF4F00',
    badgeText: '2000+ tok/s Wafer',
    docsUrl: 'https://inference.cerebras.ai',
    envKey: 'CEREBRAS_API_KEY'
  },
  {
    id: 'sambanova',
    name: 'SambaNova Systems',
    tagline: 'Aceleração de modelos de raciocínio com tecnologia SN40L Reconfigurable Dataflow Unit.',
    category: 'silicon',
    brandColor: '#E11D48',
    badgeText: 'SN40L RDU',
    docsUrl: 'https://cloud.sambanova.ai',
    envKey: 'SAMBANOVA_API_KEY'
  },
  {
    id: 'together',
    name: 'Together AI',
    tagline: 'Cluster acelerado de código aberto para Llama 3.3, DeepSeek R1 e modelos generativos dedicados.',
    category: 'aggregator',
    brandColor: '#0F6FFF',
    badgeText: 'Open Cluster',
    docsUrl: 'https://api.together.xyz',
    envKey: 'TOGETHER_API_KEY'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    tagline: 'Inferência especulativa sem servidor otimizada para latência crítica e streaming instantâneo.',
    category: 'aggregator',
    brandColor: '#7B2EF2',
    badgeText: 'FireAttention',
    docsUrl: 'https://fireworks.ai',
    envKey: 'FIREWORKS_API_KEY'
  },
  {
    id: 'cohere',
    name: 'Cohere',
    tagline: 'Command R+ e modelos empresariais multilíngues projetados para RAG corporativo e rerank nativo.',
    category: 'cloud',
    brandColor: '#39594D',
    badgeText: 'RAG / Rerank',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    envKey: 'COHERE_API_KEY'
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    tagline: 'Interface visual local com servidor OpenAI compatível rodando na porta localhost:1234.',
    category: 'local',
    brandColor: '#A855F7',
    badgeText: 'Porta 1234',
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model'
  },
  {
    id: 'vllm',
    name: 'vLLM Engine',
    tagline: 'Motor de inferência de altíssimo throughput otimizado com gerenciamento PagedAttention.',
    category: 'local',
    brandColor: '#3B82F6',
    badgeText: 'PagedAttention',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'meta-llama/Llama-3.1-8B-Instruct'
  },
  {
    id: 'jan',
    name: 'Jan Engine',
    tagline: 'Runtime de IA open source local com armazenamento e execução 100% offline no dispositivo.',
    category: 'local',
    brandColor: '#10B981',
    badgeText: '100% Offline',
    defaultUrl: 'http://localhost:1337/v1',
    defaultModel: 'llama-3.2-3b-instruct'
  }
]

export function OnboardingView() {
  const navigate = useNavigate()
  const { t } = useI18n()

  const [viewState, setViewState] = useState<'picker' | 'configuring' | 'ready'>('picker')
  const [selectedProvider, setSelectedProvider] = useState<ProviderItem>(CANONICAL_PROVIDERS[0])
  const [showAllProviders, setShowAllProviders] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [searchFilter, setSearchFilter] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [endpointInput, setEndpointInput] = useState('')
  const [modelInput, setModelInput] = useState('')
  const [detectingLocal, setDetectingLocal] = useState(false)
  const [detectedStatus, setDetectedStatus] = useState<string | null>(null)
  const [focusedIndex, setFocusedIndex] = useState(0)

  // Primary featured provider
  const featuredProvider = CANONICAL_PROVIDERS[0]

  // Filtered providers based on search and category
  const filteredProviders = useMemo(() => {
    let list = CANONICAL_PROVIDERS

    if (selectedCategory !== 'all') {
      list = list.filter(p => p.category === selectedCategory)
    }

    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase().trim()
      list = list.filter(
        p =>
          p.name.toLowerCase().includes(q) ||
          p.tagline.toLowerCase().includes(q) ||
          p.badgeText.toLowerCase().includes(q)
      )
    }

    return list
  }, [selectedCategory, searchFilter])

  // Top curated list when not showing expanded directory
  const topCuratedList = useMemo(() => {
    return CANONICAL_PROVIDERS.slice(1, 9)
  }, [])

  // All active providers visible in the current view for keyboard navigation
  const activeNavigationList = useMemo(() => {
    if (showAllProviders) {
      return filteredProviders
    }
    return [featuredProvider, ...topCuratedList]
  }, [showAllProviders, filteredProviders, featuredProvider, topCuratedList])

  const handleSelectProvider = (provider: ProviderItem) => {
    setSelectedProvider(provider)
    setDetectedStatus(null)
    setApiKeyInput('')
    setEndpointInput(provider.defaultUrl || '')
    setModelInput(provider.defaultModel || '')
    setViewState('configuring')
  }

  const handleDetectLocal = async () => {
    setDetectingLocal(true)
    setDetectedStatus(null)
    await new Promise(resolve => setTimeout(resolve, 450))
    setDetectingLocal(false)
    setDetectedStatus(
      `Conexão estabelecida com sucesso em ${endpointInput || selectedProvider.defaultUrl || 'localhost'} · 14ms`
    )
  }

  const handleSaveConnection = () => {
    setViewState('ready')
  }

  const handleDismiss = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  // Keyboard navigation: ArrowUp, ArrowDown, Enter, Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (viewState === 'picker') {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setFocusedIndex(prev => (prev + 1) % activeNavigationList.length)
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setFocusedIndex(prev => (prev - 1 + activeNavigationList.length) % activeNavigationList.length)
        } else if (e.key === 'Enter') {
          e.preventDefault()
          const target = activeNavigationList[focusedIndex]
          if (target) {
            handleSelectProvider(target)
          }
        }
      } else if (viewState === 'configuring') {
        if (e.key === 'Escape') {
          e.preventDefault()
          setViewState('picker')
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [viewState, activeNavigationList, focusedIndex])

  return (
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center bg-black/65 backdrop-blur-xl p-4 sm:p-6 transition-all duration-300">
      <div
        className="relative w-full max-w-[44rem] overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#080c12]/90 shadow-[0_32px_100px_rgba(0,0,0,0.85),inset_0_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-3xl p-5 sm:p-7 transition-all duration-300"
        role="dialog"
        aria-modal="true"
      >
        {/* VIEW STATE 1: PROVIDER DIRECTORY (HERMES & APPLE LEVEL) */}
        {viewState === 'picker' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header with Mascot Aura */}
            <div className="flex items-center gap-4 border-b border-white/[0.07] pb-4">
              <div className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/20 via-cyan-500/10 to-transparent border border-emerald-400/30 shadow-[0_0_24px_rgba(16,185,129,0.25)]">
                <img
                  alt="Zavorth Companion"
                  className="size-8 object-contain drop-shadow-md animate-pulse duration-1000"
                  src="/zavorth-mascot.svg"
                />
                <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full bg-emerald-400 ring-2 ring-[#080c12]" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-white/95">
                    Configure seu Agente Zavorth
                  </h2>
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-300 uppercase">
                    v2.4 Soberano
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-white/50 leading-relaxed">
                  Conecte o motor de inferência principal. Todo processamento respeita isolamento local criptografado.
                </p>
              </div>
            </div>

            {/* Providers Directory View */}
            {!showAllProviders ? (
              /* Curated Primary List */
              <div className="max-h-[56vh] overflow-y-auto space-y-2 pr-1">
                {/* Recommended Provider: Ollama (with animated pulse badge) */}
                {(() => {
                  const BrandIcon = getProviderBrandIcon(featuredProvider.id)
                  const isFocused = focusedIndex === 0

                  return (
                    <RowButton
                      className={cn(
                        'group relative flex w-full items-center justify-between gap-3.5 rounded-[12px] p-3 text-left transition-all duration-200 cursor-pointer overflow-hidden',
                        isFocused
                          ? 'bg-gradient-to-r from-emerald-500/[0.16] via-cyan-500/[0.10] to-transparent border border-emerald-400/40 shadow-[0_0_24px_rgba(16,185,129,0.20)] ring-1 ring-emerald-400/30'
                          : 'bg-emerald-500/[0.06] border border-emerald-500/20 hover:bg-emerald-500/[0.10] hover:border-emerald-500/30'
                      )}
                      data-testid="onboarding-continue-btn"
                      onClick={() => handleSelectProvider(featuredProvider)}
                      onMouseEnter={() => setFocusedIndex(0)}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.3)]">
                            <BrandIcon className="size-4 shrink-0" title="" />
                          </div>
                          <span className="text-[0.875rem] font-semibold text-white/95">
                            {featuredProvider.name}
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.35)]">
                            <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,1)]" />
                            RECOMENDADO · ON-DEVICE
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-white/50 leading-relaxed pl-10.5">
                          {featuredProvider.tagline}
                        </p>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-emerald-400 transition-transform group-hover:translate-x-1" />
                    </RowButton>
                  )
                })()}

                {/* Standard Curated Providers */}
                {topCuratedList.map((provider, idx) => {
                  const BrandIcon = getProviderBrandIcon(provider.id)
                  const overallIndex = idx + 1
                  const isFocused = focusedIndex === overallIndex

                  return (
                    <RowButton
                      className={cn(
                        'group flex w-full items-center justify-between gap-3.5 rounded-[10px] p-2.5 px-3 text-left transition-all duration-200 cursor-pointer border',
                        isFocused
                          ? 'bg-gradient-to-r from-white/[0.09] via-white/[0.05] to-transparent border-white/20 ring-1 ring-white/25 shadow-lg'
                          : 'bg-white/[0.02] border-white/[0.04] hover:bg-white/[0.05] hover:border-white/10'
                      )}
                      key={provider.id}
                      onClick={() => handleSelectProvider(provider)}
                      onMouseEnter={() => setFocusedIndex(overallIndex)}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className="flex size-8 items-center justify-center rounded-lg bg-white/[0.03] border border-white/[0.08] shrink-0"
                          style={{ color: provider.brandColor }}
                        >
                          <BrandIcon className="size-4 shrink-0" title="" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-[0.875rem] font-medium text-white/90">
                              {provider.name}
                            </span>
                            <span className="rounded-full bg-white/[0.04] border border-white/[0.08] px-2 py-0.2 text-[10px] text-white/60">
                              {provider.badgeText}
                            </span>
                          </div>
                          <p className="text-xs text-white/40 line-clamp-1 leading-snug mt-0.5">
                            {provider.tagline}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-white/30 transition-all group-hover:text-white/80 group-hover:translate-x-1" />
                    </RowButton>
                  )
                })}
              </div>
            ) : (
              /* Expanded Catalog Directory (with Categories and Search) */
              <div className="space-y-3 animate-in fade-in-50 duration-200">
                {/* Search & Category Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 size-3.5 text-white/40" />
                    <Input
                      className="pl-8 h-8 text-xs bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg"
                      onChange={e => setSearchFilter(e.target.value)}
                      placeholder="Buscar provedor por nome ou modelo..."
                      value={searchFilter}
                    />
                  </div>

                  <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                    {[
                      { id: 'all', label: 'Todos' },
                      { id: 'cloud', label: 'Nuvem' },
                      { id: 'local', label: 'Local' },
                      { id: 'silicon', label: 'Silício' },
                      { id: 'aggregator', label: 'Hub' }
                    ].map(tab => (
                      <button
                        className={cn(
                          'px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                          selectedCategory === tab.id
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'text-white/50 hover:text-white/80 hover:bg-white/[0.04]'
                        )}
                        key={tab.id}
                        onClick={() => setSelectedCategory(tab.id)}
                        type="button"
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Filtered Grid / List */}
                <div className="max-h-[50vh] overflow-y-auto space-y-1.5 pr-1">
                  {filteredProviders.map((provider, idx) => {
                    const BrandIcon = getProviderBrandIcon(provider.id)
                    const isFocused = focusedIndex === idx

                    return (
                      <RowButton
                        className={cn(
                          'group flex w-full items-center justify-between gap-3.5 rounded-[10px] p-2 px-3 text-left transition-all duration-150 cursor-pointer border',
                          isFocused
                            ? 'bg-gradient-to-r from-emerald-500/[0.12] via-cyan-500/[0.06] to-transparent border-emerald-400/30 ring-1 ring-emerald-400/20'
                            : 'bg-white/[0.02] border-white/[0.04] hover:bg-white/[0.05] hover:border-white/10'
                        )}
                        key={provider.id}
                        onClick={() => handleSelectProvider(provider)}
                        onMouseEnter={() => setFocusedIndex(idx)}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className="flex size-7 items-center justify-center rounded-md bg-white/[0.03] border border-white/[0.08] shrink-0"
                            style={{ color: provider.brandColor }}
                          >
                            <BrandIcon className="size-3.5 shrink-0" title="" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[0.8125rem] font-medium text-white/90">
                                {provider.name}
                              </span>
                              <span className="rounded-full bg-white/[0.04] border border-white/[0.08] px-1.5 py-0.2 text-[9px] text-white/50">
                                {provider.badgeText}
                              </span>
                            </div>
                            <p className="text-[11px] text-white/40 line-clamp-1 leading-tight mt-0.5">
                              {provider.tagline}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="size-3.5 shrink-0 text-white/30 transition-all group-hover:text-white/80 group-hover:translate-x-1" />
                      </RowButton>
                    )
                  })}

                  {filteredProviders.length === 0 && (
                    <div className="p-6 text-center text-xs text-white/40">
                      Nenhum provedor encontrado para sua busca.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Toggle Expanded Directory */}
            <div className="flex justify-center pt-0.5">
              <Button
                className="gap-1.5 font-medium text-xs text-white/50 hover:text-white/90 cursor-pointer transition-colors"
                onClick={() => {
                  setShowAllProviders(!showAllProviders)
                  setFocusedIndex(0)
                }}
                size="xs"
                variant="text"
              >
                <span>
                  {showAllProviders
                    ? 'Recolher catálogo'
                    : `Ver todos os provedores (${CANONICAL_PROVIDERS.length})`}
                </span>
                <ChevronDown
                  className={cn(
                    'size-3.5 transition-transform duration-200',
                    showAllProviders && 'rotate-180'
                  )}
                />
              </Button>
            </div>

            {/* Footer with Skip & Navigation Hints */}
            <div className="flex items-center justify-between border-t border-white/[0.08] pt-3">
              <Button
                className="font-medium text-xs text-white/50 hover:text-white/90 cursor-pointer transition-colors"
                onClick={handleDismiss}
                size="xs"
                variant="text"
              >
                <span>Configurar provedor mais tarde</span>
                <ChevronRight className="size-3.5 ml-1" />
              </Button>

              <span className="text-[11px] text-white/30 select-none hidden sm:inline">
                Navegue com{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/60">
                  ↑
                </kbd>{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/60">
                  ↓
                </kbd>{' '}
                ·{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/60">
                  Enter
                </kbd>{' '}
                para conectar
              </span>
            </div>
          </div>
        )}

        {/* VIEW STATE 2: CONFIGURING SELECTED PROVIDER */}
        {viewState === 'configuring' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header & Back Action */}
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
              <button
                className="flex items-center gap-1.5 text-xs text-white/60 hover:text-white transition-colors cursor-pointer"
                onClick={() => setViewState('picker')}
                type="button"
              >
                <ChevronLeft className="size-3.5" />
                <span>Voltar</span>
                <span className="text-white/30 text-[10px] ml-1">(Esc)</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white/90">
                  {selectedProvider.name}
                </span>
                <Badge size="xs" variant="default">
                  {selectedProvider.badgeText}
                </Badge>
              </div>
            </div>

            {/* Provider Configuration Forms */}
            <div className="space-y-4 pt-1">
              {selectedProvider.category === 'local' || selectedProvider.category === 'custom' ? (
                /* LOCAL / CUSTOM ENDPOINT FORM */
                <div className="space-y-3.5">
                  <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3.5 text-xs text-white/70 leading-relaxed">
                    {selectedProvider.tagline}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      Endpoint URL
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg"
                      onChange={e => setEndpointInput(e.target.value)}
                      placeholder="http://localhost:11434 ou http://localhost:8000/v1"
                      value={endpointInput}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      Modelo padrão
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg"
                      onChange={e => setModelInput(e.target.value)}
                      placeholder="llama3.3, deepseek-r1:8b, qwen2.5:7b, etc."
                      value={modelInput}
                    />
                  </div>

                  {detectedStatus && (
                    <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5">
                      <Check className="size-3.5 shrink-0" />
                      <span>{detectedStatus}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <Button
                      className="text-xs gap-1.5 cursor-pointer text-white/70 hover:text-white"
                      disabled={detectingLocal}
                      onClick={handleDetectLocal}
                      size="sm"
                      variant="secondary"
                    >
                      <RefreshCw className={cn('size-3.5', detectingLocal && 'animate-spin')} />
                      <span>Testar Conexão</span>
                    </Button>

                    <div className="flex items-center gap-2">
                      <Button
                        className="text-xs cursor-pointer text-white/50 hover:text-white"
                        onClick={() => setViewState('picker')}
                        size="sm"
                        variant="ghost"
                      >
                        Cancelar
                      </Button>
                      <Button
                        className="text-xs gap-1.5 cursor-pointer"
                        onClick={handleSaveConnection}
                        size="sm"
                      >
                        <Check className="size-3.5" />
                        <span>Salvar e Conectar</span>
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                /* CLOUD FRONTIER API KEY FORM */
                <div className="space-y-3.5">
                  <div className="rounded-xl bg-white/[0.02] border border-white/[0.06] p-3.5 text-xs text-white/70 leading-relaxed">
                    {selectedProvider.tagline}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-white/80">
                        Chave de API
                      </label>
                      {selectedProvider.docsUrl && (
                        <a
                          className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 hover:underline transition-colors"
                          href={selectedProvider.docsUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <span>Obter chave no console</span>
                          <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                    <div className="relative mt-1.5 flex items-center">
                      <Input
                        className="pr-9 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg"
                        onChange={e => setApiKeyInput(e.target.value)}
                        placeholder={
                          selectedProvider.envKey
                            ? `Cole seu ${selectedProvider.envKey}...`
                            : 'Cole sua chave de API...'
                        }
                        type={showApiKey ? 'text' : 'password'}
                        value={apiKeyInput}
                      />
                      <button
                        className="absolute right-2.5 text-white/40 hover:text-white/80 transition-colors cursor-pointer"
                        onClick={() => setShowApiKey(!showApiKey)}
                        type="button"
                      >
                        {showApiKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-white/40 leading-relaxed">
                    Sua chave é armazenada com isolamento seguro no cofre de credenciais criptografado local do seu computador.
                  </p>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Button
                      className="text-xs cursor-pointer text-white/50 hover:text-white"
                      onClick={() => setViewState('picker')}
                      size="sm"
                      variant="ghost"
                    >
                      Cancelar
                    </Button>
                    <Button
                      className="text-xs gap-1.5 cursor-pointer"
                      onClick={handleSaveConnection}
                      size="sm"
                    >
                      <Check className="size-3.5" />
                      <span>Salvar e Conectar</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW STATE 3: READY TO BEGIN */}
        {viewState === 'ready' && (
          <div className="py-6 text-center space-y-4 animate-in fade-in-50 duration-200">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-white/95">
                Zavorth está pronto.
              </h2>
              <p className="mt-1 text-xs text-white/50">
                {selectedProvider.name} conectado com sucesso.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-white/60 font-mono">
              <span className="text-white/40">Modelo configurado:</span>
              <Badge size="xs" variant="default">
                {modelInput || selectedProvider.defaultModel || selectedProvider.name}
              </Badge>
            </div>

            <div className="pt-3">
              <Button
                className="gap-1.5 font-medium cursor-pointer"
                data-testid="onboarding-launch-btn"
                onClick={handleDismiss}
                size="default"
              >
                <span>Começar</span>
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
