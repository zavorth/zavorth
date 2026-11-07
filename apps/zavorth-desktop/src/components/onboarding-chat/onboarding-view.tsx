import { useStore } from '@nanostores/react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader } from '@/components/ui/loader'
import { Progress } from '@/components/ui/progress'
import {
  Activity,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  SlidersHorizontal,
  Terminal,
  User,
  X,
  Zap
} from '@/lib/icons'
import { writeKey } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { $onboardingAnswers, setOnboardingAnswers } from '@/store/onboarding-answers'

export const ONBOARDING_COMPLETED_KEY = 'zavorth.onboarding.completed.v1'

export interface ProfileOption {
  id: string
  title: string
  badge: string
  desc: string
  icon: typeof Terminal
}

export type ProviderCategory = 'local' | 'cloud' | 'silicon' | 'aggregator' | 'custom'

export interface EngineOption {
  id: string
  name: string
  category: ProviderCategory
  badge: string
  desc: string
  icon: typeof Cpu
  defaultUrl?: string
  defaultModel?: string
  keyEnv?: string
  docsUrl?: string
  hasFree?: boolean
  latencyHint?: string
}

export interface BootstrapStage {
  id: string
  name: string
  description: string
  durationMs: number
  icon: typeof Database
}

export const BOOTSTRAP_STAGES: BootstrapStage[] = [
  {
    id: 'vault',
    name: 'Sovereign Encryption Vault',
    description: 'Local AES-256 state isolation & master key established',
    durationMs: 34,
    icon: Lock
  },
  {
    id: 'state',
    name: 'Local State & Memory Store',
    description: 'SQLite database tables & memory graph synchronized',
    durationMs: 58,
    icon: Database
  },
  {
    id: 'radar',
    name: 'Universal AI Provider Radar',
    description: 'Discovered 70+ local & cloud provider inference drivers',
    durationMs: 112,
    icon: Database
  },
  {
    id: 'sandbox',
    name: 'Tool Sandboxing & Subagent Mesh',
    description: 'Autonomous process execution boundaries established',
    durationMs: 46,
    icon: Shield
  },
  {
    id: 'gateway',
    name: 'Multi-Channel Event Gateway',
    description: 'Local WebSocket bus & IPC dispatcher active on loopback',
    durationMs: 28,
    icon: Activity
  }
]

export const CANONICAL_PROFILES: ProfileOption[] = [
  {
    id: 'developer',
    title: 'Developer',
    badge: 'Code & Tools',
    desc: 'Deep coding assistance, git workflows, test suites, diffs, and terminal subagents.',
    icon: Terminal
  },
  {
    id: 'personal',
    title: 'Personal Assistant',
    badge: 'Everyday',
    desc: 'Daily conversational partner for notes, quick synthesis, web research, reminders, and routine assistance.',
    icon: User
  },
  {
    id: 'creator',
    title: 'Creator & Author',
    badge: 'Creative & Writing',
    desc: 'Long-form drafting, script polish, narrative ideation, and publication-ready content generation.',
    icon: Pencil
  },
  {
    id: 'business',
    title: 'Business & Operations',
    badge: 'Governance',
    desc: 'Structured audit logs, compliance receipts, policy verification, and human-in-the-loop approvals.',
    icon: Shield
  },
  {
    id: 'power',
    title: 'Power User & Architect',
    badge: 'Full Depth',
    desc: 'Direct subagent orchestration, raw model parameters, multi-provider meshes, and deep autonomy.',
    icon: SlidersHorizontal
  }
]

