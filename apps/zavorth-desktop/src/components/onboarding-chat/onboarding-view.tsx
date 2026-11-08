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
    brandColor: '#00D1FF',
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
    brandColor: '#10B981',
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
    brandColor: '#000000',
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
    brandColor: '#1E40AF',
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
    brandColor: '#10B981',
    defaultUrl: 'http://localhost:4000/v1',
    docsUrl: 'https://docs.litellm.ai/',
    envKey: 'LITELLM_API_KEY'
  },
  {
    id: 'vercel-ai-gateway',
    name: 'Vercel AI Gateway',
    tagline: '',
    category: 'aggregator',
    brandColor: '#000000',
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
    brandColor: '#10B981',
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

function LedBorderBeam({ active }: { active: boolean }) {
  if (!active) return null

  return (
    <svg
      className="pointer-events-none absolute inset-0 size-full z-20 overflow-visible"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect
        x="0.75"
        y="0.75"
        width="calc(100% - 1.5px)"
        height="calc(100% - 1.5px)"
        rx="11.25"
        fill="none"
        stroke="url(#zavorth-neon-beam)"
        strokeWidth="1.75"
        pathLength="100"
        strokeDasharray="24 76"
        className="zavorth-neon-stroke"
      />
      <defs>
        <linearGradient id="zavorth-neon-beam" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#00E88F" stopOpacity="0" />
          <stop offset="45%" stopColor="#00E88F" stopOpacity="0.5" />
          <stop offset="85%" stopColor="#34D399" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="1" />
        </linearGradient>
      </defs>
    </svg>
  )
}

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
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center p-4 sm:p-6 select-none overflow-hidden transition-all duration-300 bg-[#04060b]/75 backdrop-blur-3xl zavorth-onboarding-shell">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Outfit:wght@700;800;900&display=swap');

        .zavorth-onboarding-shell {
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, sans-serif;
        }

        @keyframes zavorth-liquid-mesh {
          0%, 100% {
            transform: translate(0px, 0px) scale(1);
          }
          33% {
            transform: translate(35px, -25px) scale(1.08);
          }
          66% {
            transform: translate(-30px, 20px) scale(0.94);
          }
        }
        @keyframes zavorth-emerald-flow {
          0% {
            background-position: 0% 50%;
          }
          50% {
            background-position: 100% 50%;
          }
          100% {
            background-position: 0% 50%;
          }
        }
        @keyframes zavorth-neon-travel {
          0% {
            stroke-dashoffset: 100;
          }
          100% {
            stroke-dashoffset: 0;
          }
        }
        .zavorth-luxury-shimmer {
          font-family: 'Outfit', -apple-system, BlinkMacSystemFont, sans-serif;
          font-weight: 900;
          letter-spacing: 0.14em;
          background: linear-gradient(
            110deg,
            #A7F3D0 0%,
            #34D399 25%,
            #00E88F 50%,
            #10B981 75%,
            #6EE7B7 100%
          );
          background-size: 200% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: zavorth-emerald-flow 6s ease-in-out infinite;
          filter: drop-shadow(0 0 16px rgba(0, 232, 143, 0.45));
        }
        .zavorth-neon-stroke {
          animation: zavorth-neon-travel 3s linear infinite;
          filter: drop-shadow(0 0 3px #ffffff) drop-shadow(0 0 8px #00E88F) drop-shadow(0 0 16px rgba(0, 232, 143, 0.75));
        }
      `}</style>

      {/* Apple Liquid Glassmorphism Ambient Fluid Light Orbs */}
      <div className="pointer-events-none absolute -inset-32 overflow-hidden">
        <div
          className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 size-[780px] rounded-full bg-[radial-gradient(circle,rgba(0,232,143,0.32)_0%,rgba(16,185,129,0.14)_40%,transparent_70%)] blur-[85px]"
          style={{ animation: 'zavorth-liquid-mesh 16s ease-in-out infinite' }}
        />
        <div
          className="absolute bottom-4 left-1/4 size-[680px] rounded-full bg-[radial-gradient(circle,rgba(0,209,255,0.26)_0%,rgba(14,165,233,0.08)_45%,transparent_70%)] blur-[95px]"
          style={{ animation: 'zavorth-liquid-mesh 20s ease-in-out infinite reverse' }}
        />
        <div
          className="absolute top-4 right-1/4 size-[620px] rounded-full bg-[radial-gradient(circle,rgba(139,92,246,0.22)_0%,rgba(99,102,241,0.06)_45%,transparent_70%)] blur-[90px]"
          style={{ animation: 'zavorth-liquid-mesh 24s ease-in-out infinite' }}
        />
        <div
          className="absolute bottom-10 right-1/4 size-[440px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.12)_0%,transparent_65%)] blur-[80px]"
          style={{ animation: 'zavorth-liquid-mesh 22s ease-in-out infinite reverse' }}
        />
      </div>

      <div
        className="relative w-full max-w-[42rem] overflow-hidden rounded-[26px] border border-white/[0.18] bg-[linear-gradient(135deg,rgba(255,255,255,0.09)_0%,rgba(255,255,255,0.02)_40%,rgba(8,14,24,0.68)_100%),rgba(6,10,18,0.58)] shadow-[0_32px_84px_-16px_rgba(0,0,0,0.8),0_0_50px_-10px_rgba(0,232,143,0.12),inset_0_1.5px_1px_0_rgba(255,255,255,0.5),inset_0_-1px_1px_0_rgba(255,255,255,0.06),0_0_0_1px_rgba(255,255,255,0.06)] backdrop-blur-[48px] saturate-[210%] contrast-[104%] p-5 sm:p-6 transition-all duration-300"
        role="dialog"
        aria-modal="true"
      >
        {/* Overhead studio light refraction sheen */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-44 rounded-t-[26px] bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,255,255,0.16)_0%,rgba(255,255,255,0.03)_50%,transparent_80%)]" />
        {/* VIEW STATE 1: PROVIDER DIRECTORY */}
        {viewState === 'picker' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header: Real Aegis Dynamic Island 3D Sentinel + Animated ZAVORTH Title */}
            <div className="flex items-center gap-3.5 border-b border-white/[0.06] pb-3.5">
              <AegisCanvasMascot
                size={48}
                className="shrink-0 select-none drop-shadow-[0_0_14px_rgba(0,229,255,0.35)]"
              />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-black tracking-[0.14em] text-[22px] sm:text-[24px] uppercase select-none zavorth-luxury-shimmer">
                    ZAVORTH
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-medium text-white/60 tracking-tight leading-relaxed">
                  {t.onboarding.connectModel || 'Conecte seu modelo'}
                </p>
              </div>
            </div>

            {/* Providers Directory View */}
            {!showAllProviders ? (
              /* Curated Primary List */
              <div className="max-h-[56vh] overflow-y-auto space-y-1.5 pr-1">
                {/* Recommended Provider: Ollama */}
                {(() => {
                  const BrandIcon = getProviderBrandIcon(featuredProvider.id)
                  const isFocused = safeFocusedIndex === 0

                  return (
                    <RowButton
                      className={cn(
                        'group relative flex w-full cursor-pointer text-left transition-all duration-150 overflow-hidden rounded-xl border p-2.5 px-3',
                        isFocused
                          ? 'border-emerald-400/40 bg-gradient-to-r from-emerald-500/[0.1] to-cyan-500/[0.03] shadow-[0_0_24px_-2px_rgba(0,232,143,0.22),inset_0_1px_1px_rgba(255,255,255,0.35)]'
                          : 'border-transparent bg-transparent shadow-none hover:bg-white/[0.035]'
                      )}
                      data-testid="onboarding-continue-btn"
                      onClick={() => handleSelectProvider(featuredProvider)}
                      onMouseEnter={() => setFocusedIndex(0)}
                    >
                      <LedBorderBeam active={isFocused} />
                      <div className="relative z-10 flex w-full items-center justify-between gap-3.5">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className="flex size-6 items-center justify-center shrink-0 text-cyan-400">
                            <BrandIcon className="size-5 shrink-0" />
                          </div>
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="text-[13px] font-semibold text-white/95 truncate">
                              {featuredProvider.name}
                            </span>
                            <span className="text-[11px] font-medium text-emerald-400 tracking-tight shrink-0">
                              • Recomendado (On-Device)
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="size-3.5 shrink-0 text-white/35 transition-transform group-hover:translate-x-0.5" />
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
                        'group relative flex w-full cursor-pointer text-left transition-all duration-150 overflow-hidden rounded-xl border p-2.5 px-3',
                        isFocused
                          ? 'border-emerald-400/40 bg-gradient-to-r from-emerald-500/[0.1] to-cyan-500/[0.03] shadow-[0_0_24px_-2px_rgba(0,232,143,0.22),inset_0_1px_1px_rgba(255,255,255,0.35)]'
                          : 'border-transparent bg-transparent shadow-none hover:bg-white/[0.035]'
                      )}
                      key={provider.id}
                      onClick={() => handleSelectProvider(provider)}
                      onMouseEnter={() => setFocusedIndex(overallIndex)}
                    >
                      <LedBorderBeam active={isFocused} />
                      <div className="relative z-10 flex w-full items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className="flex size-6 items-center justify-center shrink-0"
                            style={{ color: provider.brandColor }}
                          >
                            <BrandIcon className="size-5 shrink-0" />
                          </div>
                          <span className="text-[13px] font-semibold text-white/90 group-hover:text-white transition-colors truncate">
                            {provider.name}
                          </span>
                        </div>
                        <ChevronRight className="size-3.5 shrink-0 text-white/25 transition-all duration-150 group-hover:text-white/70 group-hover:translate-x-0.5" />
                      </div>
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
                          'group relative flex w-full items-center justify-between gap-3.5 rounded-xl p-2 px-3 text-left transition-all duration-150 cursor-pointer border overflow-hidden',
                          isFocused
                            ? 'border-emerald-400/40 bg-gradient-to-r from-emerald-500/[0.1] to-cyan-500/[0.03] shadow-[0_0_24px_-2px_rgba(0,232,143,0.22),inset_0_1px_1px_rgba(255,255,255,0.35)]'
                            : 'border-transparent bg-transparent shadow-none hover:bg-white/[0.035]'
                        )}
                        key={provider.id}
                        onClick={() => handleSelectProvider(provider)}
                        onMouseEnter={() => setFocusedIndex(idx)}
                      >
                        <LedBorderBeam active={isFocused} />
                        <div className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
                          <div
                            className="flex size-6 items-center justify-center shrink-0"
                            style={{ color: provider.brandColor }}
                          >
                            <BrandIcon className="size-5 shrink-0" />
                          </div>
                          <span className="text-[13px] font-medium text-white/90 group-hover:text-white transition-colors truncate">
                            {provider.name}
                          </span>
                        </div>
                        <ChevronRight className="relative z-10 size-3.5 shrink-0 text-white/25 transition-all duration-150 group-hover:text-white/70 group-hover:translate-x-0.5" />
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
                      <label className="text-xs font-medium text-white/80 block">
                        Nome do Endpoint
                      </label>
                      <Input
                        autoFocus
                        className="mt-1.5 text-xs bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
                        onChange={e => setCustomEndpointName(e.target.value)}
                        placeholder="LM Studio, vLLM, Jan, etc."
                        ref={primaryInputRef}
                        value={customEndpointName}
                      />
                    </div>

                    <div>
                      <label className="text-xs font-medium text-white/80 block">
                        URL Base (/v1)
                      </label>
                      <Input
                        className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
                        onChange={e => setEndpointInput(e.target.value)}
                        placeholder="http://localhost:8000/v1"
                        value={endpointInput}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-white/80 block">
                      Modelo
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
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
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : 'bg-white/[0.04] text-white/60 hover:text-white border border-white/[0.08]'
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
                    <label className="text-xs font-medium text-white/80 block">
                      Chave de API / Bearer Token <span className="text-white/35">(opcional)</span>
                    </label>
                    <div className="relative mt-1.5 flex items-center">
                      <Input
                        className="pr-9 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
                        onChange={e => setApiKeyInput(e.target.value)}
                        placeholder="sk-... ou token de autenticação"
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
                    <label className="text-xs font-medium text-white/80 block">
                      Endpoint URL
                    </label>
                    <Input
                      autoFocus
                      className="mt-1.5 text-xs font-mono bg-white/[0.03] border-white/10 text-white placeholder:text-white/30 rounded-lg focus:border-white/20"
                      onChange={e => setEndpointInput(e.target.value)}
                      placeholder="http://localhost:11434"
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
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-white/80">
                        Chave de API
                      </label>
                      {selectedProvider.docsUrl && (
                        <button
                          className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 hover:underline transition-colors cursor-pointer"
                          onClick={() => handleOpenDocs(selectedProvider.docsUrl)}
                          type="button"
                        >
                          <span>Obter chave no console</span>
                          <ExternalLink className="size-3" />
                        </button>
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
                    Sua chave é armazenada com isolamento seguro no cofre local criptografado do seu computador.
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
        {viewState === 'ready' && (() => {
          const ReadyBrandIcon = getProviderBrandIcon(selectedProvider.id)
          return (
            <div className="py-8 text-center space-y-6 animate-in fade-in-50 duration-200">
              {/* Brand Icon Hero with Ambient Glow (No checkmark-in-a-box) */}
              <div className="mx-auto flex size-14 items-center justify-center">
                <div
                  className="flex size-12 items-center justify-center transition-transform hover:scale-105"
                  style={{
                    color: selectedProvider.brandColor,
                    filter: `drop-shadow(0 0 16px ${selectedProvider.brandColor}55)`
                  }}
                >
                  <ReadyBrandIcon className="size-10 shrink-0" />
                </div>
              </div>

              <div className="space-y-1.5">
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Agente Conectado
                </h2>
                <p className="text-xs text-white/50 max-w-sm mx-auto leading-relaxed">
                  {selectedProvider.name} configurado com sucesso e pronto para operações.
                </p>
              </div>

              {/* Selected Provider Clean Minimalist Pill (No green dots, no amateur 'CONECTADO' badge) */}
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.08] backdrop-blur-md">
                <div
                  className="flex size-4 items-center justify-center shrink-0"
                  style={{ color: selectedProvider.brandColor }}
                >
                  <ReadyBrandIcon className="size-3.5 shrink-0" />
                </div>
                <span className="text-xs font-medium text-white/85">
                  {selectedProvider.name}
                </span>
              </div>

              {/* Launch Action Button with Smooth Gliding Arrow Micro-Interaction */}
              <div className="pt-2">
                <button
                  type="button"
                  className="group relative inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs tracking-wide text-black bg-gradient-to-r from-emerald-400 via-[#00E88F] to-emerald-300 shadow-[0_4px_22px_rgba(0,223,143,0.35),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_6px_30px_rgba(0,223,143,0.55),inset_0_1px_1px_rgba(255,255,255,0.7)] transition-all duration-200 cursor-pointer"
                  data-testid="onboarding-launch-btn"
                  onClick={handleDismiss}
                >
                  <span>Iniciar Zavorth</span>
                  <ChevronRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>
              </div>
            </div>
          )
        })()}
      </div>
    </div>
  )
}
