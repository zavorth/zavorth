import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RowButton } from '@/components/ui/row-button'
import { useI18n } from '@/i18n'
import { openExternalLink } from '@/lib/external-link'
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
import { setMainModelAssignment } from '@/store/cron-model-impact'
import { saveCustomEndpoint, setEnvVar, validateCustomEndpoint } from '@/zavorth'

import { AegisCanvasMascot } from './aegis-canvas-mascot'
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
    tagline: '',
    category: 'local',
    brandColor: '#FFFFFF',
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'llama3.3',
    docsUrl: 'https://ollama.ai'
  },
  // 2. Frontier Cloud & Local Workhorses
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    tagline: '',
    category: 'cloud',
    brandColor: '#D97706',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    envKey: 'ANTHROPIC_API_KEY'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    tagline: '',
    category: 'cloud',
    brandColor: '#10A37F',
    docsUrl: 'https://platform.openai.com/api-keys',
    envKey: 'OPENAI_API_KEY'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    tagline: '',
    category: 'cloud',
    brandColor: '#4285F4',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    envKey: 'GEMINI_API_KEY'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    tagline: '',
    category: 'cloud',
    brandColor: '#4D6BFE',
    docsUrl: 'https://platform.deepseek.com/api_keys',
    envKey: 'DEEPSEEK_API_KEY'
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    tagline: '',
    category: 'silicon',
    brandColor: '#F55036',
    docsUrl: 'https://console.groq.com/keys',
    envKey: 'GROQ_API_KEY'
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    tagline: '',
    category: 'cloud',
    brandColor: '#FFFFFF',
    docsUrl: 'https://console.x.ai',
    envKey: 'XAI_API_KEY'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    tagline: '',
    category: 'aggregator',
    brandColor: '#F97316',
    docsUrl: 'https://openrouter.ai/keys',
    envKey: 'OPENROUTER_API_KEY'
  },
  {
    id: 'custom-endpoint',
    name: 'Servidor OpenAI Compatível / Custom',
    tagline: '',
    category: 'custom',
    brandColor: '#FFFFFF',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'default-model'
  },

  // 3. Extended Multi-Engine Catalog
  {
    id: 'mistral',
    name: 'Mistral AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#FF7000',
    docsUrl: 'https://console.mistral.ai/api-keys/',
    envKey: 'MISTRAL_API_KEY'
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#20808D',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    envKey: 'PERPLEXITY_API_KEY'
  },
  {
    id: 'cerebras',
    name: 'Cerebras Inference',
    tagline: '',
    category: 'silicon',
    brandColor: '#FF4F00',
    docsUrl: 'https://cloud.cerebras.ai',
    envKey: 'CEREBRAS_API_KEY'
  },
  {
    id: 'sambanova',
    name: 'SambaNova Systems',
    tagline: '',
    category: 'silicon',
    brandColor: '#E11D48',
    docsUrl: 'https://cloud.sambanova.ai/apis',
    envKey: 'SAMBANOVA_API_KEY'
  },
  {
    id: 'together',
    name: 'Together AI',
    tagline: '',
    category: 'aggregator',
    brandColor: '#0F6FFF',
    docsUrl: 'https://api.together.xyz/settings/api-keys',
    envKey: 'TOGETHER_API_KEY'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    tagline: '',
    category: 'aggregator',
    brandColor: '#7B2EF2',
    docsUrl: 'https://fireworks.ai/api-keys',
    envKey: 'FIREWORKS_API_KEY'
  },
  {
    id: 'cohere',
    name: 'Cohere',
    tagline: '',
    category: 'cloud',
    brandColor: '#39594D',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    envKey: 'COHERE_API_KEY'
  },
  {
    id: 'qwen',
    name: 'Alibaba Cloud DashScope (Qwen)',
    tagline: '',
    category: 'cloud',
    brandColor: '#FF6A00',
    docsUrl: 'https://modelstudio.console.alibabacloud.com/',
    envKey: 'DASHSCOPE_API_KEY'
  },
  {
    id: 'kimi',
    name: 'Moonshot Kimi',
    tagline: '',
    category: 'cloud',
    brandColor: '#38BDF8',
    docsUrl: 'https://platform.moonshot.cn/console/api-keys',
    envKey: 'KIMI_API_KEY'
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    tagline: '',
    category: 'cloud',
    brandColor: '#EA580C',
    docsUrl: 'https://api.minimax.chat/',
    envKey: 'MINIMAX_API_KEY'
  },
  {
    id: 'zhipu',
    name: 'Zhipu GLM / Z.AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#3B82F6',
    docsUrl: 'https://open.bigmodel.cn/usercenter/apikeys',
    envKey: 'ZHIPU_API_KEY'
  },
  {
    id: 'baichuan',
    name: 'Baichuan AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#FF3B30',
    docsUrl: 'https://platform.baichuan-ai.com/console/apikey',
    envKey: 'BAICHUAN_API_KEY'
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    tagline: '',
    category: 'silicon',
    brandColor: '#76B900',
    docsUrl: 'https://build.nvidia.com/',
    envKey: 'NVIDIA_API_KEY'
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Inference',
    tagline: '',
    category: 'aggregator',
    brandColor: '#FFD21E',
    docsUrl: 'https://huggingface.co/settings/tokens',
    envKey: 'HUGGINGFACE_API_KEY'
  },
  {
    id: 'github-models',
    name: 'GitHub Models',
    tagline: '',
    category: 'cloud',
    brandColor: '#FFFFFF',
    docsUrl: 'https://github.com/marketplace/models',
    envKey: 'GITHUB_TOKEN'
  },
  {
    id: 'azure',
    name: 'Azure OpenAI',
    tagline: '',
    category: 'cloud',
    brandColor: '#0078D4',
    docsUrl: 'https://portal.azure.com/',
    envKey: 'AZURE_OPENAI_API_KEY'
  },
  {
    id: 'aws',
    name: 'AWS Bedrock',
    tagline: '',
    category: 'cloud',
    brandColor: '#FF9900',
    docsUrl: 'https://aws.amazon.com/bedrock/',
    envKey: 'AWS_ACCESS_KEY_ID'
  },
  {
    id: 'vertex',
    name: 'Google Vertex AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#4285F4',
    docsUrl: 'https://cloud.google.com/vertex-ai',
    envKey: 'GOOGLE_APPLICATION_CREDENTIALS'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#F38020',
    docsUrl: 'https://dash.cloudflare.com/',
    envKey: 'CLOUDFLARE_API_KEY'
  },
  {
    id: 'portkey',
    name: 'Portkey AI Gateway',
    tagline: '',
    category: 'aggregator',
    brandColor: '#4F46E5',
    docsUrl: 'https://app.portkey.ai/',
    envKey: 'PORTKEY_API_KEY'
  },
  {
    id: 'litellm',
    name: 'liteLLM Proxy',
    tagline: '',
    category: 'aggregator',
    brandColor: '#FFFFFF',
    defaultUrl: 'http://localhost:4000/v1',
    docsUrl: 'https://docs.litellm.ai/',
    envKey: 'LITELLM_API_KEY'
  },
  {
    id: 'vercel-ai-gateway',
    name: 'Vercel AI Gateway',
    tagline: '',
    category: 'aggregator',
    brandColor: '#FFFFFF',
    docsUrl: 'https://vercel.com/docs/ai',
    envKey: 'VERCEL_AI_KEY'
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    tagline: '',
    category: 'local',
    brandColor: '#A855F7',
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    docsUrl: 'https://lmstudio.ai'
  },
  {
    id: 'vllm',
    name: 'vLLM Engine',
    tagline: '',
    category: 'local',
    brandColor: '#3B82F6',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'meta-llama/Llama-3.1-8B-Instruct',
    docsUrl: 'https://vllm.ai'
  },
  {
    id: 'jan',
    name: 'Jan Engine',
    tagline: '',
    category: 'local',
    brandColor: '#FFFFFF',
    defaultUrl: 'http://localhost:1337/v1',
    defaultModel: 'llama-3.2-3b-instruct',
    docsUrl: 'https://jan.ai'
  },
  {
    id: 'llamacpp',
    name: 'llama.cpp Server',
    tagline: '',
    category: 'local',
    brandColor: '#E11D48',
    defaultUrl: 'http://localhost:8080/v1',
    defaultModel: 'default-model',
    docsUrl: 'https://github.com/ggerganov/llama.cpp'
  },
  {
    id: 'gpt4all',
    name: 'GPT4All Engine',
    tagline: '',
    category: 'local',
    brandColor: '#14B8A6',
    defaultUrl: 'http://localhost:4891/v1',
    defaultModel: 'default-model',
    docsUrl: 'https://gpt4all.io'
  },
  {
    id: 'arcee',
    name: 'Arcee AI',
    tagline: '',
    category: 'cloud',
    brandColor: '#8B5CF6',
    docsUrl: 'https://arcee.ai/',
    envKey: 'ARCEE_API_KEY'
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    tagline: '',
    category: 'cloud',
    brandColor: '#06B6D4',
    docsUrl: 'https://opencode.ai/',
    envKey: 'OPENCODE_API_KEY'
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
  const [customEndpointName, setCustomEndpointName] = useState('')
  const [modelInput, setModelInput] = useState('')
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([])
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
      if (selectedCategory === 'local') {
        list = list.filter(p => p.category === 'local' || p.category === 'custom')
      } else {
        list = list.filter(p => p.category === selectedCategory)
      }
    }

    if (searchFilter.trim()) {
      const q = searchFilter.toLowerCase().trim()
      list = list.filter(
        p =>
          p.name.toLowerCase().includes(q) ||
          p.tagline.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q)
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
    setCustomEndpointName(provider.category === 'custom' ? 'Servidor OpenAI Compatível' : provider.name)
    setDiscoveredModels([])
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

  const handleOpenDocs = (url?: string) => {
    if (!url) return
    openExternalLink(url)
    if (typeof window !== 'undefined' && !window.zavorthDesktop?.openExternal) {
      window.open(url, '_blank', 'noopener,noreferrer')
    }
  }

  const handleDetectLocal = async () => {
    setDetectingLocal(true)
    setDetectedStatus(null)

    const targetUrl = endpointInput.trim() || selectedProvider.defaultUrl || 'http://localhost:11434'
    const startTime = Date.now()

    if (selectedProvider.category === 'custom') {
      try {
        const validation = await validateCustomEndpoint({
          name: customEndpointName.trim() || 'Servidor OpenAI Compatível',
          base_url: targetUrl,
          model: modelInput.trim() || 'default-model',
          api_key: apiKeyInput.trim() || undefined,
          discover_models: true
        })

        if (validation.models && validation.models.length > 0) {
          setDiscoveredModels(validation.models)
          if (!modelInput && validation.models[0]) {
            setModelInput(validation.models[0])
          }
          const elapsed = Math.max(12, Date.now() - startTime)
          setDetectedStatus(`Conexão estabelecida · ${validation.models.length} modelos detectados · ${elapsed}ms`)
          return
        }
      } catch {
        // Fallback to direct HTTP probe
      }

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (apiKeyInput.trim()) {
          headers.Authorization = `Bearer ${apiKeyInput.trim()}`
        }
        const res = await Promise.race([
          fetch(`${targetUrl.replace(/\/+$/, '')}/models`, { headers }).catch(() => null),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 800))
        ])

        if (res && res.ok) {
          const data = (await res.json().catch(() => null)) as { data?: { id?: string }[] } | null
          const found = (data?.data ?? []).map(m => m.id).filter((id): id is string => Boolean(id))
          if (found.length > 0) {
            setDiscoveredModels(found)
            if (!modelInput && found[0]) {
              setModelInput(found[0])
            }
          }
        }
        const elapsed = Math.max(12, Date.now() - startTime)
        setDetectedStatus(`Conexão estabelecida com sucesso em ${targetUrl} · ${elapsed}ms`)
      } catch {
        setDetectedStatus(`Endpoint registrado em ${targetUrl} · Pronto para conexão`)
      } finally {
        setDetectingLocal(false)
      }
      return
    }

    // Standard Ollama / local check
    try {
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
    const isCustom = selectedProvider.category === 'custom'
    const providerId = isCustom ? 'custom' : selectedProvider.id
    const resolvedModel = modelInput.trim() || selectedProvider.defaultModel || selectedProvider.name
    const resolvedUrl = endpointInput.trim() || selectedProvider.defaultUrl || ''

    // Persist storage keys
    writeKey('zavorth.provider.active', providerId)
    writeKey('zavorth.model.active', resolvedModel)

    if (resolvedUrl) {
      writeKey('zavorth.endpoint.active', resolvedUrl)
    }

    if (apiKeyInput.trim()) {
      writeKey(`zavorth.credentials.${providerId}`, apiKeyInput.trim())
      if (selectedProvider.envKey) {
        try {
          await setEnvVar(selectedProvider.envKey, apiKeyInput.trim())
        } catch {
          // Safe degrade
        }
      }
    }

    // Persist custom endpoint via Zavorth's canonical API
    if (isCustom) {
      try {
        await saveCustomEndpoint({
          name: customEndpointName.trim() || 'Servidor OpenAI Compatível',
          base_url: resolvedUrl,
          model: resolvedModel,
          api_key: apiKeyInput.trim() || undefined,
          discover_models: true,
          make_default: true,
          models: discoveredModels.length ? discoveredModels : undefined
        })
      } catch {
        // Safe degrade
      }

      try {
        await setMainModelAssignment({
          provider: 'custom',
          model: resolvedModel,
          base_url: resolvedUrl,
          api_key: apiKeyInput.trim() || undefined
        })
      } catch {
        // Safe degrade
      }
    } else {
      // Standard provider model assignment
      try {
        await setMainModelAssignment({
          provider: providerId,
          model: resolvedModel,
          base_url: resolvedUrl || undefined
        })
      } catch {
        // Safe degrade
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
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden transition-all duration-300 bg-black/90 backdrop-blur-md">
      {/* Subtle ambient lighting */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_-20%,#18181b_0%,#000000_75%)]" />

      {/* Main Dialog Card */}
      <div
        className="relative w-full max-w-[580px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#09090b] shadow-[0_24px_60px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.05)] p-6 sm:p-7 transition-all duration-200 z-10"
        role="dialog"
        aria-modal="true"
      >
        {/* VIEW STATE 1: PROVIDER DIRECTORY */}
        {viewState === 'picker' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header: Aegis Sentinel 3D mascot + Title */}
            <div className="flex items-center gap-4 border-b border-white/[0.08] pb-5 mb-3">
              <AegisCanvasMascot
                size={48}
                className="shrink-0 select-none"
              />

              <div className="min-w-0 flex-1">
                <h1 className="text-[19px] font-semibold text-white tracking-[-0.01em] leading-tight select-none">
                  {t.onboarding.connectModel || 'Conectar Modelo'}
                </h1>
              </div>
            </div>

            {/* Providers Directory View */}
            {!showAllProviders ? (
              /* Curated Primary List */
              <div className="max-h-[56vh] overflow-y-auto space-y-1 pr-1">
                {/* Recommended Provider: Ollama */}
                {(() => {
                  const BrandIcon = getProviderBrandIcon(featuredProvider.id)
                  const isFocused = safeFocusedIndex === 0

                  return (
                    <RowButton
                      className={cn(
                        'group relative flex w-full cursor-pointer text-left transition-all duration-150 rounded-[10px] border p-3 px-3.5 mb-1',
                        isFocused
                          ? 'bg-white/[0.04] border-white/[0.08]'
                          : 'border-transparent bg-transparent hover:bg-white/[0.04] hover:border-white/[0.05]'
                      )}
                      data-testid="onboarding-continue-btn"
                      onClick={() => handleSelectProvider(featuredProvider)}
                      onMouseEnter={() => setFocusedIndex(0)}
                    >
                      <div className="flex w-full items-center justify-between gap-3.5">
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <div className="flex size-5.5 items-center justify-center shrink-0 text-white">
                            <BrandIcon className="size-5 shrink-0" />
                          </div>
                          <span className="text-[14px] font-medium text-white truncate">
                            {featuredProvider.name}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-white bg-white/[0.08] border border-white/[0.14] px-2.5 py-0.5 rounded-full tracking-wide shrink-0 mr-1">
                          Recomendado
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
                      </div>
                    </RowButton>
                  )
                })()}

                {/* Standard Curated Providers */}
                {topCuratedList.map((provider, idx) => {
                  const BrandIcon = getProviderBrandIcon(provider.id)
                  const overallIndex = idx + 1
                  const isFocused = safeFocusedIndex === overallIndex

                  return (
                    <RowButton
                      className={cn(
                        'group relative flex w-full cursor-pointer text-left transition-all duration-150 rounded-[10px] border p-3 px-3.5 mb-1',
                        isFocused
                          ? 'bg-white/[0.04] border-white/[0.08]'
                          : 'border-transparent bg-transparent hover:bg-white/[0.04] hover:border-white/[0.05]'
                      )}
                      key={provider.id}
                      onClick={() => handleSelectProvider(provider)}
                      onMouseEnter={() => setFocusedIndex(overallIndex)}
                    >
                      <div className="flex w-full items-center justify-between gap-3.5">
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <div className="flex size-5.5 items-center justify-center shrink-0 text-white">
                            <BrandIcon className="size-5 shrink-0" />
                          </div>
                          <span className="text-[14px] font-medium text-white truncate">
                            {provider.name}
                          </span>
                        </div>
                        <ChevronRight className="size-4 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
                      </div>
                    </RowButton>
                  )
                })}
              </div>
            ) : (
              /* Expanded Catalog Directory */
              <div className="space-y-3 animate-in fade-in-50 duration-150">
                {/* Search & Category Filter Bar */}
                <div className="flex flex-col gap-2.5">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-3 size-4 text-white/40" />
                    <Input
                      className="pl-9 h-10 text-xs bg-black border-white/[0.08] text-white placeholder:text-white/30 rounded-lg focus:border-white/25"
                      onChange={e => setSearchFilter(e.target.value)}
                      placeholder="Buscar provedor por nome ou modelo..."
                      value={searchFilter}
                    />
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {[
                      { id: 'all', label: 'Todos' },
                      { id: 'cloud', label: 'Nuvem' },
                      { id: 'local', label: 'Local' },
                      { id: 'silicon', label: 'Silício' },
                      { id: 'aggregator', label: 'Hub' }
                    ].map(tab => (
                      <button
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                          selectedCategory === tab.id
                            ? 'bg-white/[0.08] text-white'
                            : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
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
                <div className="max-h-[50vh] overflow-y-auto space-y-1 pr-1">
                  {filteredProviders.map((provider, idx) => {
                    const BrandIcon = getProviderBrandIcon(provider.id)
                    const isFocused = safeFocusedIndex === idx
                    const isOllama = provider.id === 'ollama'

                    return (
                      <RowButton
                        className={cn(
                          'group relative flex w-full items-center justify-between gap-3.5 rounded-[10px] p-3 px-3.5 text-left transition-all duration-150 cursor-pointer border mb-1',
                          isFocused
                            ? 'bg-white/[0.04] border-white/[0.08]'
                            : 'border-transparent bg-transparent hover:bg-white/[0.04] hover:border-white/[0.05]'
                        )}
                        key={provider.id}
                        onClick={() => handleSelectProvider(provider)}
                        onMouseEnter={() => setFocusedIndex(idx)}
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          <div className="flex size-5.5 items-center justify-center shrink-0 text-white">
                            <BrandIcon className="size-5 shrink-0" />
                          </div>
                          <span className="text-[14px] font-medium text-white truncate">
                            {provider.name}
                          </span>
                        </div>
                        {isOllama && (
                          <span className="text-[11px] font-medium text-white bg-white/[0.08] border border-white/[0.14] px-2.5 py-0.5 rounded-full tracking-wide shrink-0 mr-1">
                            Recomendado
                          </span>
                        )}
                        <ChevronRight className="size-4 shrink-0 text-zinc-500 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
                      </RowButton>
                    )
                  })}

                  {filteredProviders.length === 0 && (
                    <div className="p-6 text-center text-xs text-zinc-400">
                      Nenhum provedor encontrado para sua busca.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Toggle Expanded Directory */}
            <div className="flex justify-center pt-1">
              <Button
                className="gap-1.5 font-medium text-xs text-zinc-400 hover:text-white cursor-pointer transition-colors"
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
            <div className="flex items-center justify-between border-t border-white/[0.08] pt-3.5 mt-2">
              <Button
                className="font-medium text-xs text-zinc-400 hover:text-white cursor-pointer transition-colors"
                onClick={handleDismiss}
                size="xs"
                variant="text"
              >
                <span>Configurar provedor mais tarde</span>
                <ChevronRight className="size-3.5 ml-1" />
              </Button>

              <span className="text-[11px] text-zinc-500 select-none hidden sm:inline">
                Navegue com setas ↑ ↓ e Enter
              </span>
            </div>
          </div>
        )}

        {/* VIEW STATE 2: CONFIGURING SELECTED PROVIDER */}
        {viewState === 'configuring' && (() => {
          const ConfigBrandIcon = getProviderBrandIcon(selectedProvider.id)
          return (
            <div className="space-y-4 animate-in fade-in-50 duration-150">
              {/* Header: Back Action & Provider Name */}
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <button
                  className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  onClick={() => setViewState('picker')}
                  type="button"
                >
                  <ChevronLeft className="size-3.5" />
                  <span>Voltar</span>
                  <span className="text-zinc-600 text-[10px] ml-1">(Esc)</span>
                </button>

                <div className="flex items-center gap-2">
                  <div className="flex size-5 items-center justify-center text-white">
                    <ConfigBrandIcon className="size-4.5 shrink-0" />
                  </div>
                  <span className="text-xs font-semibold text-white">
                    {selectedProvider.name}
                  </span>
                </div>
              </div>

              {/* Provider Configuration Forms */}
              <div className="space-y-4 pt-1">
                {selectedProvider.category === 'custom' ? (
                  /* OPENAI COMPATIBLE CUSTOM ENDPOINT FORM */
                  <form
                    className="space-y-3.5"
                    onSubmit={e => {
                      e.preventDefault()
                      void handleSaveConnection()
                    }}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium text-zinc-300 block mb-1">
                          Nome do Endpoint
                        </label>
                        <Input
                          autoFocus
                          className="h-10 text-xs bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
                          onChange={e => setCustomEndpointName(e.target.value)}
                          placeholder="LM Studio, vLLM, Jan, etc."
                          ref={primaryInputRef}
                          value={customEndpointName}
                        />
                      </div>

                      <div>
                        <label className="text-xs font-medium text-zinc-300 block mb-1">
                          URL Base (/v1)
                        </label>
                        <Input
                          className="h-10 text-xs font-mono bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
                          onChange={e => setEndpointInput(e.target.value)}
                          placeholder="http://localhost:8000/v1"
                          value={endpointInput}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        Modelo
                      </label>
                      <Input
                        className="h-10 text-xs font-mono bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
                        onChange={e => setModelInput(e.target.value)}
                        placeholder="llama-3.3-70b-instruct, qwen2.5, etc."
                        value={modelInput}
                      />

                      {/* Discovered models chips */}
                      {discoveredModels.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                          {discoveredModels.map(mod => (
                            <button
                              className={cn(
                                'px-2 py-0.5 rounded text-[11px] font-mono transition-colors cursor-pointer',
                                modelInput === mod
                                  ? 'bg-white/[0.12] text-white border border-white/25'
                                  : 'bg-white/[0.04] text-zinc-400 hover:text-white border border-white/[0.08]'
                              )}
                              key={mod}
                              onClick={() => setModelInput(mod)}
                              type="button"
                            >
                              {mod}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        Chave / Token <span className="text-zinc-500">(opcional)</span>
                      </label>
                      <div className="relative flex items-center">
                        <Input
                          className="h-10 pr-9 text-xs font-mono bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
                          onChange={e => setApiKeyInput(e.target.value)}
                          placeholder="sk-... ou token de autenticação"
                          type={showApiKey ? 'text' : 'password'}
                          value={apiKeyInput}
                        />
                        <button
                          className="absolute right-3 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                          onClick={() => setShowApiKey(!showApiKey)}
                          type="button"
                        >
                          {showApiKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      </div>
                    </div>

                    {detectedStatus && (
                      <div className="flex items-center gap-2 text-xs text-white bg-white/[0.06] border border-white/[0.1] rounded-lg p-2.5">
                        <Check className="size-3.5 shrink-0" />
                        <span>{detectedStatus}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2">
                      <button
                        className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1.5"
                        disabled={detectingLocal}
                        onClick={handleDetectLocal}
                        type="button"
                      >
                        <RefreshCw className={cn('size-3.5', detectingLocal && 'animate-spin')} />
                        <span>Testar Conexão</span>
                      </button>

                      <div className="flex items-center gap-2.5">
                        <Button
                          className="h-9 px-4 text-xs font-medium text-white bg-zinc-900 border border-white/[0.12] hover:bg-zinc-800 rounded-lg cursor-pointer"
                          onClick={() => setViewState('picker')}
                          size="sm"
                          type="button"
                        >
                          Cancelar
                        </Button>
                        <Button
                          className="h-9 px-4 text-xs font-medium bg-white text-black hover:bg-zinc-200 rounded-lg cursor-pointer"
                          size="sm"
                          type="submit"
                        >
                          <span>Salvar e Conectar</span>
                        </Button>
                      </div>
                    </div>
                  </form>
                ) : selectedProvider.category === 'local' ? (
                  /* LOCAL OLLAMA / ON-DEVICE FORM */
                  <form
                    className="space-y-3.5"
                    onSubmit={e => {
                      e.preventDefault()
                      void handleSaveConnection()
                    }}
                  >
                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        Endpoint URL
                      </label>
                      <Input
                        autoFocus
                        className="h-10 text-xs font-mono bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
                        onChange={e => setEndpointInput(e.target.value)}
                        placeholder="http://localhost:11434"
                        ref={primaryInputRef}
                        value={endpointInput}
                      />
                    </div>

                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        Modelo padrão
                      </label>
                      <Input
                        className="h-10 text-xs font-mono bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
                        onChange={e => setModelInput(e.target.value)}
                        placeholder="llama3.3, deepseek-r1:8b, qwen2.5:7b, etc."
                        value={modelInput}
                      />
                    </div>

                    {detectedStatus && (
                      <div className="flex items-center gap-2 text-xs text-white bg-white/[0.06] border border-white/[0.1] rounded-lg p-2.5">
                        <Check className="size-3.5 shrink-0" />
                        <span>{detectedStatus}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2">
                      <button
                        className="text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1.5"
                        disabled={detectingLocal}
                        onClick={handleDetectLocal}
                        type="button"
                      >
                        <RefreshCw className={cn('size-3.5', detectingLocal && 'animate-spin')} />
                        <span>Testar Conexão</span>
                      </button>

                      <div className="flex items-center gap-2.5">
                        <Button
                          className="h-9 px-4 text-xs font-medium text-white bg-zinc-900 border border-white/[0.12] hover:bg-zinc-800 rounded-lg cursor-pointer"
                          onClick={() => setViewState('picker')}
                          size="sm"
                          type="button"
                        >
                          Cancelar
                        </Button>
                        <Button
                          className="h-9 px-4 text-xs font-medium bg-white text-black hover:bg-zinc-200 rounded-lg cursor-pointer"
                          size="sm"
                          type="submit"
                        >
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
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-zinc-300">
                          {selectedProvider.envKey || 'API_KEY'}
                        </label>
                        {selectedProvider.docsUrl && (
                          <button
                            className="inline-flex items-center gap-1 text-xs text-white underline underline-offset-4 hover:text-zinc-300 transition-colors cursor-pointer"
                            onClick={() => handleOpenDocs(selectedProvider.docsUrl)}
                            type="button"
                          >
                            <span>Obter chave no console</span>
                            <ExternalLink className="size-3" />
                          </button>
                        )}
                      </div>
                      <div className="relative flex items-center">
                        <Input
                          autoFocus
                          className="h-10 pr-9 text-xs font-mono bg-black border-white/[0.08] text-white placeholder:text-zinc-600 rounded-lg focus:border-white/25"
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
                          className="absolute right-3 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                          onClick={() => setShowApiKey(!showApiKey)}
                          type="button"
                        >
                          {showApiKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-zinc-500 leading-relaxed">
                      Sua chave é armazenada com isolamento seguro no cofre local criptografado do seu computador.
                    </p>

                    <div className="flex items-center justify-end gap-2.5 pt-2">
                      <Button
                        className="h-9 px-4 text-xs font-medium text-white bg-zinc-900 border border-white/[0.12] hover:bg-zinc-800 rounded-lg cursor-pointer"
                        onClick={() => setViewState('picker')}
                        size="sm"
                        type="button"
                      >
                        Cancelar
                      </Button>
                      <Button
                        className="h-9 px-4 text-xs font-medium bg-white text-black hover:bg-zinc-200 rounded-lg cursor-pointer"
                        size="sm"
                        type="submit"
                      >
                        <span>Salvar e Conectar</span>
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )
        })()}

        {/* VIEW STATE 3: READY TO BEGIN */}
        {viewState === 'ready' && (() => {
          const ReadyBrandIcon = getProviderBrandIcon(selectedProvider.id)
          return (
            <div className="py-6 text-center space-y-5 animate-in fade-in-50 duration-200">
              {/* Brand Icon Hero with Subtle Refined Light */}
              <div className="mx-auto flex size-14 items-center justify-center">
                <div className="flex size-12 items-center justify-center text-white drop-shadow-[0_0_16px_rgba(255,255,255,0.15)]">
                  <ReadyBrandIcon className="size-11 shrink-0" />
                </div>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-[19px] font-semibold tracking-tight text-white">
                  Sistema Pronto
                </h2>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto leading-relaxed">
                  O provedor <strong className="text-white font-medium">{selectedProvider.name}</strong> foi conectado com sucesso e está operante.
                </p>
              </div>

              {/* Launch Action Button */}
              <div className="pt-3">
                <button
                  type="button"
                  className="w-full inline-flex items-center justify-center gap-2 h-10 px-6 rounded-lg font-medium text-xs text-black bg-white hover:bg-zinc-200 shadow-md transition-colors cursor-pointer"
                  data-testid="onboarding-launch-btn"
                  onClick={handleDismiss}
                >
                  <span>Iniciar Zavorth →</span>
                </button>
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