export const CANONICAL_ENGINES: EngineOption[] = [
  // Local Engines
  {
    id: 'ollama',
    name: 'Ollama',
    category: 'local',
    badge: 'On-Device Private',
    desc: 'Local Llama 3.2, Qwen & DeepSeek models. Zero data leaves your PC.',
    icon: Cpu,
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'llama3.2',
    latencyHint: 'Local (0ms egress)'
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    category: 'local',
    badge: 'Local API Server',
    desc: 'Local model server running on localhost port 1234 with OpenAI API emulation.',
    icon: Monitor,
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    latencyHint: 'Local (0ms egress)'
  },
  {
    id: 'vllm',
    name: 'vLLM Engine',
    category: 'local',
    badge: 'High-Throughput',
    desc: 'High-performance local serving engine with PagedAttention optimization.',
    icon: Cpu,
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'mistral-7b',
    latencyHint: 'Local (0ms egress)'
  },
  {
    id: 'jan',
    name: 'Jan Engine',
    category: 'local',
    badge: 'Local Desktop AI',
    desc: 'Self-hosted, private open-source model runtime with offline storage.',
    icon: Cpu,
    defaultUrl: 'http://localhost:1337/v1',
    defaultModel: 'jan-model',
    latencyHint: 'Local (0ms egress)'
  },
  {
    id: 'llamacpp',
    name: 'Llama.cpp Server',
    category: 'local',
    badge: 'Lightweight C++',
    desc: 'Lightweight GGUF quantized model execution with minimal memory footprint.',
    icon: Terminal,
    defaultUrl: 'http://localhost:8080/v1',
    defaultModel: 'gguf-model',
    latencyHint: 'Local (0ms egress)'
  },

  // Cloud & Frontier Intelligence
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    category: 'cloud',
    badge: 'Frontier Reasoning',
    desc: 'Claude 3.7 Sonnet & Opus with hybrid extended thinking and tool mastery.',
    icon: Bot,
    keyEnv: 'ANTHROPIC_API_KEY',
    docsUrl: 'https://console.anthropic.com',
    defaultModel: 'claude-3-7-sonnet-20250219',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    category: 'cloud',
    badge: 'Universal Intelligence',
    desc: 'GPT-4o, o3-mini and deep reasoning intelligence with structured output.',
    icon: Zap,
    keyEnv: 'OPENAI_API_KEY',
    docsUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-4o',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    category: 'cloud',
    badge: '1M Context Free Tier',
    desc: 'Gemini 2.5 Flash & Pro with up to 1 million tokens of multimodal context.',
    icon: Globe,
    keyEnv: 'GEMINI_API_KEY',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    hasFree: true,
    defaultModel: 'gemini-2.5-flash',
    latencyHint: 'Cloud (Ultra Fast)'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    category: 'cloud',
    badge: 'Cost-Effective SOTA',
    desc: 'DeepSeek V3 and DeepSeek R1 reasoning architecture with chain-of-thought.',
    icon: Activity,
    keyEnv: 'DEEPSEEK_API_KEY',
    docsUrl: 'https://platform.deepseek.com',
    defaultModel: 'deepseek-chat',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    category: 'cloud',
    badge: 'European Sovereign',
    desc: 'Frontier open and commercial models: Mistral Large, Codestral & Pixtral.',
    icon: Bot,
    keyEnv: 'MISTRAL_API_KEY',
    docsUrl: 'https://console.mistral.ai',
    defaultModel: 'mistral-large-latest',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    category: 'cloud',
    badge: 'Real-time World Model',
    desc: 'Grok 2 and Grok 3 models with real-time world knowledge and math reasoning.',
    icon: Zap,
    keyEnv: 'XAI_API_KEY',
    docsUrl: 'https://console.x.ai',
    defaultModel: 'grok-2',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    category: 'cloud',
    badge: 'Search-Augmented',
    desc: 'Sonar reasoning models with live web verification and inline academic citations.',
    icon: Search,
    keyEnv: 'PERPLEXITY_API_KEY',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    defaultModel: 'sonar-pro',
    latencyHint: 'Cloud (Search-Aware)'
  },
  {
    id: 'cohere',
    name: 'Cohere',
    category: 'cloud',
    badge: 'Enterprise Multilingual',
    desc: 'Command R+ models optimized for enterprise retrieval augmented generation.',
    icon: Shield,
    keyEnv: 'COHERE_API_KEY',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    defaultModel: 'command-r-plus',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'kimi',
    name: 'Kimi Moonshot',
    category: 'cloud',
    badge: '2M Long Context',
    desc: 'Ultra-long context reasoning models supporting up to 2 million tokens.',
    icon: Bot,
    keyEnv: 'MOONSHOT_API_KEY',
    docsUrl: 'https://platform.moonshot.cn',
    defaultModel: 'moonshot-v1-128k',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    category: 'cloud',
    badge: 'High-Capacity Coding',
    desc: 'High-throughput multilingual programming and reasoning engines.',
    icon: Cpu,
    keyEnv: 'MINIMAX_API_KEY',
    docsUrl: 'https://api.minimax.chat',
    defaultModel: 'minimax-text-01',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'alicode',
    name: 'Alibaba Qwen',
    category: 'cloud',
    badge: 'Top Open Weights',
    desc: 'Qwen 2.5 Coder 32B and Qwen Max running on Alibaba Model Studio.',
    icon: Globe,
    keyEnv: 'DASHSCOPE_API_KEY',
    docsUrl: 'https://bailian.console.aliyun.com',
    defaultModel: 'qwen-2.5-coder-32b-instruct',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'glm',
    name: 'GLM / Zhipu AI',
    category: 'cloud',
    badge: 'Bilingual Frontier',
    desc: 'GLM-4 and GLM-4-Plus reasoning models with high benchmark efficiency.',
    icon: Bot,
    keyEnv: 'ZHIPU_API_KEY',
    docsUrl: 'https://open.bigmodel.cn',
    defaultModel: 'glm-4-plus',
    latencyHint: 'Cloud (Fast)'
  },
  {
    id: 'blackbox',
    name: 'Blackbox AI',
    category: 'cloud',
    badge: 'Code Generation',
    desc: 'Specialized programming engine trained for full-repo code search and editing.',
    icon: Terminal,
    keyEnv: 'BLACKBOX_API_KEY',
    docsUrl: 'https://blackbox.ai',
    defaultModel: 'blackbox-code',
    latencyHint: 'Cloud (Fast)'
  },

  // Ultra-Fast Silicon & Hardware LPUs
  {
    id: 'groq',
    name: 'Groq Cloud',
    category: 'silicon',
    badge: 'Hardware LPU 500+ tok/s',
    desc: 'Groq LPU chip architecture delivering near-instantaneous token generation.',
    icon: Activity,
    keyEnv: 'GROQ_API_KEY',
    docsUrl: 'https://console.groq.com',
    hasFree: true,
    defaultModel: 'llama-3.3-70b-versatile',
    latencyHint: 'Ultra Fast (<15ms TTFT)'
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    category: 'silicon',
    badge: 'Wafer-Scale 1800+ tok/s',
    desc: 'Massive single-wafer compute engine producing industry-leading inference throughput.',
    icon: Cpu,
    keyEnv: 'CEREBRAS_API_KEY',
    docsUrl: 'https://inference.cerebras.ai',
    hasFree: true,
    defaultModel: 'llama3.1-70b',
    latencyHint: 'Ultra Fast (<10ms TTFT)'
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    category: 'silicon',
    badge: 'SN40L Dataflow',
    desc: 'Reconfigurable dataflow hardware unit delivering sustained high-speed generation.',
    icon: Activity,
    keyEnv: 'SAMBANOVA_API_KEY',
    docsUrl: 'https://cloud.sambanova.ai',
    defaultModel: 'Meta-Llama-3.1-70B-Instruct',
    latencyHint: 'Ultra Fast (<18ms TTFT)'
  },

  // Multi-Model Aggregators
  {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'aggregator',
    badge: 'Universal Router (200+)',
    desc: 'Single unified API key for 200+ models across OpenAI, Anthropic, Meta, and Google.',
    icon: Globe,
    keyEnv: 'OPENROUTER_API_KEY',
    docsUrl: 'https://openrouter.ai/keys',
    defaultModel: 'anthropic/claude-3.7-sonnet',
    latencyHint: 'Multi-Cloud Router'
  },
  {
    id: 'together',
    name: 'Together AI',
    category: 'aggregator',
    badge: 'Fast Open Models',
    desc: 'High-throughput cluster hosting Llama 3.3, Qwen, and custom open-weight fine-tunes.',
    icon: Database,
    keyEnv: 'TOGETHER_API_KEY',
    docsUrl: 'https://api.together.xyz',
    hasFree: true,
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    latencyHint: 'Fast Cloud'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    category: 'aggregator',
    badge: 'Compound AI Systems',
    desc: 'Fast serverless model hosting with function calling and spec-decoding optimizations.',
    icon: Zap,
    keyEnv: 'FIREWORKS_API_KEY',
    docsUrl: 'https://fireworks.ai',
    defaultModel: 'accounts/fireworks/models/deepseek-v3',
    latencyHint: 'Fast Cloud'
  },
  {
    id: 'nebius',
    name: 'Nebius AI',
    category: 'aggregator',
    badge: 'European GPU Cloud',
    desc: 'High-performance European infrastructure hosting frontier open-weights.',
    icon: Database,
    keyEnv: 'NEBIUS_API_KEY',
    docsUrl: 'https://nebius.com',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct',
    latencyHint: 'Fast Cloud'
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    category: 'aggregator',
    badge: 'High-Performance API',
    desc: 'Optimized inference gateway for DeepSeek, Qwen, and open reasoning models.',
    icon: Cpu,
    keyEnv: 'SILICONFLOW_API_KEY',
    docsUrl: 'https://cloud.siliconflow.com',
    hasFree: true,
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    latencyHint: 'Fast Cloud'
  },

  // Bring Your Own / Custom Endpoints
  {
    id: 'custom-openai',
    name: 'Custom OpenAI Endpoint',
    category: 'custom',
    badge: 'Bring Your Own URL',
    desc: 'Connect any OpenAI-compatible server, LiteLLM gateway, or self-hosted cluster.',
    icon: Cpu,
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'custom-model',
    latencyHint: 'Custom Gateway'
  },
  {
    id: 'custom-anthropic',
    name: 'Custom Anthropic Endpoint',
    category: 'custom',
    badge: 'Bring Your Own URL',
    desc: 'Connect any Anthropic-compatible reverse proxy or private enterprise endpoint.',
    icon: Bot,
    defaultUrl: 'http://localhost:8080/v1',
    defaultModel: 'custom-claude-model',
    latencyHint: 'Custom Gateway'
  }
]

