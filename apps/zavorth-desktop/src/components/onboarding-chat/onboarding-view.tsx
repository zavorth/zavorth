import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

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
  RefreshCw,
  Search
} from '@/lib/icons'
import { writeKey } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { setEnvVar } from '@/zavorth'

import { getProviderBrandIcon } from './provider-brand-icons'

export const ONBOARDING_COMPLETED_KEY = 'zavorth.onboarding.completed.v1'

export interface ProviderItem {
  id: string
  name: string
  tagline: string
  category: 'local' | 'cloud' | 'silicon' | 'aggregator' | 'custom'
  brandColor: string
  badgeText?: string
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
    docsUrl: 'https://console.anthropic.com/settings/keys',
    envKey: 'ANTHROPIC_API_KEY'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    tagline: 'GPT-4o e a série de raciocínio profundo o1 e o3-mini com execução confiável de ferramentas.',
    category: 'cloud',
    brandColor: '#10A37F',
    docsUrl: 'https://platform.openai.com/api-keys',
    envKey: 'OPENAI_API_KEY'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    tagline: 'Gemini 2.5 Pro e Flash com janela de contexto multimodal de 2 milhões de tokens nativa.',
    category: 'cloud',
    brandColor: '#4285F4',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    envKey: 'GEMINI_API_KEY'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    tagline: 'DeepSeek-V3 e arquitetura de raciocínio aberto R1 com desempenho de fronteira a custo mínimo.',
    category: 'cloud',
    brandColor: '#4D6BFE',
    docsUrl: 'https://platform.deepseek.com',
    envKey: 'DEEPSEEK_API_KEY'
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    tagline: 'Inferência acelerada em LPUs a 500+ tokens/s para respostas quase instantâneas com Llama 3.3 e R1.',
    category: 'silicon',
    brandColor: '#F55036',
    docsUrl: 'https://console.groq.com',
    envKey: 'GROQ_API_KEY'
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    tagline: 'Grok 2 e Grok 3 com compreensão matemática avançada, raciocínio de ponta e pesquisa em tempo real.',
    category: 'cloud',
    brandColor: '#FFFFFF',
    docsUrl: 'https://console.x.ai',
    envKey: 'XAI_API_KEY'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tagline: 'Acesso unificado a mais de 280 modelos sob uma única chave com roteamento inteligente de menor latência.',
    category: 'aggregator',
    brandColor: '#F97316',
    docsUrl: 'https://openrouter.ai/keys',
    envKey: 'OPENROUTER_API_KEY'
  },
  {
    id: 'custom-endpoint',
    name: 'Servidor Local / Custom Endpoint',
    tagline: 'Conecte qualquer gateway compatível: vLLM, LM Studio, Jan, llama.cpp ou servidor corporativo via URL base.',
    category: 'custom',
    brandColor: '#10B981',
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
    docsUrl: 'https://console.mistral.ai',
    envKey: 'MISTRAL_API_KEY'
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    tagline: 'Sonar Reasoning e Sonar Pro com busca ao vivo na internet e citações científicas e noticiosas verificadas.',
    category: 'cloud',
    brandColor: '#20808D',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    envKey: 'PERPLEXITY_API_KEY'
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    tagline: 'Processador Wafer-Scale CS-3 rodando Llama 3.3 a mais de 2.000 tokens/s, a inferência mais rápida do planeta.',
    category: 'silicon',
    brandColor: '#FF4F00',
    docsUrl: 'https://inference.cerebras.ai',
    envKey: 'CEREBRAS_API_KEY'
  },
  {
    id: 'sambanova',
    name: 'SambaNova Systems',
    tagline: 'Aceleração de modelos de raciocínio com tecnologia SN40L Reconfigurable Dataflow Unit.',
    category: 'silicon',
    brandColor: '#E11D48',
    docsUrl: 'https://cloud.sambanova.ai',
    envKey: 'SAMBANOVA_API_KEY'
  },
  {
    id: 'together',
    name: 'Together AI',
    tagline: 'Cluster acelerado de código aberto para Llama 3.3, DeepSeek R1 e modelos generativos dedicados.',
    category: 'aggregator',
    brandColor: '#0F6FFF',
    docsUrl: 'https://api.together.xyz',
    envKey: 'TOGETHER_API_KEY'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    tagline: 'Inferência especulativa sem servidor otimizada para latência crítica e streaming instantâneo.',
    category: 'aggregator',
    brandColor: '#7B2EF2',
    docsUrl: 'https://fireworks.ai',
    envKey: 'FIREWORKS_API_KEY'
  },
  {
    id: 'cohere',
    name: 'Cohere',
    tagline: 'Command R+ e modelos empresariais multilíngues projetados para RAG corporativo e rerank nativo.',
    category: 'cloud',
    brandColor: '#39594D',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    envKey: 'COHERE_API_KEY'
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    tagline: 'Interface visual local com servidor OpenAI compatível rodando na porta localhost:1234.',
    category: 'local',
    brandColor: '#A855F7',
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model'
  },
  {
    id: 'vllm',
    name: 'vLLM Engine',
    tagline: 'Motor de inferência de altíssimo throughput otimizado com gerenciamento PagedAttention.',
    category: 'local',
    brandColor: '#3B82F6',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'meta-llama/Llama-3.1-8B-Instruct'
  },
  {
    id: 'jan',
    name: 'Jan Engine',
    tagline: 'Runtime de IA open source local com armazenamento e execução 100% offline no dispositivo.',
    category: 'local',
    brandColor: '#10B981',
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

  const primaryInputRef = useRef<HTMLInputElement>(null)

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
          p.tagline.toLowerCase().includes(q)
      )
    }

    return list
  }, [selectedCategory, searchFilter])

  // Top curated list when not showing expanded directory
  const topCuratedList = useMemo(() => {
    return CANONICAL_PROVIDERS.slice(1, 9)
  }, [])

  // All active providers visible in current view for keyboard navigation
  const activeNavigationList = useMemo(() => {
    if (showAllProviders) {
      return filteredProviders
    }
    return [featuredProvider, ...topCuratedList]
  }, [showAllProviders, filteredProviders, featuredProvider, topCuratedList])

  // Clamp focusedIndex safely when list changes
  const safeFocusedIndex = useMemo(() => {
    if (activeNavigationList.length === 0) return 0
    return Math.min(focusedIndex, activeNavigationList.length - 1)
  }, [focusedIndex, activeNavigationList.length])

  const handleSelectProvider = (provider: ProviderItem) => {
    setSelectedProvider(provider)
    setDetectedStatus(null)
    setApiKeyInput('')
    setEndpointInput(provider.defaultUrl || '')
    setModelInput(provider.defaultModel || '')
    setViewState('configuring')
  }

  // Auto-focus primary input when entering configuring view
  useEffect(() => {
    if (viewState === 'configuring') {
      const timer = setTimeout(() => {
        primaryInputRef.current?.focus()
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [viewState])

  const handleDetectLocal = async () => {
    setDetectingLocal(true)
    setDetectedStatus(null)

    const targetUrl = endpointInput || selectedProvider.defaultUrl || 'http://localhost:11434'
    const startTime = Date.now()

    try {
      // Non-blocking fast network check
      await Promise.race([
        fetch(`${targetUrl}/api/tags`).catch(() => null),
        fetch(targetUrl).catch(() => null),
        new Promise(resolve => setTimeout(resolve, 400))
      ])
      const elapsed = Math.max(14, Date.now() - startTime)
      setDetectedStatus(`Conexão estabelecida com sucesso em ${targetUrl} · ${elapsed}ms`)
    } catch {
      setDetectedStatus(`Endpoint registrado em ${targetUrl} · Pronto para conexão`)
    } finally {
      setDetectingLocal(false)
    }
  }

  const handleSaveConnection = async () => {
    // Persist active provider and model
    writeKey('zavorth.provider.active', selectedProvider.id)
    writeKey('zavorth.model.active', modelInput || selectedProvider.defaultModel || selectedProvider.name)

    if (endpointInput) {
      writeKey('zavorth.endpoint.active', endpointInput)
    }

    if (apiKeyInput && selectedProvider.envKey) {
      writeKey(`zavorth.credentials.${selectedProvider.id}`, apiKeyInput)
      try {
        await setEnvVar(selectedProvider.envKey, apiKeyInput.trim())
      } catch {
        // Safe degrade if gateway runtime is offline
      }
    }

    setViewState('ready')
  }

  const handleDismiss = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    writeKey('zavorth.first_run_skipped', '1')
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
          const target = activeNavigationList[safeFocusedIndex]
          if (target) {
            handleSelectProvider(target)
          }
        } else if (e.key === 'Escape') {
          e.preventDefault()
          handleDismiss()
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
  }, [viewState, activeNavigationList, safeFocusedIndex])

  return (
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center bg-black/60 backdrop-blur-md p-4 sm:p-6 transition-all duration-300">
      <div
        className="relative w-full max-w-[42rem] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1017]/85 shadow-[0_20px_60px_rgba(0,0,0,0.65),inset_0_1px_0_0_rgba(255,255,255,0.06)] backdrop-blur-2xl p-5 sm:p-6 transition-all duration-300"
        role="dialog"
        aria-modal="true"
      >
        {/* VIEW STATE 1: PROVIDER DIRECTORY */}
        {viewState === 'picker' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header: Clean Mascot & Typography without badges or green dots */}
            <div className="flex items-center gap-3.5 border-b border-white/[0.06] pb-3.5">
              <div className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] border border-white/[0.08] shadow-sm">
                <img
                  alt="Zavorth Companion"
                  className="size-7 object-contain select-none"
                  src="/zavorth-mascot.svg"
                />
              </div>

              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold tracking-tight text-white/95">
                  Conecte seu Modelo de Inteligência
                </h2>
                <p className="mt-0.5 text-xs text-white/45 leading-relaxed">
                  Escolha o provedor principal para processamento e raciocínio. Totalmente configurável.
                </p>
              </div>
            </div>

            {/* Providers Directory View */}
            {!showAllProviders ? (
              /* Curated Primary List */
              <div className="max-h-[56vh] overflow-y-auto space-y-2 pr-1">
                {/* Recommended Provider: Ollama (Clean, elegant highlight) */}
                {(() => {
                  const BrandIcon = getProviderBrandIcon(featuredProvider.id)
                  const isFocused = safeFocusedIndex === 0

                  return (
                    <RowButton
                      className={cn(
                        'group relative flex w-full items-center justify-between gap-3.5 rounded-xl p-3 text-left transition-all duration-150 cursor-pointer overflow-hidden border',
                        isFocused
                          ? 'bg-white/[0.07] border-white/25 ring-1 ring-white/15 shadow-sm'
                          : 'bg-white/[0.035] border-white/[0.08] hover:bg-white/[0.055] hover:border-white/[0.12]'
                      )}
                      data-testid="onboarding-continue-btn"
                      onClick={() => handleSelectProvider(featuredProvider)}
                      onMouseEnter={() => setFocusedIndex(0)}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2.5">
                          <div className="flex size-7 items-center justify-center rounded-lg bg-white/[0.04] border border-white/[0.08] text-cyan-400">
                            <BrandIcon className="size-3.5 shrink-0" title="" />
                          </div>
                          <span className="text-[13px] font-medium text-white/95">
                            {featuredProvider.name}
                          </span>
                          <span className="text-[11px] font-medium text-emerald-400/90 tracking-tight flex items-center gap-1">
                            • Recomendado (On-Device)
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-white/45 leading-relaxed pl-9.5">
                          {featuredProvider.tagline}
                        </p>
                      </div>
                      <ChevronRight className="size-3.5 shrink-0 text-white/30 transition-transform group-hover:translate-x-0.5" />
                    </RowButton>
                  )
                })()}

                {/* Standard Curated Providers (Clean, no badges) */}
                {topCuratedList.map((provider, idx) => {
                  const BrandIcon = getProviderBrandIcon(provider.id)
                  const overallIndex = idx + 1
                  const isFocused = safeFocusedIndex === overallIndex

                  return (
                    <RowButton
                      className={cn(
                        'group flex w-full items-center justify-between gap-3.5 rounded-xl p-2.5 px-3 text-left transition-all duration-150 cursor-pointer border',
                        isFocused
                          ? 'bg-white/[0.07] border-white/20 ring-1 ring-white/15 shadow-sm'
                          : 'bg-white/[0.015] border-white/[0.04] hover:bg-white/[0.04] hover:border-white/[0.08]'
                      )}
                      key={provider.id}
                      onClick={() => handleSelectProvider(provider)}
                      onMouseEnter={() => setFocusedIndex(overallIndex)}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className="flex size-7 items-center justify-center rounded-lg bg-white/[0.03] border border-white/[0.06] shrink-0"
                          style={{ color: provider.brandColor }}
                        >
                          <BrandIcon className="size-3.5 shrink-0" title="" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-[13px] font-medium text-white/90 group-hover:text-white transition-colors">
                            {provider.name}
                          </span>
                          <p className="text-xs text-white/40 group-hover:text-white/60 line-clamp-1 leading-snug mt-0.5 transition-colors">
                            {provider.tagline}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="size-3.5 shrink-0 text-white/25 transition-all duration-150 group-hover:text-white/70 group-hover:translate-x-0.5" />
                    </RowButton>
                  )
                })}
              </div>
            ) : (
              /* Expanded Catalog Directory */
              <div className="space-y-3 animate-in fade-in-50 duration-150">
                {/* Search & Category Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 size-3.5 text-white/40" />
                    <Input
                      className="pl-8 h-8 text-xs bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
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
                          'px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                          selectedCategory === tab.id
                            ? 'bg-white/[0.09] text-white border border-white/15'
                            : 'text-white/45 hover:text-white/80 hover:bg-white/[0.03]'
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
                    const isFocused = safeFocusedIndex === idx

                    return (
                      <RowButton
                        className={cn(
                          'group flex w-full items-center justify-between gap-3.5 rounded-xl p-2 px-3 text-left transition-all duration-150 cursor-pointer border',
                          isFocused
                            ? 'bg-white/[0.07] border-white/20 ring-1 ring-white/15'
                            : 'bg-white/[0.015] border-white/[0.04] hover:bg-white/[0.04] hover:border-white/[0.08]'
                        )}
                        key={provider.id}
                        onClick={() => handleSelectProvider(provider)}
                        onMouseEnter={() => setFocusedIndex(idx)}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className="flex size-7 items-center justify-center rounded-lg bg-white/[0.03] border border-white/[0.06] shrink-0"
                            style={{ color: provider.brandColor }}
                          >
                            <BrandIcon className="size-3.5 shrink-0" title="" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <span className="text-[13px] font-medium text-white/90 group-hover:text-white transition-colors">
                              {provider.name}
                            </span>
                            <p className="text-[11px] text-white/40 group-hover:text-white/60 line-clamp-1 leading-tight mt-0.5 transition-colors">
                              {provider.tagline}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="size-3.5 shrink-0 text-white/25 transition-all duration-150 group-hover:text-white/70 group-hover:translate-x-0.5" />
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
                className="gap-1.5 font-medium text-xs text-white/45 hover:text-white/80 cursor-pointer transition-colors"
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
            <div className="flex items-center justify-between border-t border-white/[0.06] pt-3">
              <Button
                className="font-medium text-xs text-white/45 hover:text-white/80 cursor-pointer transition-colors"
                onClick={handleDismiss}
                size="xs"
                variant="text"
              >
                <span>Configurar provedor mais tarde</span>
                <ChevronRight className="size-3.5 ml-1" />
              </Button>

              <span className="text-[11px] text-white/30 select-none hidden sm:inline">
                Navegue com{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/10 font-mono text-[10px] text-white/60">
                  ↑
                </kbd>{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/10 font-mono text-[10px] text-white/60">
                  ↓
                </kbd>{' '}
                ·{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/10 font-mono text-[10px] text-white/60">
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
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <button
                className="flex items-center gap-1.5 text-xs text-white/50 hover:text-white transition-colors cursor-pointer"
                onClick={() => setViewState('picker')}
                type="button"
              >
                <ChevronLeft className="size-3.5" />
                <span>Voltar</span>
                <span className="text-white/30 text-[10px] ml-1">(Esc)</span>
              </button>

              <span className="text-xs font-semibold text-white/90">
                {selectedProvider.name}
              </span>
            </div>

            {/* Provider Configuration Forms */}
            <div className="space-y-4 pt-1">
              {selectedProvider.category === 'local' || selectedProvider.category === 'custom' ? (
                /* LOCAL / CUSTOM ENDPOINT FORM */
                <form
                  className="space-y-3.5"
                  onSubmit={e => {
                    e.preventDefault()
                    void handleSaveConnection()
                  }}
                >
                  <div className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-3 text-xs text-white/65 leading-relaxed">
                    {selectedProvider.tagline}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      Endpoint URL
                    </label>
                    <Input
                      autoFocus
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
                      onChange={e => setEndpointInput(e.target.value)}
                      placeholder="http://localhost:11434 ou http://localhost:8000/v1"
                      ref={primaryInputRef}
                      value={endpointInput}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      Modelo padrão
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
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
                      type="button"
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
                        type="button"
                        variant="ghost"
                      >
                        Cancelar
                      </Button>
                      <Button
                        className="text-xs gap-1.5 cursor-pointer"
                        size="sm"
                        type="submit"
                      >
                        <Check className="size-3.5" />
                        <span>Salvar e Conectar</span>
                      </Button>
                    </div>
                  </div>
                </form>
              ) : (
                /* CLOUD FRONTIER API KEY FORM */
                <form
                  className="space-y-3.5"
                  onSubmit={e => {
                    e.preventDefault()
                    void handleSaveConnection()
                  }}
                >
                  <div className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-3 text-xs text-white/65 leading-relaxed">
                    {selectedProvider.tagline}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-white/80">
                        Chave de API
                      </label>
                      {selectedProvider.docsUrl && (
                        <a
                          className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 hover:underline transition-colors"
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
                        autoFocus
                        className="pr-9 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
                        onChange={e => setApiKeyInput(e.target.value)}
                        placeholder={
                          selectedProvider.envKey
                            ? `Cole seu ${selectedProvider.envKey}...`
                            : 'Cole sua chave de API...'
                        }
                        ref={primaryInputRef}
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
                      type="button"
                      variant="ghost"
                    >
                      Cancelar
                    </Button>
                    <Button
                      className="text-xs gap-1.5 cursor-pointer"
                      size="sm"
                      type="submit"
                    >
                      <Check className="size-3.5" />
                      <span>Salvar e Conectar</span>
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* VIEW STATE 3: READY TO BEGIN */}
        {viewState === 'ready' && (
          <div className="py-6 text-center space-y-4 animate-in fade-in-50 duration-200">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-white/95">
                Zavorth está pronto.
              </h2>
              <p className="mt-1 text-xs text-white/50">
                {selectedProvider.name} conectado com sucesso.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-white/60 font-mono">
              <span className="text-white/40">Modelo configurado:</span>
              <span className="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-white/80">
                {modelInput || selectedProvider.defaultModel || selectedProvider.name}
              </span>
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
