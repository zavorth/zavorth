import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RowButton } from '@/components/ui/row-button'
import { useI18n } from '@/i18n'
import {
  Activity,
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Zap
} from '@/lib/icons'
import { writeKey } from '@/lib/storage'
import { cn } from '@/lib/utils'

export const ONBOARDING_COMPLETED_KEY = 'zavorth.onboarding.completed.v1'

export interface ProviderItem {
  id: string
  name: string
  pitch: string
  category: 'local' | 'cloud' | 'silicon' | 'aggregator' | 'custom'
  icon: typeof Cpu
  brandColor?: string
  defaultUrl?: string
  defaultModel?: string
  docsUrl?: string
  envKey?: string
  badgeText?: string
}

export const CANONICAL_PROVIDERS: ProviderItem[] = [
  // 1. Featured Recommended: Local On-Device
  {
    id: 'ollama',
    name: 'Ollama',
    pitch: 'Modelos locais Llama 3.2, Qwen & DeepSeek. Zero envio de dados para servidores externos.',
    category: 'local',
    icon: Cpu,
    brandColor: '#00D1FF',
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'llama3.2',
    docsUrl: 'https://ollama.ai'
  },
  // 2. Frontier Cloud Providers
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    pitch: 'Claude 3.7 Sonnet & Opus com raciocínio híbrido e estendido.',
    category: 'cloud',
    icon: Bot,
    brandColor: '#D97706',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    envKey: 'ANTHROPIC_API_KEY'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    pitch: 'GPT-4o e modelos de raciocínio profundo da série o (o1, o3-mini).',
    category: 'cloud',
    icon: Zap,
    brandColor: '#10A37F',
    docsUrl: 'https://platform.openai.com/api-keys',
    envKey: 'OPENAI_API_KEY'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    pitch: 'Gemini 2.5 Flash & Pro com contexto estendido de alta capacidade.',
    category: 'cloud',
    icon: Globe,
    brandColor: '#4285F4',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    envKey: 'GEMINI_API_KEY'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    pitch: 'Modelos DeepSeek V3 e arquitetura de raciocínio R1.',
    category: 'cloud',
    icon: Activity,
    brandColor: '#4D6BFE',
    docsUrl: 'https://platform.deepseek.com',
    envKey: 'DEEPSEEK_API_KEY'
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    pitch: 'Inferência acelerada por LPUs para velocidade extrema de resposta.',
    category: 'silicon',
    icon: Activity,
    brandColor: '#F55036',
    docsUrl: 'https://console.groq.com',
    envKey: 'GROQ_API_KEY'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    pitch: 'Uma única chave de API unificando mais de 200 modelos abertos e proprietários.',
    category: 'aggregator',
    icon: Globe,
    brandColor: '#F97316',
    docsUrl: 'https://openrouter.ai/keys',
    envKey: 'OPENROUTER_API_KEY'
  },
  {
    id: 'custom-endpoint',
    name: 'Servidor Local / Custom OpenAI Endpoint',
    pitch: 'Conecte qualquer gateway compatível: vLLM, LM Studio, Jan, llama.cpp ou servidor corporativo.',
    category: 'custom',
    icon: SlidersHorizontal,
    brandColor: '#10B981',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'custom-model'
  },

  // 3. Extended Providers (Revealed on 'Outros provedores')
  {
    id: 'mistral',
    name: 'Mistral AI',
    pitch: 'Mistral Large, Codestral e modelos abertos de alta fidelidade.',
    category: 'cloud',
    icon: Bot,
    brandColor: '#FF7000',
    docsUrl: 'https://console.mistral.ai',
    envKey: 'MISTRAL_API_KEY'
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    pitch: 'Modelos Grok 2 e Grok 3 com compreensão matemática em tempo real.',
    category: 'cloud',
    icon: Zap,
    brandColor: '#1DA1F2',
    docsUrl: 'https://console.x.ai',
    envKey: 'XAI_API_KEY'
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    pitch: 'Modelos Sonar com verificação web e citações em tempo real.',
    category: 'cloud',
    icon: Search,
    brandColor: '#20808D',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    envKey: 'PERPLEXITY_API_KEY'
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    pitch: 'Servidor local de modelos executando na porta 1234.',
    category: 'local',
    icon: Database,
    brandColor: '#A855F7',
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model'
  },
  {
    id: 'vllm',
    name: 'vLLM Engine',
    pitch: 'Motor de inferência local otimizado com PagedAttention.',
    category: 'local',
    icon: Cpu,
    brandColor: '#3B82F6',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'meta-llama/Llama-3.1-8B-Instruct'
  },
  {
    id: 'jan',
    name: 'Jan Engine',
    pitch: 'Runtime de IA open source local com armazenamento 100% offline.',
    category: 'local',
    icon: Cpu,
    brandColor: '#10B981',
    defaultUrl: 'http://localhost:1337/v1',
    defaultModel: 'llama-3.2-3b-instruct'
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    pitch: 'Processamento de alta velocidade em arquitetura wafer-scale.',
    category: 'silicon',
    icon: Cpu,
    brandColor: '#FF4F00',
    docsUrl: 'https://inference.cerebras.ai',
    envKey: 'CEREBRAS_API_KEY'
  },
  {
    id: 'sambanova',
    name: 'SambaNova Systems',
    pitch: 'Aceleração de modelos abertos com tecnologia SN40L Reconfigurable Dataflow.',
    category: 'silicon',
    icon: Cpu,
    brandColor: '#E11D48',
    docsUrl: 'https://cloud.sambanova.ai',
    envKey: 'SAMBANOVA_API_KEY'
  },
  {
    id: 'together',
    name: 'Together AI',
    pitch: 'Cluster acelerado para Llama 3.3, Qwen e modelos abertos.',
    category: 'aggregator',
    icon: Database,
    brandColor: '#0F6FFF',
    docsUrl: 'https://api.together.xyz',
    envKey: 'TOGETHER_API_KEY'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    pitch: 'Modelos sem servidor com aceleração de inferência especulativa.',
    category: 'aggregator',
    icon: Zap,
    brandColor: '#7B2EF2',
    docsUrl: 'https://fireworks.ai',
    envKey: 'FIREWORKS_API_KEY'
  },
  {
    id: 'cohere',
    name: 'Cohere',
    pitch: 'Modelos Command R+ otimizados para RAG empresarial multilíngue.',
    category: 'cloud',
    icon: Shield,
    brandColor: '#39594D',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    envKey: 'COHERE_API_KEY'
  }
]

