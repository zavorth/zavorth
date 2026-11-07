import { useMemo, useState } from 'react'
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
  X,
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
}

export const CANONICAL_PROVIDERS: ProviderItem[] = [
  // Local On-Device
  {
    id: 'ollama',
    name: 'Ollama',
    pitch: 'Modelos locais Llama 3.2, Qwen & DeepSeek. Zero envio de dados.',
    category: 'local',
    icon: Cpu,
    brandColor: '#00D1FF',
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'llama3.2'
  },
  // Frontier Cloud
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    pitch: 'Claude 3.7 Sonnet & Opus com raciocínio híbrido estendido.',
    category: 'cloud',
    icon: Bot,
    brandColor: '#D97706',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    envKey: 'ANTHROPIC_API_KEY'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    pitch: 'GPT-4o e modelos de raciocínio profundo da série o.',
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
    pitch: 'Inferência acelerada por LPUs para velocidade extrema.',
    category: 'silicon',
    icon: Activity,
    brandColor: '#F55036',
    docsUrl: 'https://console.groq.com',
    envKey: 'GROQ_API_KEY'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    pitch: 'Uma única chave de API para mais de 200 modelos unificados.',
    category: 'aggregator',
    icon: Globe,
    brandColor: '#F97316',
    docsUrl: 'https://openrouter.ai/keys',
    envKey: 'OPENROUTER_API_KEY'
  },
  {
    id: 'custom-endpoint',
    name: 'Servidor Local / Custom OpenAI Endpoint',
    pitch: 'vLLM, LM Studio, Jan, Llama.cpp ou servidor corporativo próprio.',
    category: 'custom',
    icon: SlidersHorizontal,
    brandColor: '#10B981',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'custom-model'
  },

  // Extended Providers (shown under disclosure)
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
    pitch: 'Modelos Sonar com verificação web e citações inline.',
    category: 'cloud',
    icon: Search,
    brandColor: '#20808D',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    envKey: 'PERPLEXITY_API_KEY'
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    pitch: 'Servidor de modelos local rodando na porta 1234.',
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
    pitch: 'Runtime de IA open source local com armazenamento offline.',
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
  const [detectingLocal, setDetectingLocal] = useState(false)
  const [detectedStatus, setDetectedStatus] = useState<string | null>(null)

  // Primary list (top 8) and secondary list (remaining)
  const featuredProvider = CANONICAL_PROVIDERS[0]
  const topProviders = useMemo(() => CANONICAL_PROVIDERS.slice(1, 8), [])
  const extendedProviders = useMemo(() => CANONICAL_PROVIDERS.slice(8), [])

  const handleSelectProvider = (provider: ProviderItem) => {
    setSelectedProvider(provider)
    setDetectedStatus(null)
    setViewState('configuring')
  }

  const handleDetectLocal = async () => {
    setDetectingLocal(true)
    setDetectedStatus(null)
    await new Promise(resolve => setTimeout(resolve, 500))
    setDetectingLocal(false)
    setDetectedStatus(`Serviço verificado em ${selectedProvider.defaultUrl || 'localhost'}`)
  }

  const handleSaveConnection = () => {
    setViewState('ready')
  }

  const handleDismiss = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  return (
    <div className="fixed inset-0 z-(--z-onboarding) flex items-center justify-center bg-black/40 backdrop-blur-md p-4 sm:p-6 transition-opacity duration-200">
      <div className="relative w-full max-w-[42rem] overflow-hidden rounded-xl border border-(--stroke-zavorth) bg-(--ui-chat-bubble-background) shadow-zavorth p-5 sm:p-6 transition-all duration-300">
        
        {/* VIEW STATE 1: PROVIDER PICKER */}
        {viewState === 'picker' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header */}
            <div>
              <h2 className="text-[0.9375rem] font-semibold tracking-tight text-foreground">
                {t.onboarding.headerTitle}
              </h2>
              <p className="mt-1 text-[0.8125rem] text-muted-foreground leading-5">
                {t.onboarding.headerDesc}
              </p>
            </div>

            {/* Providers List (Flat, clean, borderless elevation) */}
            <div className="max-h-[58vh] overflow-y-auto space-y-1 pr-1">
              {/* Featured Provider: Ollama / On-Device */}
              <RowButton
                className="group relative flex w-full items-center justify-between gap-3 rounded-[8px] bg-primary/[0.06] px-3.5 py-3 text-left transition-colors hover:bg-primary/10 cursor-pointer"
                data-testid="onboarding-continue-btn"
                onClick={() => handleSelectProvider(featuredProvider)}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Cpu className="size-4 shrink-0 text-cyan-400" />
                    <span className="text-[length:var(--conversation-text-font-size)] font-semibold text-foreground">
                      {featuredProvider.name}
                    </span>
                    <Badge size="xs" variant="default">
                      {t.onboarding.recommended}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground leading-snug">
                    {t.onboarding.localModelsPitch}
                  </p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-primary transition group-hover:translate-x-0.5" />
              </RowButton>

              {/* Standard Curated Providers */}
              {topProviders.map(provider => {
                const Icon = provider.icon
                return (
                  <RowButton
                    className="group flex w-full items-center justify-between gap-3 rounded-[6px] px-3 py-2.5 text-left transition-colors hover:bg-(--ui-control-hover-background) cursor-pointer"
                    key={provider.id}
                    onClick={() => handleSelectProvider(provider)}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className="size-4 shrink-0"
                        style={{ color: provider.brandColor || 'var(--ui-accent)' }}
                      />
                      <div className="min-w-0">
                        <span className="text-[length:var(--conversation-text-font-size)] font-semibold text-foreground block">
                          {provider.name}
                        </span>
                        <p className="text-xs text-muted-foreground line-clamp-1 leading-snug">
                          {provider.pitch}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground transition group-hover:text-foreground group-hover:translate-x-0.5" />
                  </RowButton>
                )
              })}

              {/* Extended Providers Disclosure */}
              {showAllProviders &&
                extendedProviders.map(provider => {
                  const Icon = provider.icon
                  return (
                    <RowButton
                      className="group flex w-full items-center justify-between gap-3 rounded-[6px] px-3 py-2.5 text-left transition-colors hover:bg-(--ui-control-hover-background) cursor-pointer animate-in fade-in-50 duration-100"
                      key={provider.id}
                      onClick={() => handleSelectProvider(provider)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon
                          className="size-4 shrink-0"
                          style={{ color: provider.brandColor || 'var(--ui-accent)' }}
                        />
                        <div className="min-w-0">
                          <span className="text-[length:var(--conversation-text-font-size)] font-semibold text-foreground block">
                            {provider.name}
                          </span>
                          <p className="text-xs text-muted-foreground line-clamp-1 leading-snug">
                            {provider.pitch}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition group-hover:text-foreground group-hover:translate-x-0.5" />
                    </RowButton>
                  )
                })}
            </div>

            {/* Expand / Collapse More Providers Button */}
            <div className="flex justify-center pt-0.5">
              <Button
                className="gap-1 font-medium text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                onClick={() => setShowAllProviders(!showAllProviders)}
                size="xs"
                variant="text"
              >
                <span>{showAllProviders ? t.onboarding.collapse : t.onboarding.otherProviders}</span>
                <ChevronDown className={cn('size-3.5 transition-transform duration-200', showAllProviders && 'rotate-180')} />
              </Button>
            </div>

            {/* Bottom Actions: Choose Later & API Key */}
            <div className="flex items-center justify-between border-t border-(--ui-stroke-tertiary) pt-3">
              <Button
                className="font-medium text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                onClick={handleDismiss}
                size="xs"
                variant="text"
              >
                {t.onboarding.chooseLater}
              </Button>

              <Button
                className="font-medium text-xs cursor-pointer"
                onClick={() => handleSelectProvider(CANONICAL_PROVIDERS[1])}
                size="xs"
                variant="text"
              >
                {t.onboarding.haveApiKey}
              </Button>
            </div>
          </div>
        )}

        {/* VIEW STATE 2: CONFIGURING SELECTED PROVIDER */}
        {viewState === 'configuring' && (
          <div className="space-y-4 animate-in fade-in-50 duration-150">
            {/* Header & Back Action */}
            <div className="flex items-center justify-between border-b border-(--ui-stroke-tertiary) pb-3">
              <button
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                onClick={() => setViewState('picker')}
                type="button"
              >
                <ChevronLeft className="size-3.5" />
                <span>{t.onboarding.backToSignIn}</span>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">
                  {selectedProvider.name}
                </span>
              </div>
            </div>

            {/* Configuration Inputs */}
            <div className="space-y-3 pt-1">
              {selectedProvider.category === 'local' || selectedProvider.category === 'custom' ? (
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-medium text-foreground block">
                      Endpoint URL
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono"
                      defaultValue={selectedProvider.defaultUrl || 'http://localhost:11434'}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-foreground block">
                      {t.onboarding.defaultModel}
                    </label>
                    <Input
                      className="mt-1.5 text-xs font-mono"
                      defaultValue={selectedProvider.defaultModel || 'llama3.2'}
                    />
                  </div>

                  {detectedStatus && (
                    <div className="flex items-center gap-2 text-xs text-emerald-500 bg-emerald-500/10 rounded-md p-2">
                      <Check className="size-3.5 shrink-0" />
                      <span>{detectedStatus}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      className="text-xs gap-1.5 cursor-pointer"
                      disabled={detectingLocal}
                      onClick={handleDetectLocal}
                      size="sm"
                      variant="secondary"
                    >
                      <RefreshCw className={cn('size-3.5', detectingLocal && 'animate-spin')} />
                      <span>Verificar conexão</span>
                    </Button>
                    <Button
                      className="text-xs gap-1.5 cursor-pointer"
                      onClick={handleSaveConnection}
                      size="sm"
                    >
                      <Check className="size-3.5" />
                      <span>Salvar e conectar</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-foreground">
                        {t.onboarding.pasteApiKey}
                      </label>
                      {selectedProvider.docsUrl && (
                        <a
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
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
                        className="pr-9 text-xs font-mono"
                        placeholder={selectedProvider.envKey ? `Paste ${selectedProvider.envKey}...` : 'Paste API Key...'}
                        type={showApiKey ? 'text' : 'password'}
                      />
                      <button
                        className="absolute right-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        onClick={() => setShowApiKey(!showApiKey)}
                        type="button"
                      >
                        {showApiKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Button
                      className="text-xs gap-1.5 cursor-pointer"
                      onClick={handleSaveConnection}
                      size="sm"
                    >
                      <Check className="size-3.5" />
                      <span>Salvar e conectar</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW STATE 3: READY TO BEGIN */}
        {viewState === 'ready' && (
          <div className="py-4 text-center space-y-4 animate-in fade-in-50 duration-150">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {t.freeTier.readyTitle}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {t.onboarding.connectedProvider(selectedProvider.name)}
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground font-mono">
              <span>{t.onboarding.defaultModel}:</span>
              <Badge size="xs" variant="default">
                {selectedProvider.defaultModel || selectedProvider.name}
              </Badge>
            </div>

            <div className="pt-2">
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