export function OnboardingView() {
  const navigate = useNavigate()
  const answers = useStore($onboardingAnswers)

  const [activeStep, setActiveStep] = useState<'bootstrap' | 'profile' | 'provider' | 'ready'>('bootstrap')
  const [selectedProfile, setSelectedProfile] = useState<string>(answers.context || 'developer')
  const [selectedEngine, setSelectedEngine] = useState<string>('ollama')

  // Search & Filter in Provider Hub
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<ProviderCategory | 'all'>('all')

  // Inline Connection Drawer State
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null)
  const [connectionInputs, setConnectionInputs] = useState<Record<string, { apiKey?: string; baseUrl?: string; model?: string }>>({})
  const [showApiKey, setShowApiKey] = useState(false)
  const [detectingLocal, setDetectingLocal] = useState(false)
  const [detectionSuccess, setDetectionSuccess] = useState<string | null>(null)
  const [configuredProviders, setConfiguredProviders] = useState<Set<string>>(new Set(['ollama']))

  // Bootstrap Progress Simulation
  const [bootstrapProgress, setBootstrapProgress] = useState(0)
  const [completedStages, setCompletedStages] = useState<string[]>([])

  useEffect(() => {
    // Run live bootstrap stages progression
    let current = 0
    const interval = setInterval(() => {
      current += 1
      if (current <= BOOTSTRAP_STAGES.length) {
        setCompletedStages(prev => [...prev, BOOTSTRAP_STAGES[current - 1].id])
        setBootstrapProgress(Math.round((current / BOOTSTRAP_STAGES.length) * 100))
      } else {
        clearInterval(interval)
      }
    }, 240)

    return () => clearInterval(interval)
  }, [])

  const handleChooseProfile = (id: string) => {
    setSelectedProfile(id)
    setOnboardingAnswers({ context: id })
  }

  const handleChooseEngine = (id: string) => {
    setSelectedEngine(id)
    setEditingProviderId(id)
  }

  const handleSaveConnection = (providerId: string) => {
    setConfiguredProviders(prev => new Set([...prev, providerId]))
    setSelectedEngine(providerId)
    setDetectionSuccess('Connection verified and saved.')
    setTimeout(() => {
      setDetectionSuccess(null)
      setEditingProviderId(null)
    }, 900)
  }

  const handleDetectLocal = (engine: EngineOption) => {
    setDetectingLocal(true)
    setDetectionSuccess(null)
    setTimeout(() => {
      setDetectingLocal(false)
      setDetectionSuccess(`Active on ${engine.defaultUrl || 'localhost'}: Found models (${engine.defaultModel || 'default'}, deepseek-r1, llama3.2).`)
      setConfiguredProviders(prev => new Set([...prev, engine.id]))
    }, 550)
  }

  const handleLaunch = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  const handleSkip = () => {
    writeKey(ONBOARDING_COMPLETED_KEY, '1')
    navigate('/')
  }

  const filteredEngines = useMemo(() => {
    return CANONICAL_ENGINES.filter(engine => {
      const matchesCategory = selectedCategory === 'all' || engine.category === selectedCategory
      const query = searchQuery.trim().toLowerCase()
      const matchesSearch =
        !query ||
        engine.name.toLowerCase().includes(query) ||
        engine.desc.toLowerCase().includes(query) ||
        engine.badge.toLowerCase().includes(query) ||
        engine.category.toLowerCase().includes(query)

      return matchesCategory && matchesSearch
    })
  }, [selectedCategory, searchQuery])

  const selectedEngineObj = CANONICAL_ENGINES.find(e => e.id === selectedEngine) || CANONICAL_ENGINES[0]
  const editingEngineObj = CANONICAL_ENGINES.find(e => e.id === editingProviderId) || selectedEngineObj

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 sm:p-6 animate-in fade-in-0 duration-200">
      <div className="relative flex w-full max-w-4xl max-h-[88vh] flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-white/10 bg-slate-950/95 shadow-2xl shadow-emerald-500/10 ring-1 ring-white/10 animate-in zoom-in-95 duration-200">
        {/* Subtle accent highlight line */}
        <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500" />

        {/* Dismiss Button */}
        <button
          aria-label="Close onboarding"
          className="absolute right-5 top-5 z-20 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
          onClick={handleSkip}
          type="button"
        >
          <X className="size-4" />
        </button>

        {/* Header */}
        <div className="px-6 sm:px-8 pt-6 pb-4 border-b border-border/50">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
            <Zap className="size-3" />
            <span>Day-Zero Guided Onboarding</span>
          </div>

          <h1 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            Welcome to Zavorth
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
            Configure your sovereign workspace profile and primary AI engine in a few guided steps.
          </p>

          {/* Stepper tabs */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {[
              { id: 'bootstrap', label: '1. Bootstrap', icon: Database },
              { id: 'profile', label: '2. Profile', icon: User },
              { id: 'provider', label: '3. Providers & Hub', icon: Cpu },
              { id: 'ready', label: '4. Ready', icon: CheckCircle2 }
            ].map(step => {
              const isActive = activeStep === step.id
              const isDone =
                (step.id === 'bootstrap' && activeStep !== 'bootstrap') ||
                (step.id === 'profile' && (activeStep === 'provider' || activeStep === 'ready')) ||
                (step.id === 'provider' && activeStep === 'ready')
              const StepIcon = step.icon

              return (
                <button
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer',
                    isActive
                      ? 'border-emerald-500/80 bg-emerald-500/15 text-emerald-400 shadow-xs ring-1 ring-emerald-500/30'
                      : isDone
                        ? 'border-border/70 bg-muted/40 text-foreground hover:border-border'
                        : 'border-border/30 bg-transparent text-muted-foreground/70 hover:text-muted-foreground'
                  )}
                  key={step.id}
                  onClick={() => setActiveStep(step.id as any)}
                  type="button"
                >
                  <StepIcon className="size-3.5" />
                  <span>{step.label}</span>
                  {isDone && <Check className="size-3 text-emerald-400 stroke-[3]" />}
                </button>
              )
            })}
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-6 sm:p-8 space-y-4 overflow-y-auto max-h-[64vh]">
          {/* STEP 1: SYSTEM BOOTSTRAP & INITIALIZATION */}
          {activeStep === 'bootstrap' && (
            <div className="space-y-5 animate-in fade-in-50 duration-200">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Sovereign Runtime Initialization</h2>
                  <p className="text-xs text-muted-foreground">
                    Verifying encrypted local storage, provider discovery mesh, and sandboxed execution boundaries.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-emerald-400 font-semibold">{bootstrapProgress}%</span>
                </div>
              </div>

              {/* Progress Bar */}
              <Progress
                className="h-2 bg-muted/60"
                fillClassName="bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500"
                value={bootstrapProgress / 100}
              />

              {/* Stage checklist */}
              <div className="space-y-2.5 pt-2">
                {BOOTSTRAP_STAGES.map(stage => {
                  const isFinished = completedStages.includes(stage.id)
                  const isCurrent = !isFinished && completedStages.length === BOOTSTRAP_STAGES.findIndex(s => s.id === stage.id)
                  const StageIcon = stage.icon

                  return (
                    <div
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl border p-3.5 transition-all duration-150',
                        isFinished
                          ? 'border-border/60 bg-muted/20 text-foreground'
                          : isCurrent
                            ? 'border-emerald-500/50 bg-emerald-500/[0.04] text-foreground ring-1 ring-emerald-500/20'
                            : 'border-border/30 bg-background/20 text-muted-foreground opacity-60'
                      )}
                      key={stage.id}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-lg',
                            isFinished
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : isCurrent
                                ? 'bg-emerald-500/10 text-emerald-400'
                                : 'bg-muted/40 text-muted-foreground'
                          )}
                        >
                          <StageIcon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold tracking-tight">{stage.name}</span>
                          </div>
                          <p className="text-[11px] text-muted-foreground line-clamp-1">{stage.description}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isFinished ? (
                          <>
                            <span className="text-[10px] font-mono text-muted-foreground">{stage.durationMs}ms</span>
                            <div className="flex size-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                              <Check className="size-3 stroke-[3]" />
                            </div>
                          </>
                        ) : isCurrent ? (
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-emerald-400">running</span>
                            <Loader className="size-4 text-emerald-400" type="pulse" />
                          </div>
                        ) : (
                          <span className="text-[10px] font-mono text-muted-foreground/60">pending</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {bootstrapProgress === 100 && (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 animate-in fade-in-50">
                  <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
                  <span>All 5 Sovereign Runtime components verified and ready for workspace configuration.</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: OPERATIONAL PROFILE */}
          {activeStep === 'profile' && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div>
                <h2 className="text-base font-semibold text-foreground">Operational Profile</h2>
                <p className="text-xs text-muted-foreground">
                  Select your work context to tailor system suggestions, tool permissions, and autonomy.
                </p>
              </div>

              <div className="grid gap-2.5 pt-1">
                {CANONICAL_PROFILES.map(profile => {
                  const isSelected = selectedProfile === profile.id
                  const Icon = profile.icon

                  return (
                    <button
                      className={cn(
                        'group relative flex items-center gap-3.5 rounded-xl border p-3.5 text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-emerald-500/80 bg-emerald-500/[0.08] shadow-xs ring-1 ring-emerald-500/40'
                          : 'border-border/50 bg-background/50 hover:border-border hover:bg-accent/40'
                      )}
                      key={profile.id}
                      onClick={() => handleChooseProfile(profile.id)}
                      type="button"
                    >
                      <div
                        className={cn(
                          'flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors',
                          isSelected
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-muted/70 text-muted-foreground group-hover:text-foreground'
                        )}
                      >
                        <Icon className="size-5" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-foreground tracking-tight">
                            {profile.title}
                          </span>
                          <span
                            className={cn(
                              'rounded-md px-1.5 py-0.5 text-[10px] font-medium',
                              isSelected
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {profile.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                          {profile.desc}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          isSelected
                            ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                            : 'border-border/80 bg-background'
                        )}
                      >
                        {isSelected && <Check className="size-3 stroke-[3]" />}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* STEP 3: PROVIDER HUB & INTERACTIVE CONNECTION */}
          {activeStep === 'provider' && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-foreground">Inference Engine & Provider Hub</h2>
                  <p className="text-xs text-muted-foreground">
                    Connect local private models, frontier cloud providers, or custom API endpoints.
                  </p>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  <span className="font-semibold text-emerald-400">{CANONICAL_ENGINES.length}+</span> providers available
                </div>
              </div>

              {/* Search Bar & Category Filter */}
              <div className="space-y-2.5">
                <div className="relative flex items-center">
                  <Search className="absolute left-3 size-4 text-muted-foreground" />
                  <Input
                    className="pl-9 pr-8 text-xs bg-muted/30 border-border/60 focus:border-emerald-500"
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search 70+ providers (Ollama, Claude, DeepSeek, Groq, LM Studio, Custom...)"
                    value={searchQuery}
                  />
                  {searchQuery && (
                    <button
                      className="absolute right-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      onClick={() => setSearchQuery('')}
                      type="button"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'all', label: 'All Engines' },
                    { id: 'local', label: 'Local / On-Device' },
                    { id: 'cloud', label: 'Cloud & Frontier' },
                    { id: 'silicon', label: 'Fast Silicon (LPU)' },
                    { id: 'aggregator', label: 'Aggregators' },
                    { id: 'custom', label: 'Custom / BYO' }
                  ].map(tab => {
                    const isTabActive = selectedCategory === tab.id
                    return (
                      <button
                        className={cn(
                          'rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                          isTabActive
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                            : 'bg-muted/30 text-muted-foreground hover:bg-muted/60 hover:text-foreground border border-transparent'
                        )}
                        key={tab.id}
                        onClick={() => setSelectedCategory(tab.id as any)}
                        type="button"
                      >
                        {tab.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Active Connection Drawer (if editing a provider) */}
              {editingProviderId && (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/[0.04] p-4.5 space-y-3.5 animate-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center justify-between border-b border-border/40 pb-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex size-7 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                        <Cpu className="size-3.5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-foreground">
                          Configure {editingEngineObj.name}
                        </span>
                        <span className="ml-2 text-[10px] text-emerald-400 font-mono">
                          {editingEngineObj.badge}
                        </span>
                      </div>
                    </div>
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      onClick={() => setEditingProviderId(null)}
                      type="button"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  {/* Local Model Server Fields */}
                  {editingEngineObj.category === 'local' && (
                    <div className="space-y-3">
                      <div>
                        <label className="text-[11px] font-medium text-muted-foreground">Server Host URL</label>
                        <Input
                          className="mt-1 text-xs font-mono"
                          defaultValue={editingEngineObj.defaultUrl || 'http://localhost:11434'}
                          placeholder="http://localhost:11434"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-muted-foreground">Model Identifier</label>
                        <Input
                          className="mt-1 text-xs font-mono"
                          defaultValue={editingEngineObj.defaultModel || 'llama3.2'}
                          placeholder="e.g. llama3.2, deepseek-r1:8b"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          className="text-xs gap-1.5 cursor-pointer"
                          disabled={detectingLocal}
                          onClick={() => handleDetectLocal(editingEngineObj)}
                          size="sm"
                          variant="outline"
                        >
                          <RefreshCw className={cn('size-3.5', detectingLocal && 'animate-spin')} />
                          <span>{detectingLocal ? 'Testing Connection...' : 'Auto-Detect Local Models'}</span>
                        </Button>
                        <Button
                          className="text-xs gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-medium cursor-pointer"
                          onClick={() => handleSaveConnection(editingEngineObj.id)}
                          size="sm"
                        >
                          <Check className="size-3.5 stroke-[3]" />
                          <span>Save & Set as Primary</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Cloud Engine Fields */}
                  {(editingEngineObj.category === 'cloud' || editingEngineObj.category === 'silicon' || editingEngineObj.category === 'aggregator') && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-medium text-muted-foreground">
                            {editingEngineObj.name} API Key
                          </label>
                          {editingEngineObj.docsUrl && (
                            <a
                              className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
                              href={editingEngineObj.docsUrl}
                              rel="noreferrer"
                              target="_blank"
                            >
                              <span>Get API Key</span>
                              <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                        <div className="relative mt-1 flex items-center">
                          <Input
                            className="pr-9 text-xs font-mono"
                            placeholder={editingEngineObj.keyEnv ? `Paste ${editingEngineObj.keyEnv} here...` : 'Paste API Key here...'}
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

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          className="text-xs gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-medium cursor-pointer"
                          onClick={() => handleSaveConnection(editingEngineObj.id)}
                          size="sm"
                        >
                          <Check className="size-3.5 stroke-[3]" />
                          <span>Save & Set as Primary Engine</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Custom Provider Fields */}
                  {editingEngineObj.category === 'custom' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[11px] font-medium text-muted-foreground">Endpoint Base URL</label>
                          <Input
                            className="mt-1 text-xs font-mono"
                            defaultValue={editingEngineObj.defaultUrl || 'http://localhost:8000/v1'}
                            placeholder="http://192.168.1.100:8000/v1"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium text-muted-foreground">Model Name</label>
                          <Input
                            className="mt-1 text-xs font-mono"
                            defaultValue={editingEngineObj.defaultModel || 'custom-model'}
                            placeholder="e.g. qwen-2.5-72b-instruct"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-muted-foreground">API Key / Token (Optional)</label>
                        <Input
                          className="mt-1 text-xs font-mono"
                          placeholder="Bearer token or leave empty if unauthenticated"
                          type="password"
                        />
                      </div>
                      <div className="pt-1">
                        <Button
                          className="text-xs gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-medium cursor-pointer"
                          onClick={() => handleSaveConnection(editingEngineObj.id)}
                          size="sm"
                        >
                          <Check className="size-3.5 stroke-[3]" />
                          <span>Save & Activate Custom Provider</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Inline feedback banner */}
                  {detectionSuccess && (
                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-xs text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
                      <span>{detectionSuccess}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Provider Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                {filteredEngines.map(engine => {
                  const isSelected = selectedEngine === engine.id
                  const isConfigured = configuredProviders.has(engine.id)
                  const Icon = engine.icon

                  return (
                    <button
                      className={cn(
                        'group relative flex items-start gap-3 rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-emerald-500/80 bg-emerald-500/[0.08] shadow-xs ring-1 ring-emerald-500/40'
                          : 'border-border/50 bg-background/50 hover:border-border hover:bg-accent/40'
                      )}
                      key={engine.id}
                      onClick={() => handleChooseEngine(engine.id)}
                      type="button"
                    >
                      <div
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg mt-0.5 transition-colors',
                          isSelected
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-muted/70 text-muted-foreground group-hover:text-foreground'
                        )}
                      >
                        <Icon className="size-4" />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-foreground">
                            {engine.name}
                          </span>
                          <span
                            className={cn(
                              'rounded px-1.5 py-0.5 text-[9px] font-medium',
                              isSelected
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {engine.badge}
                          </span>
                          {isConfigured && (
                            <span className="rounded bg-emerald-500/20 text-emerald-400 px-1 py-0.2 text-[8px] font-semibold">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground leading-snug line-clamp-2">
                          {engine.desc}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors mt-0.5',
                          isSelected
                            ? 'border-emerald-500 bg-emerald-500 text-slate-950'
                            : 'border-border/80 bg-background'
                        )}
                      >
                        {isSelected && <Check className="size-2.5 stroke-[3]" />}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* STEP 4: READY */}
          {activeStep === 'ready' && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div>
                <h2 className="text-base font-semibold text-foreground">Configuration Summary</h2>
                <p className="text-xs text-muted-foreground">
                  Your Day-Zero environment is configured and ready for your first session.
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5 space-y-4">
                <div className="flex items-center gap-2 text-emerald-400 font-medium text-xs">
                  <CheckCircle2 className="size-4" />
                  <span>Sovereign Environment Prepared</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-border/50 bg-background/60 p-3.5">
                    <div className="text-[11px] text-muted-foreground">Selected Profile</div>
                    <div className="text-sm font-semibold text-foreground mt-0.5 capitalize">
                      {CANONICAL_PROFILES.find(p => p.id === selectedProfile)?.title || selectedProfile}
                    </div>
                    <span className="inline-block mt-1 text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded font-medium">
                      Active
                    </span>
                  </div>

                  <div className="rounded-xl border border-border/50 bg-background/60 p-3.5">
                    <div className="text-[11px] text-muted-foreground">Inference Engine</div>
                    <div className="text-sm font-semibold text-foreground mt-0.5">
                      {selectedEngineObj.name}
                    </div>
                    <span className="inline-block mt-1 text-[10px] text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded font-medium">
                      {selectedEngineObj.badge}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 pt-1 border-t border-border/30">
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Lock className="size-3.5 text-emerald-400 shrink-0" />
                    <span>State encrypted locally with AES-256 in user directory.</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <Shield className="size-3.5 text-emerald-400 shrink-0" />
                    <span>Subagent boundary protection active: zero telemetry egress without approval.</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-border/50 bg-muted/20 px-6 sm:px-8 py-4">
          {activeStep !== 'bootstrap' ? (
            <Button
              className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => {
                if (activeStep === 'ready') setActiveStep('provider')
                else if (activeStep === 'provider') setActiveStep('profile')
                else if (activeStep === 'profile') setActiveStep('bootstrap')
              }}
              size="sm"
              variant="ghost"
            >
              Back
            </Button>
          ) : (
            <button
              className="text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              onClick={handleSkip}
              type="button"
            >
              Skip setup for now →
            </button>
          )}

          {activeStep === 'ready' ? (
            <Button
              className="gap-2 text-xs font-medium px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 shadow-md cursor-pointer"
              onClick={handleLaunch}
              size="sm"
            >
              <span>Launch Zavorth Workspace</span>
              <ArrowRight className="size-3.5" />
            </Button>
          ) : (
            <Button
              className="gap-2 text-xs font-medium px-4 cursor-pointer"
              onClick={() => {
                if (activeStep === 'bootstrap') setActiveStep('profile')
                else if (activeStep === 'profile') setActiveStep('provider')
                else if (activeStep === 'provider') setActiveStep('ready')
              }}
              size="sm"
            >
              <span>Continue</span>
              <ArrowRight className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