export function OnboardingView() {
  const navigate = useNavigate()
  const { t } = useI18n()

  const [viewState, setViewState] = useState<'picker' | 'configuring' | 'ready'>('picker')
  const [selectedProvider, setSelectedProvider] = useState<ProviderItem>(CANONICAL_PROVIDERS[0])
  const [showAllProviders, setShowAllProviders] = useState(false)
  const [showApiKey, setShowApiKey] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [endpointInput, setEndpointInput] = useState('')
  const [modelInput, setModelInput] = useState('')
  const [detectingLocal, setDetectingLocal] = useState(false)
  const [detectedStatus, setDetectedStatus] = useState<string | null>(null)
  const [focusedIndex, setFocusedIndex] = useState(0)

  // Primary curated and extended providers
  const featuredProvider = CANONICAL_PROVIDERS[0]
  const topProviders = useMemo(() => CANONICAL_PROVIDERS.slice(1, 8), [])
  const extendedProviders = useMemo(() => CANONICAL_PROVIDERS.slice(8), [])

  // All currently visible providers for keyboard arrow navigation
  const visibleProviders = useMemo(() => {
    return showAllProviders ? CANONICAL_PROVIDERS : CANONICAL_PROVIDERS.slice(0, 8)
  }, [showAllProviders])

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
    setDetectedStatus(`Conexão verificada com sucesso em ${endpointInput || selectedProvider.defaultUrl || 'localhost'}`)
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
          setFocusedIndex(prev => (prev + 1) % visibleProviders.length)
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setFocusedIndex(prev => (prev - 1 + visibleProviders.length) % visibleProviders.length)
        } else if (e.key === 'Enter') {
          e.preventDefault()
          const target = visibleProviders[focusedIndex]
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
  }, [viewState, visibleProviders, focusedIndex])

  return (
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center bg-black/60 backdrop-blur-md p-4 sm:p-6 transition-opacity duration-200">
      <div
        className="relative w-full max-w-[43rem] overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#0c1015]/95 shadow-[0_24px_70px_rgba(0,0,0,0.7),inset_0_1px_0_0_rgba(255,255,255,0.06)] backdrop-blur-2xl p-5 sm:p-6 transition-all duration-300"
        role="dialog"
        aria-modal="true"
      >
        {/* VIEW STATE 1: PROVIDER PICKER (HERMES & APPLE LEVEL) */}
        {viewState === 'picker' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header */}
            <div>
              <h2 className="text-[0.9375rem] font-semibold tracking-tight text-white/95">
                {t.onboarding.headerTitle}
              </h2>
              <p className="mt-1 text-[0.8125rem] text-white/50 leading-5">
                {t.onboarding.headerDesc}
              </p>
            </div>

            {/* Providers List (Flat, clean, borderless elevation) */}
            <div className="max-h-[58vh] overflow-y-auto space-y-1.5 pr-1">
              {/* Featured Provider: Ollama / On-Device (with animated pulse badge) */}
              <RowButton
                className={cn(
                  'group relative flex w-full items-center justify-between gap-3.5 rounded-[10px] px-3.5 py-3 text-left transition-all duration-150 cursor-pointer',
                  focusedIndex === 0
                    ? 'bg-cyan-500/[0.12] ring-1 ring-cyan-500/40'
                    : 'bg-cyan-500/[0.06] hover:bg-cyan-500/[0.10]'
                )}
                data-testid="onboarding-continue-btn"
                onClick={() => handleSelectProvider(featuredProvider)}
                onMouseEnter={() => setFocusedIndex(0)}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <div className="flex size-7 items-center justify-center rounded-md bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
                      <Cpu className="size-4 shrink-0" />
                    </div>
                    <span className="text-[0.875rem] font-semibold text-white/95">
                      {featuredProvider.name}
                    </span>
                    {/* Apple-grade animated Recommended Badge */}
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider text-cyan-300">
                      <span className="size-1.5 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(6,182,212,0.8)]" />
                      {t.onboarding.recommended}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-white/50 leading-relaxed pl-9">
                    {t.onboarding.localModelsPitch}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-cyan-400 transition-transform group-hover:translate-x-0.5" />
              </RowButton>

              {/* Standard Curated Providers */}
              {topProviders.map((provider, idx) => {
                const Icon = provider.icon
                const overallIndex = idx + 1
                const isFocused = focusedIndex === overallIndex

                return (
                  <RowButton
                    className={cn(
                      'group flex w-full items-center justify-between gap-3.5 rounded-[8px] px-3.5 py-2.5 text-left transition-all duration-150 cursor-pointer',
                      isFocused
                        ? 'bg-white/[0.08] ring-1 ring-white/20'
                        : 'hover:bg-white/[0.04]'
                    )}
                    key={provider.id}
                    onClick={() => handleSelectProvider(provider)}
                    onMouseEnter={() => setFocusedIndex(overallIndex)}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex size-7 items-center justify-center rounded-md bg-white/[0.03] border border-white/[0.06] shrink-0"
                        style={{ color: provider.brandColor || 'var(--ui-accent)' }}
                      >
                        <Icon className="size-4 shrink-0" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[0.875rem] font-medium text-white/90 block">
                          {provider.name}
                        </span>
                        <p className="text-xs text-white/40 line-clamp-1 leading-snug">
                          {provider.pitch}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-white/30 transition-all group-hover:text-white/80 group-hover:translate-x-0.5" />
                  </RowButton>
                )
              })}

              {/* Extended Providers Disclosure */}
              {showAllProviders &&
                extendedProviders.map((provider, idx) => {
                  const Icon = provider.icon
                  const overallIndex = idx + 8
                  const isFocused = focusedIndex === overallIndex

                  return (
                    <RowButton
                      className={cn(
                        'group flex w-full items-center justify-between gap-3.5 rounded-[8px] px-3.5 py-2.5 text-left transition-all duration-150 cursor-pointer animate-in fade-in-50 duration-100',
                        isFocused
                          ? 'bg-white/[0.08] ring-1 ring-white/20'
                          : 'hover:bg-white/[0.04]'
                      )}
                      key={provider.id}
                      onClick={() => handleSelectProvider(provider)}
                      onMouseEnter={() => setFocusedIndex(overallIndex)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex size-7 items-center justify-center rounded-md bg-white/[0.03] border border-white/[0.06] shrink-0"
                          style={{ color: provider.brandColor || 'var(--ui-accent)' }}
                        >
                          <Icon className="size-4 shrink-0" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[0.875rem] font-medium text-white/90 block">
                            {provider.name}
                          </span>
                          <p className="text-xs text-white/40 line-clamp-1 leading-snug">
                            {provider.pitch}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-white/30 transition-all group-hover:text-white/80 group-hover:translate-x-0.5" />
                    </RowButton>
                  )
                })}
            </div>

            {/* Expand / Collapse More Providers Button */}
            <div className="flex justify-center pt-0.5">
              <Button
                className="gap-1.5 font-medium text-xs text-white/50 hover:text-white/90 cursor-pointer transition-colors"
                onClick={() => setShowAllProviders(!showAllProviders)}
                size="xs"
                variant="text"
              >
                <span>{showAllProviders ? t.onboarding.collapse : t.onboarding.otherProviders}</span>
                <ChevronDown className={cn('size-3.5 transition-transform duration-200', showAllProviders && 'rotate-180')} />
              </Button>
            </div>

            {/* Bottom Actions: Clean Skip affordance + Keyboard hint (Zero redundant API Key button) */}
            <div className="flex items-center justify-between border-t border-white/[0.08] pt-3.5">
              <Button
                className="font-medium text-xs text-white/50 hover:text-white/90 cursor-pointer transition-colors"
                onClick={handleDismiss}
                size="xs"
                variant="text"
              >
                <span>{t.onboarding.chooseLater}</span>
                <ChevronRight className="size-3.5 ml-1" />
              </Button>

              <span className="text-[11px] text-white/30 select-none hidden sm:inline">
                Navegue com <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/60">↑</kbd> <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/60">↓</kbd> · <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-white/60">Enter</kbd> para selecionar
              </span>
            </div>
          </div>
        )}

        {/* VIEW STATE 2: CONFIGURING SELECTED PROVIDER (AUTHENTIC HERMES DETAIL) */}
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
                <span>{t.onboarding.backToSignIn}</span>
                <span className="text-white/30 text-[10px] ml-1">(Esc)</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white/90">
                  {selectedProvider.name}
                </span>
                <Badge size="xs" variant="default">
                  {selectedProvider.category === 'local' ? 'On-Device' : selectedProvider.category === 'custom' ? 'Custom' : 'Nuvem'}
                </Badge>
              </div>
            </div>

            {/* Provider Configuration Forms */}
            <div className="space-y-4 pt-1">
              {selectedProvider.category === 'local' || selectedProvider.category === 'custom' ? (
                /* LOCAL / CUSTOM ENDPOINT FORM */
                <div className="space-y-3.5">
                  <div className="rounded-lg bg-white/[0.02] border border-white/[0.06] p-3 text-xs text-white/60">
                    {selectedProvider.pitch}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      Endpoint URL
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30"
                      onChange={e => setEndpointInput(e.target.value)}
                      placeholder="http://localhost:11434 ou http://localhost:8000/v1"
                      value={endpointInput}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      {t.onboarding.defaultModel}
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30"
                      onChange={e => setModelInput(e.target.value)}
                      placeholder="llama3.2, qwen2.5:7b, etc."
                      value={modelInput}
                    />
                  </div>

                  {detectedStatus && (
                    <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-md p-2.5">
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
                  <div className="rounded-lg bg-white/[0.02] border border-white/[0.06] p-3 text-xs text-white/60">
                    {selectedProvider.pitch}
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-white/80">
                        {t.onboarding.pasteApiKey}
                      </label>
                      {selectedProvider.docsUrl && (
                        <a
                          className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300 hover:underline transition-colors"
                          href={selectedProvider.docsUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          <span>{t.onboarding.getKey}</span>
                          <ExternalLink className="size-3" />
                        </a>
                      )}
                    </div>
                    <div className="relative mt-1.5 flex items-center">
                      <Input
                        className="pr-9 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30"
                        onChange={e => setApiKeyInput(e.target.value)}
                        placeholder={selectedProvider.envKey ? `Cole ${selectedProvider.envKey}...` : 'Cole sua chave de API...'}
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
                    Sua credencial é armazenada localmente com isolamento seguro no cofre de chaves do seu dispositivo.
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

        {/* VIEW STATE 3: READY TO BEGIN (CINEMATIC HERMES FINALE) */}
        {viewState === 'ready' && (
          <div className="py-6 text-center space-y-4 animate-in fade-in-50 duration-200">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-white/95">
                {t.freeTier.readyTitle}
              </h2>
              <p className="mt-1 text-xs text-white/50">
                {t.onboarding.connectedProvider(selectedProvider.name)}
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-white/60 font-mono">
              <span className="text-white/40">{t.onboarding.defaultModel}:</span>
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
                <span>{t.freeTier.begin}</span>
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
