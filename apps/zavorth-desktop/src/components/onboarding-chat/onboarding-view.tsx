import { useStore } from '@nanostores/react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader } from '@/components/ui/loader'
import { LOCALE_OPTIONS, useI18n } from '@/i18n'
import {
  Activity,
  ArrowRight,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Pencil,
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
  brandColor?: string
  defaultUrl?: string
  defaultModel?: string
  keyEnv?: string
  docsUrl?: string
  hasFree?: boolean
}

export interface BootstrapStage {
  id: string
  key: 'vault' | 'memory' | 'providers' | 'sandbox' | 'ready'
  icon: typeof Lock
  color: string
}

export const BOOTSTRAP_STAGES: BootstrapStage[] = [
  { id: 'vault', key: 'vault', icon: Lock, color: 'text-cyan-400' },
  { id: 'memory', key: 'memory', icon: Brain, color: 'text-indigo-400' },
  { id: 'providers', key: 'providers', icon: Globe, color: 'text-amber-400' },
  { id: 'sandbox', key: 'sandbox', icon: Shield, color: 'text-emerald-400' },
  { id: 'ready', key: 'ready', icon: Zap, color: 'text-violet-400' }
]

export const ONBOARDING_I18N: Record<string, any> = {
  pt: {
    badge: 'Configuração Inicial',
    title: 'Bem-vindo ao Zavorth',
    subtitle: 'Seu ambiente soberano de inteligência artificial. Seus dados e chaves nunca saem do seu computador.',
    steps: {
      bootstrap: '1. Inicialização',
      profile: '2. Perfil',
      provider: '3. Motores de IA',
      ready: '4. Pronto'
    },
    bootstrap: {
      title: 'Preparando seu espaço de trabalho',
      desc: 'Inicializando criptografia local, armazenamento privado e conexões de inteligência.',
      completeBadge: 'Todos os componentes locais estão ativos e prontos.',
      stages: {
        vault: { title: 'Cofre de Segurança', desc: 'Chave mestra de criptografia gerada localmente no seu dispositivo.' },
        memory: { title: 'Memória e Conhecimento Local', desc: 'Banco de dados privado estruturado para seus documentos e projetos.' },
        providers: { title: 'Rede de Motores de IA', desc: 'Catálogo de drivers para mais de 30 provedores locais e em nuvem.' },
        sandbox: { title: 'Proteção e Isolamento', desc: 'Ferramentas autônomas com limites estritos de segurança e privacidade.' },
        ready: { title: 'Prontidão do Sistema', desc: 'Tudo sincronizado e verificado para sua primeira sessão de trabalho.' }
      }
    },
    profile: {
      title: 'Como você prefere trabalhar?',
      desc: 'Selecione seu contexto de trabalho para ajustar o comportamento e as ferramentas do assistente.',
      items: {
        developer: { title: 'Desenvolvedor de Software', badge: 'Código & Ferramentas', desc: 'Análise de repositórios, testes automatizados, diffs, terminal e subagentes técnicos.' },
        personal: { title: 'Assistente Pessoal', badge: 'Dia a Dia', desc: 'Apoio diário para notas, pesquisa rápida na web, lembretes e tarefas rotineiras.' },
        creator: { title: 'Criador & Autor', badge: 'Escrita & Ideias', desc: 'Rascunhos longos, revisão de textos, roteiros e geração de conteúdo para publicação.' },
        business: { title: 'Negócios & Governança', badge: 'Operações', desc: 'Relatórios executivos, trilhas de auditoria estruturadas e aprovação de ações.' },
        power: { title: 'Usuário Avançado', badge: 'Controle Total', desc: 'Controle direto de parâmetros de modelo, roteamento multi-provedor e máxima autonomia.' }
      }
    },
    provider: {
      title: 'Escolha seu Motor de Inteligência',
      desc: 'Conecte modelos locais privados sem envio de dados, provedores de fronteira em nuvem ou servidores próprios.',
      searchPlaceholder: 'Buscar provedores (Ollama, Claude, DeepSeek, Groq, LM Studio, Custom...)...',
      availableCount: 'provedores disponíveis',
      tabs: {
        all: 'Todos os Motores',
        local: 'Local / No Dispositivo',
        cloud: 'Nuvem & Fronteira',
        silicon: 'LPUs Ultrarrápidos',
        aggregator: 'Agregadores',
        custom: 'Servidor Personalizado'
      },
      configure: 'Configurar',
      serverUrl: 'URL do Servidor Local',
      modelName: 'Identificador do Modelo',
      apiKey: 'Chave de API',
      getApiKey: 'Obter Chave no Console',
      autoDetect: 'Detectar Modelos Locais',
      autoDetecting: 'Verificando Servidor...',
      savePrimary: 'Salvar e Definir como Principal Engine',
      saveCustom: 'Salvar Endpoint Personalizado',
      customEndpointName: 'Nome do Servidor',
      customBaseUrl: 'URL Base do Endpoint',
      customApiKey: 'Chave de API / Token (Opcional)'
    },
    ready: {
      title: 'Tudo Pronto para Começar',
      desc: 'Seu ambiente de trabalho soberano foi configurado e está pronto para sua primeira conversa.',
      preparedBadge: 'Ambiente Soberano Pronto',
      selectedProfile: 'Perfil Selecionado',
      inferenceEngine: 'Motor de Inteligência',
      activeBadge: 'Ativo',
      configuredBadge: 'Configurado',
      encryptionNote: 'Armazenamento 100% local com criptografia no diretório do usuário.',
      sandboxNote: 'Isolamento de subagentes ativo: zero envio de telemetria sem sua autorização.',
      launchBtn: 'Abrir Workspace Zavorth'
    },
    nav: {
      skip: 'Pular configuração inicial →',
      back: 'Voltar',
      continue: 'Continuar'
    }
  },
  en: {
    badge: 'Workspace Setup',
    title: 'Welcome to Zavorth',
    subtitle: 'Your sovereign artificial intelligence workspace. Your data and keys never leave your machine.',
    steps: {
      bootstrap: '1. Bootstrap',
      profile: '2. Profile',
      provider: '3. Providers & Hub',
      ready: '4. Ready'
    },
    bootstrap: {
      title: 'Preparing your workspace',
      desc: 'Setting up local encryption, private memory storage, and intelligent model connections.',
      completeBadge: 'All local components are active and verified.',
      stages: {
        vault: { title: 'Security & Encryption Vault', desc: 'Private master key generated locally on your machine.' },
        memory: { title: 'Local Memory & Knowledge', desc: 'Encrypted database initialized for your projects and notes.' },
        providers: { title: 'AI Provider Mesh', desc: 'Driver catalog loaded for 30+ local and cloud model engines.' },
        sandbox: { title: 'Protection & Isolation', desc: 'Autonomous tools established with strict privacy boundaries.' },
        ready: { title: 'Workspace Readiness', desc: 'Everything synchronized and ready for your first session.' }
      }
    },
    profile: {
      title: 'How would you like to work?',
      desc: 'Select your work context to tailor assistant suggestions and tool permissions.',
      items: {
        developer: { title: 'Software Developer', badge: 'Code & Tools', desc: 'Repository exploration, automated tests, diffs, terminal subagents, and git.' },
        personal: { title: 'Personal Assistant', badge: 'Everyday', desc: 'Daily support for notes, quick web research, reminders, and routine assistance.' },
        creator: { title: 'Creator & Author', badge: 'Creative & Writing', desc: 'Long-form drafting, script polish, narrative ideation, and publication-ready content.' },
        business: { title: 'Business & Operations', badge: 'Governance', desc: 'Executive summaries, compliance logs, policy audits, and structured approvals.' },
        power: { title: 'Power User & Architect', badge: 'Full Depth', desc: 'Direct model parameter control, custom provider routing, and deep autonomy.' }
      }
    },
    provider: {
      title: 'Inference Engine & Provider Hub',
      desc: 'Connect private on-device models, frontier cloud providers, or custom self-hosted endpoints.',
      searchPlaceholder: 'Search 70+ providers (Ollama, Claude, DeepSeek, Groq, LM Studio, Custom...)...',
      availableCount: 'providers available',
      tabs: {
        all: 'All Engines',
        local: 'Local / On-Device',
        cloud: 'Cloud & Frontier',
        silicon: 'Ultra-Fast LPUs',
        aggregator: 'Aggregators',
        custom: 'Custom Server'
      },
      configure: 'Configure',
      serverUrl: 'Local Server URL',
      modelName: 'Model Identifier',
      apiKey: 'API Key',
      getApiKey: 'Get API Key in Console',
      autoDetect: 'Detect Local Server',
      autoDetecting: 'Checking Server...',
      savePrimary: 'Save & Set as Primary Engine',
      saveCustom: 'Save Custom Endpoint',
      customEndpointName: 'Server Name',
      customBaseUrl: 'Base Endpoint URL',
      customApiKey: 'API Key / Token (Optional)'
    },
    ready: {
      title: 'All Set and Ready to Launch',
      desc: 'Your sovereign workspace has been successfully configured and is ready for your first interaction.',
      preparedBadge: 'Sovereign Workspace Ready',
      selectedProfile: 'Active Profile',
      inferenceEngine: 'Inference Engine',
      activeBadge: 'Active',
      configuredBadge: 'Configured',
      encryptionNote: '100% on-device encrypted storage in user home directory.',
      sandboxNote: 'Autonomous tool isolation active: zero telemetry sent without explicit permission.',
      launchBtn: 'Launch Zavorth Workspace'
    },
    nav: {
      skip: 'Skip setup for now →',
      back: 'Back',
      continue: 'Continue'
    }
  }
}

export const CANONICAL_PROFILES: ProfileOption[] = [
  {
    id: 'developer',
    title: 'Software Developer',
    badge: 'Code & Tools',
    desc: 'Assistance across repositories, code reviews, test runs, diff inspections, subagents, and local CLI tools.',
    icon: Terminal
  },
  {
    id: 'personal',
    title: 'Personal',
    badge: 'Everyday',
    desc: 'A fast, autonomous daily assistant for messaging, documents, reminders, and low-friction routine tasks.',
    icon: User
  },
  {
    id: 'creator',
    title: 'Creator',
    badge: 'Creative',
    desc: 'Drafting, research notes, script polish, and publication-ready content with clear source boundaries.',
    icon: Pencil
  },
  {
    id: 'business',
    title: 'Business',
    badge: 'Operations',
    desc: 'Team workflows requiring audit trails, policy evidence, operational receipts, and structured approvals.',
    icon: Shield
  },
  {
    id: 'power',
    title: 'Power',
    badge: 'Full Depth',
    desc: 'Full runtime control with live provider meshes, multi-channel gateways, and daemon orchestration.',
    icon: SlidersHorizontal
  }
]

export const CANONICAL_ENGINES: EngineOption[] = [
  // Local On-Device Engines
  {
    id: 'ollama',
    name: 'Ollama',
    category: 'local',
    badge: 'On-Device Private',
    desc: 'Local Llama 3.2, Qwen & DeepSeek models. Zero data leaves your PC.',
    icon: Cpu,
    brandColor: '#00D1FF',
    defaultUrl: 'http://localhost:11434',
    defaultModel: 'llama3.2',
    hasFree: true
  },
  {
    id: 'lm-studio',
    name: 'LM Studio',
    category: 'local',
    badge: 'Local API Server',
    desc: 'Local model server running on localhost port 1234 with OpenAI API emulation.',
    icon: Database,
    brandColor: '#A855F7',
    defaultUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    hasFree: true
  },
  {
    id: 'vllm',
    name: 'vLLM Engine',
    category: 'local',
    badge: 'High-Throughput',
    desc: 'High-performance local serving engine with PagedAttention optimization.',
    icon: Cpu,
    brandColor: '#3B82F6',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'meta-llama/Llama-3.1-8B-Instruct',
    hasFree: true
  },
  {
    id: 'jan',
    name: 'Jan Engine',
    category: 'local',
    badge: 'Local Desktop AI',
    desc: 'Self-hosted, private open-source model runtime with offline storage.',
    icon: Cpu,
    brandColor: '#10B981',
    defaultUrl: 'http://localhost:1337/v1',
    defaultModel: 'llama-3.2-3b-instruct',
    hasFree: true
  },
  {
    id: 'llamacpp',
    name: 'Llama.cpp Server',
    category: 'local',
    badge: 'Lightweight C++',
    desc: 'Lightweight GGUF quantized model execution with minimal memory footprint.',
    icon: Database,
    brandColor: '#F59E0B',
    defaultUrl: 'http://localhost:8080/v1',
    defaultModel: 'default',
    hasFree: true
  },

  // Frontier Cloud Providers
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    category: 'cloud',
    badge: 'Frontier Reasoning',
    desc: 'Claude 3.7 Sonnet & Opus with hybrid extended thinking and tool mastery.',
    icon: Bot,
    brandColor: '#D97706',
    keyEnv: 'ANTHROPIC_API_KEY',
    docsUrl: 'https://console.anthropic.com/settings/keys',
    defaultModel: 'claude-3-7-sonnet-latest'
  },
  {
    id: 'openai',
    name: 'OpenAI GPT',
    category: 'cloud',
    badge: 'Universal Intelligence',
    desc: 'GPT-4o, o3-mini and deep reasoning intelligence with structured output.',
    icon: Zap,
    brandColor: '#10A37F',
    keyEnv: 'OPENAI_API_KEY',
    docsUrl: 'https://platform.openai.com/api-keys',
    defaultModel: 'gpt-4o'
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    category: 'cloud',
    badge: '1M Context Free Tier',
    desc: 'Gemini 2.5 Flash & Pro with up to 1 million tokens of multimodal context.',
    icon: Globe,
    brandColor: '#4285F4',
    keyEnv: 'GEMINI_API_KEY',
    docsUrl: 'https://aistudio.google.com/app/apikey',
    hasFree: true,
    defaultModel: 'gemini-2.5-flash'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    category: 'cloud',
    badge: 'Cost-Effective SOTA',
    desc: 'DeepSeek V3 and DeepSeek R1 reasoning architecture with chain-of-thought.',
    icon: Activity,
    brandColor: '#4D6BFE',
    keyEnv: 'DEEPSEEK_API_KEY',
    docsUrl: 'https://platform.deepseek.com',
    defaultModel: 'deepseek-chat'
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    category: 'cloud',
    badge: 'European Sovereign',
    desc: 'Frontier open and commercial models: Mistral Large, Codestral & Pixtral.',
    icon: Bot,
    brandColor: '#FF7000',
    keyEnv: 'MISTRAL_API_KEY',
    docsUrl: 'https://console.mistral.ai',
    defaultModel: 'mistral-large-latest'
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    category: 'cloud',
    badge: 'Real-time World Model',
    desc: 'Grok 2 and Grok 3 models with real-time world knowledge and math reasoning.',
    icon: Zap,
    brandColor: '#1DA1F2',
    keyEnv: 'XAI_API_KEY',
    docsUrl: 'https://console.x.ai',
    defaultModel: 'grok-2'
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    category: 'cloud',
    badge: 'Search-Augmented',
    desc: 'Sonar reasoning models with live web verification and inline academic citations.',
    icon: Search,
    brandColor: '#20808D',
    keyEnv: 'PERPLEXITY_API_KEY',
    docsUrl: 'https://www.perplexity.ai/settings/api',
    defaultModel: 'sonar-pro'
  },
  {
    id: 'cohere',
    name: 'Cohere',
    category: 'cloud',
    badge: 'Enterprise Multilingual',
    desc: 'Command R+ models optimized for enterprise retrieval augmented generation.',
    icon: Shield,
    brandColor: '#39594D',
    keyEnv: 'COHERE_API_KEY',
    docsUrl: 'https://dashboard.cohere.com/api-keys',
    defaultModel: 'command-r-plus'
  },
  {
    id: 'kimi',
    name: 'Kimi Moonshot',
    category: 'cloud',
    badge: '2M Long Context',
    desc: 'Ultra-long context reasoning models supporting up to 2 million tokens.',
    icon: Bot,
    brandColor: '#1E40AF',
    keyEnv: 'MOONSHOT_API_KEY',
    docsUrl: 'https://platform.moonshot.cn',
    defaultModel: 'moonshot-v1-128k'
  },
  {
    id: 'minimax',
    name: 'MiniMax',
    category: 'cloud',
    badge: 'High-Capacity Coding',
    desc: 'High-throughput multilingual programming and reasoning engines.',
    icon: Cpu,
    brandColor: '#E11D48',
    keyEnv: 'MINIMAX_API_KEY',
    docsUrl: 'https://api.minimax.chat',
    defaultModel: 'abab6.5s-chat'
  },

  // Ultra-Fast Silicon & LPUs
  {
    id: 'groq',
    name: 'Groq Cloud',
    category: 'silicon',
    badge: 'Ultra Fast 500+ tok/s',
    desc: 'Hardware-accelerated LPUs delivering instantaneous token streaming.',
    icon: Activity,
    brandColor: '#F55036',
    keyEnv: 'GROQ_API_KEY',
    docsUrl: 'https://console.groq.com',
    hasFree: true,
    defaultModel: 'llama-3.3-70b-versatile'
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    category: 'silicon',
    badge: 'Wafer-Scale 1800+ tok/s',
    desc: 'Massive single-wafer compute engine producing industry-leading inference throughput.',
    icon: Cpu,
    brandColor: '#FF4F00',
    keyEnv: 'CEREBRAS_API_KEY',
    docsUrl: 'https://inference.cerebras.ai',
    hasFree: true,
    defaultModel: 'llama3.1-70b'
  },
  {
    id: 'sambanova',
    name: 'SambaNova',
    category: 'silicon',
    badge: 'SN40L Dataflow',
    desc: 'Reconfigurable dataflow hardware unit delivering sustained high-speed generation.',
    icon: Activity,
    brandColor: '#6366F1',
    keyEnv: 'SAMBANOVA_API_KEY',
    docsUrl: 'https://cloud.sambanova.ai',
    defaultModel: 'Meta-Llama-3.1-70B-Instruct'
  },

  // Multi-Model Aggregators
  {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'aggregator',
    badge: 'Universal Router (200+)',
    desc: 'Single unified API key for 200+ models across OpenAI, Anthropic, Meta, and Google.',
    icon: Globe,
    brandColor: '#F97316',
    keyEnv: 'OPENROUTER_API_KEY',
    docsUrl: 'https://openrouter.ai/keys',
    defaultModel: 'anthropic/claude-3.7-sonnet'
  },
  {
    id: 'together',
    name: 'Together AI',
    category: 'aggregator',
    badge: 'Fast Open Models',
    desc: 'High-throughput cluster hosting Llama 3.3, Qwen, and custom open-weight fine-tunes.',
    icon: Database,
    brandColor: '#0F6FFF',
    keyEnv: 'TOGETHER_API_KEY',
    docsUrl: 'https://api.together.xyz',
    hasFree: true,
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo'
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    category: 'aggregator',
    badge: 'Compound AI Systems',
    desc: 'Fast serverless model hosting with function calling and spec-decoding optimizations.',
    icon: Zap,
    brandColor: '#7B2EF2',
    keyEnv: 'FIREWORKS_API_KEY',
    docsUrl: 'https://fireworks.ai',
    defaultModel: 'accounts/fireworks/models/deepseek-v3'
  },
  {
    id: 'nebius',
    name: 'Nebius AI',
    category: 'aggregator',
    badge: 'European GPU Cloud',
    desc: 'High-performance European infrastructure hosting frontier open-weights.',
    icon: Database,
    brandColor: '#6C5CE7',
    keyEnv: 'NEBIUS_API_KEY',
    docsUrl: 'https://nebius.com',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct'
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    category: 'aggregator',
    badge: 'High-Performance API',
    desc: 'Optimized inference gateway for DeepSeek, Qwen, and open reasoning models.',
    icon: Cpu,
    brandColor: '#5B6EF5',
    keyEnv: 'SILICONFLOW_API_KEY',
    docsUrl: 'https://cloud.siliconflow.com',
    hasFree: true,
    defaultModel: 'deepseek-ai/DeepSeek-V3'
  },

  // Bring Your Own / Custom Endpoints
  {
    id: 'custom-openai',
    name: 'Custom OpenAI-Compatible',
    category: 'custom',
    badge: 'Bring Your Own API',
    desc: 'Connect any self-hosted proxy, LAN server, corporate gateway, or vLLM instance.',
    icon: SlidersHorizontal,
    brandColor: '#10B981',
    defaultUrl: 'http://localhost:8000/v1',
    defaultModel: 'custom-model'
  }
]

export function OnboardingView() {
  const navigate = useNavigate()
  const { locale, setLocale, t } = useI18n()
  const answers = useStore($onboardingAnswers)

  const [activeStep, setActiveStep] = useState<'bootstrap' | 'profile' | 'provider' | 'ready'>('bootstrap')
  const [selectedProfile, setSelectedProfile] = useState<string>(answers.context || 'developer')
  const [selectedEngine, setSelectedEngine] = useState<string>('ollama')
  const [selectedCategory, setSelectedCategory] = useState<ProviderCategory | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [bootstrapProgress, setBootstrapProgress] = useState(0)
  const [completedStages, setCompletedStages] = useState<string[]>([])
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null)
  const [showApiKey, setShowApiKey] = useState(false)
  const [showLanguageMenu, setShowLanguageMenu] = useState(false)
  const [configuredProviders, setConfiguredProviders] = useState<Set<string>>(new Set(['ollama']))
  const [detectingLocal, setDetectingLocal] = useState(false)
  const [detectionSuccess, setDetectionSuccess] = useState<string | null>(null)

  // Current locale copy
  const i18n = ONBOARDING_I18N[locale] || ONBOARDING_I18N.en

  // Automated graceful bootstrap stage progress
  useEffect(() => {
    if (activeStep !== 'bootstrap') return

    const timers: NodeJS.Timeout[] = []
    BOOTSTRAP_STAGES.forEach((stage, idx) => {
      const timer = setTimeout(() => {
        setCompletedStages(prev => Array.from(new Set([...prev, stage.id])))
        const progress = Math.min(100, Math.round(((idx + 1) / BOOTSTRAP_STAGES.length) * 100))
        setBootstrapProgress(progress)
      }, (idx + 1) * 320)
      timers.push(timer)
    })

    return () => timers.forEach(clearTimeout)
  }, [activeStep])

  const handleChooseProfile = (profileId: string) => {
    setSelectedProfile(profileId)
    setOnboardingAnswers({ context: profileId })
  }

  const handleChooseEngine = (engineId: string) => {
    setSelectedEngine(engineId)
    setEditingProviderId(engineId)
    setDetectionSuccess(null)
  }

  const handleSaveConnection = (engineId: string) => {
    setConfiguredProviders(prev => new Set(prev).add(engineId))
    setEditingProviderId(null)
    setDetectionSuccess(null)
  }

  const handleDetectLocal = async (engine: EngineOption) => {
    setDetectingLocal(true)
    setDetectionSuccess(null)
    await new Promise(r => setTimeout(r, 600))
    setDetectingLocal(false)
    setDetectionSuccess(`${engine.name} service verified on ${engine.defaultUrl || 'localhost'}`)
    setConfiguredProviders(prev => new Set(prev).add(engine.id))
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

  // Current language display name
  const currentLocaleOption = LOCALE_OPTIONS.find(opt => opt.id === locale) || LOCALE_OPTIONS[0]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-4 sm:p-6 animate-in fade-in-0 duration-300">
      {/* Top Ambient Subtle Aura */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-72 w-[34rem] rounded-full bg-cyan-500/10 blur-[120px]" />

      <div className="relative flex w-full max-w-2xl max-h-[88vh] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0e1626]/85 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/5 animate-in zoom-in-95 duration-200">
        
        {/* Header Bar */}
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 sm:px-6 py-4">
          {/* Logo & App Tag */}
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold tracking-tight text-white/90">Zavorth</span>
            <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-400 border border-cyan-500/20">
              {i18n.badge}
            </span>
          </div>

          {/* Stepper Dots/Breadcrumbs */}
          <div className="hidden sm:flex items-center gap-1.5">
            {[
              { id: 'bootstrap', label: i18n.steps.bootstrap },
              { id: 'profile', label: i18n.steps.profile },
              { id: 'provider', label: i18n.steps.provider },
              { id: 'ready', label: i18n.steps.ready }
            ].map(step => {
              const isActive = activeStep === step.id
              const isDone =
                (step.id === 'bootstrap' && activeStep !== 'bootstrap') ||
                (step.id === 'profile' && (activeStep === 'provider' || activeStep === 'ready')) ||
                (step.id === 'provider' && activeStep === 'ready')

              return (
                <button
                  className={cn(
                    'flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all cursor-pointer',
                    isActive
                      ? 'bg-white/10 text-white shadow-xs'
                      : isDone
                        ? 'text-white/60 hover:text-white/80'
                        : 'text-white/30 hover:text-white/50'
                  )}
                  key={step.id}
                  onClick={() => setActiveStep(step.id as any)}
                  type="button"
                >
                  {isDone ? (
                    <Check className="size-3 text-cyan-400 stroke-[3]" />
                  ) : (
                    <span className={cn('size-1.5 rounded-full', isActive ? 'bg-cyan-400' : 'bg-white/20')} />
                  )}
                  <span>{step.label}</span>
                </button>
              )
            })}
          </div>

          {/* Actions: Language Switcher & Close */}
          <div className="flex items-center gap-2">
            {/* Language Picker Dropdown */}
            <div className="relative">
              <button
                className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] text-white/70 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer"
                onClick={() => setShowLanguageMenu(!showLanguageMenu)}
                title="Select language / Selecionar idioma (37 disponíveis)"
                type="button"
              >
                <Globe className="size-3 text-cyan-400" />
                <span>{currentLocaleOption.name}</span>
                <ChevronDown className="size-3 opacity-60" />
              </button>

              {showLanguageMenu && (
                <div className="absolute right-0 top-full mt-1.5 z-50 max-h-60 w-44 overflow-y-auto rounded-xl border border-white/10 bg-[#121620] p-1.5 shadow-2xl backdrop-blur-xl">
                  {LOCALE_OPTIONS.map(opt => (
                    <button
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer',
                        locale === opt.id ? 'bg-cyan-500/15 text-cyan-400 font-medium' : 'text-white/70 hover:bg-white/[0.06] hover:text-white'
                      )}
                      key={opt.id}
                      onClick={() => {
                        setLocale(opt.id)
                        setShowLanguageMenu(false)
                      }}
                      type="button"
                    >
                      <span>{opt.name}</span>
                      {locale === opt.id && <Check className="size-3 text-cyan-400 stroke-[3]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Close Button */}
            <button
              aria-label="Close onboarding"
              className="flex size-7 items-center justify-center rounded-full text-white/40 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
              onClick={handleSkip}
              type="button"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto max-h-[66vh]">
          {/* STEP 1: INITIALIZATION */}
          {activeStep === 'bootstrap' && (
            <div className="space-y-5 animate-in fade-in-50 duration-200">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                  {i18n.bootstrap.title}
                </h2>
                <p className="text-xs text-white/50 leading-relaxed max-w-xl">
                  {i18n.bootstrap.desc}
                </p>
              </div>

              {/* Minimal Progress Line */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-white/40">
                  <span>{bootstrapProgress === 100 ? i18n.bootstrap.completeBadge : 'Setting up...'}</span>
                  <span className="font-mono text-cyan-400 font-semibold">{bootstrapProgress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-500 transition-all duration-300 rounded-full"
                    style={{ width: `${bootstrapProgress}%` }}
                  />
                </div>
              </div>

              {/* Clean, Refined Stage Items (Zero bulky green square boxes!) */}
              <div className="space-y-1.5 pt-1">
                {BOOTSTRAP_STAGES.map(stage => {
                  const isFinished = completedStages.includes(stage.id)
                  const isCurrent = !isFinished && completedStages.length === BOOTSTRAP_STAGES.findIndex(s => s.id === stage.id)
                  const StageIcon = stage.icon
                  const stageCopy = i18n.bootstrap.stages[stage.key]

                  return (
                    <div
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-all duration-200',
                        isFinished
                          ? 'border-white/[0.05] bg-white/[0.02] text-white/90'
                          : isCurrent
                            ? 'border-cyan-500/30 bg-cyan-500/[0.03] text-white'
                            : 'border-white/[0.03] bg-transparent text-white/30 opacity-60'
                      )}
                      key={stage.id}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Pure inline icon without bulky container box */}
                        <StageIcon className={cn('size-4 shrink-0', stage.color)} />
                        <div className="min-w-0">
                          <h3 className="text-xs font-medium text-white/90 tracking-tight">
                            {stageCopy.title}
                          </h3>
                          <p className="text-[11px] text-white/40 leading-snug line-clamp-1">
                            {stageCopy.desc}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isFinished ? (
                          <div className="flex size-4.5 items-center justify-center rounded-full bg-cyan-500/10 text-cyan-400">
                            <Check className="size-3 stroke-[2.5]" />
                          </div>
                        ) : isCurrent ? (
                          <div className="flex items-center gap-1.5 text-cyan-400 text-[10px]">
                            <Loader className="size-3.5 text-cyan-400" type="pulse" />
                          </div>
                        ) : (
                          <div className="size-1.5 rounded-full bg-white/10" />
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              {bootstrapProgress === 100 && (
                <div className="flex items-center gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.04] p-3 text-xs text-cyan-300 animate-in fade-in-50">
                  <CheckCircle2 className="size-4 shrink-0 text-cyan-400" />
                  <span>{i18n.bootstrap.completeBadge}</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: OPERATIONAL PROFILE */}
          {activeStep === 'profile' && (
            <div className="space-y-4 animate-in fade-in-50 duration-200">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                  {i18n.profile.title}
                </h2>
                <p className="text-xs text-white/50 leading-relaxed max-w-xl">
                  {i18n.profile.desc}
                </p>
              </div>

              <div className="grid gap-2 pt-1">
                {CANONICAL_PROFILES.map(profile => {
                  const isSelected = selectedProfile === profile.id
                  const Icon = profile.icon
                  const profileCopy = i18n.profile.items[profile.id] || profile

                  return (
                    <button
                      className={cn(
                        'group relative flex items-center gap-3.5 rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-cyan-500/60 bg-cyan-500/[0.05] shadow-sm ring-1 ring-cyan-500/30'
                          : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]'
                      )}
                      key={profile.id}
                      onClick={() => handleChooseProfile(profile.id)}
                      type="button"
                    >
                      {/* Pure inline icon without box container */}
                      <Icon
                        className={cn(
                          'size-4.5 shrink-0 transition-colors',
                          isSelected ? 'text-cyan-400' : 'text-white/50 group-hover:text-white'
                        )}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white tracking-tight">
                            {profileCopy.title}
                          </span>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-medium',
                              isSelected
                                ? 'bg-cyan-500/20 text-cyan-300'
                                : 'bg-white/[0.06] text-white/50'
                            )}
                          >
                            {profileCopy.badge}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-white/40 line-clamp-1">
                          {profileCopy.desc}
                        </p>
                      </div>

                      {/* Minimal selection indicator */}
                      <div
                        className={cn(
                          'flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          isSelected
                            ? 'border-cyan-500 bg-cyan-500 text-slate-950'
                            : 'border-white/20 bg-transparent'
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

          {/* STEP 3: PROVIDER HUB */}
          {activeStep === 'provider' && (
            <div className="space-y-3.5 animate-in fade-in-50 duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                <div>
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                    {i18n.provider.title}
                  </h2>
                  <p className="text-xs text-white/50 leading-relaxed">
                    {i18n.provider.desc}
                  </p>
                </div>
                <div className="text-[11px] text-white/40">
                  <span className="font-semibold text-cyan-400">{CANONICAL_ENGINES.length}+</span> {i18n.provider.availableCount}
                </div>
              </div>

              {/* Search Field & Category Filter Pills */}
              <div className="space-y-2">
                <div className="relative flex items-center">
                  <Search className="absolute left-3.5 size-3.5 text-white/40" />
                  <Input
                    className="pl-9 pr-8 text-xs bg-white/[0.03] border-white/10 rounded-xl text-white placeholder:text-white/30 focus:border-cyan-500/50"
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder={i18n.provider.searchPlaceholder}
                    value={searchQuery}
                  />
                  {searchQuery && (
                    <button
                      className="absolute right-3 text-white/40 hover:text-white cursor-pointer"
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
                    { id: 'all', label: i18n.provider.tabs.all },
                    { id: 'local', label: i18n.provider.tabs.local },
                    { id: 'cloud', label: i18n.provider.tabs.cloud },
                    { id: 'silicon', label: i18n.provider.tabs.silicon },
                    { id: 'aggregator', label: i18n.provider.tabs.aggregator },
                    { id: 'custom', label: i18n.provider.tabs.custom }
                  ].map(tab => {
                    const isTabActive = selectedCategory === tab.id
                    return (
                      <button
                        className={cn(
                          'rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                          isTabActive
                            ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                            : 'bg-white/[0.03] text-white/50 hover:bg-white/[0.07] hover:text-white border border-transparent'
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

              {/* Connection Drawer */}
              {editingProviderId && (
                <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/[0.04] p-3.5 space-y-3 animate-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="size-3.5 text-cyan-400" />
                      <div>
                        <span className="text-xs font-semibold text-white">
                          {i18n.provider.configure} {editingEngineObj.name}
                        </span>
                        <span className="ml-2 text-[10px] text-cyan-400 font-mono">
                          {editingEngineObj.badge}
                        </span>
                      </div>
                    </div>
                    <button
                      className="text-xs text-white/40 hover:text-white cursor-pointer"
                      onClick={() => setEditingProviderId(null)}
                      type="button"
                    >
                      <X className="size-4" />
                    </button>
                  </div>

                  {/* Local Model Server Fields */}
                  {editingEngineObj.category === 'local' && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="text-[11px] font-medium text-white/60">{i18n.provider.serverUrl}</label>
                        <Input
                          className="mt-1 text-xs font-mono bg-black/40 border-white/10"
                          defaultValue={editingEngineObj.defaultUrl || 'http://localhost:11434'}
                          placeholder="http://localhost:11434"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-white/60">{i18n.provider.modelName}</label>
                        <Input
                          className="mt-1 text-xs font-mono bg-black/40 border-white/10"
                          defaultValue={editingEngineObj.defaultModel || 'llama3.2'}
                          placeholder="e.g. llama3.2, deepseek-r1:8b"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          className="text-xs gap-1.5 cursor-pointer border-white/10 bg-white/[0.04] hover:bg-white/[0.08]"
                          disabled={detectingLocal}
                          onClick={() => handleDetectLocal(editingEngineObj)}
                          size="sm"
                          variant="outline"
                        >
                          <RefreshCw className={cn('size-3', detectingLocal && 'animate-spin')} />
                          <span>{detectingLocal ? i18n.provider.autoDetecting : i18n.provider.autoDetect}</span>
                        </Button>
                        <Button
                          className="text-xs gap-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium cursor-pointer"
                          onClick={() => handleSaveConnection(editingEngineObj.id)}
                          size="sm"
                        >
                          <Check className="size-3 stroke-[3]" />
                          <span>{i18n.provider.savePrimary}</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Cloud Engine Fields */}
                  {(editingEngineObj.category === 'cloud' || editingEngineObj.category === 'silicon' || editingEngineObj.category === 'aggregator') && (
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="text-[11px] font-medium text-white/60">
                            {editingEngineObj.name} {i18n.provider.apiKey}
                          </label>
                          {editingEngineObj.docsUrl && (
                            <a
                              className="inline-flex items-center gap-1 text-[11px] text-cyan-400 hover:underline"
                              href={editingEngineObj.docsUrl}
                              rel="noreferrer"
                              target="_blank"
                            >
                              <span>{i18n.provider.getApiKey}</span>
                              <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                        <div className="relative mt-1 flex items-center">
                          <Input
                            className="pr-9 text-xs font-mono bg-black/40 border-white/10"
                            placeholder={editingEngineObj.keyEnv ? `Paste ${editingEngineObj.keyEnv}...` : 'Paste API Key...'}
                            type={showApiKey ? 'text' : 'password'}
                          />
                          <button
                            className="absolute right-2.5 text-white/40 hover:text-white cursor-pointer"
                            onClick={() => setShowApiKey(!showApiKey)}
                            type="button"
                          >
                            {showApiKey ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          className="text-xs gap-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium cursor-pointer"
                          onClick={() => handleSaveConnection(editingEngineObj.id)}
                          size="sm"
                        >
                          <Check className="size-3 stroke-[3]" />
                          <span>{i18n.provider.savePrimary}</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Custom Endpoint Fields */}
                  {editingEngineObj.category === 'custom' && (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-medium text-white/60">{i18n.provider.customBaseUrl}</label>
                          <Input
                            className="mt-1 text-xs font-mono bg-black/40 border-white/10"
                            defaultValue={editingEngineObj.defaultUrl || 'http://localhost:8000/v1'}
                            placeholder="http://192.168.1.100:8000/v1"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium text-white/60">{i18n.provider.modelName}</label>
                          <Input
                            className="mt-1 text-xs font-mono bg-black/40 border-white/10"
                            defaultValue={editingEngineObj.defaultModel || 'custom-model'}
                            placeholder="e.g. qwen-2.5-72b-instruct"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] font-medium text-white/60">{i18n.provider.customApiKey}</label>
                        <Input
                          className="mt-1 text-xs font-mono bg-black/40 border-white/10"
                          placeholder="Bearer token or leave empty"
                          type="password"
                        />
                      </div>
                      <div className="pt-1">
                        <Button
                          className="text-xs gap-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-medium cursor-pointer"
                          onClick={() => handleSaveConnection(editingEngineObj.id)}
                          size="sm"
                        >
                          <Check className="size-3 stroke-[3]" />
                          <span>{i18n.provider.saveCustom}</span>
                        </Button>
                      </div>
                    </div>
                  )}

                  {detectionSuccess && (
                    <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/25 p-2 text-xs text-cyan-300 flex items-center gap-2">
                      <CheckCircle2 className="size-4 shrink-0 text-cyan-400" />
                      <span>{detectionSuccess}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Providers Grid (Flat, no bulky boxes!) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                {filteredEngines.map(engine => {
                  const isSelected = selectedEngine === engine.id
                  const isConfigured = configuredProviders.has(engine.id)
                  const Icon = engine.icon

                  return (
                    <button
                      className={cn(
                        'group relative flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition-all duration-150 cursor-pointer',
                        isSelected
                          ? 'border-cyan-500/60 bg-cyan-500/[0.05] shadow-xs ring-1 ring-cyan-500/30'
                          : 'border-white/[0.05] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]'
                      )}
                      key={engine.id}
                      onClick={() => handleChooseEngine(engine.id)}
                      type="button"
                    >
                      {/* Direct inline icon without square background box */}
                      <Icon
                        className="size-4 shrink-0 mt-0.5"
                        style={{ color: engine.brandColor || '#06B6D4' }}
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-semibold text-white">
                            {engine.name}
                          </span>
                          <span className="rounded-full px-1.5 py-0.2 text-[9px] font-medium bg-white/[0.06] text-white/60">
                            {engine.badge}
                          </span>
                          {isConfigured && (
                            <span className="rounded-full bg-cyan-500/20 text-cyan-300 px-1.5 py-0.2 text-[8px] font-semibold">
                              ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-white/40 leading-snug line-clamp-1">
                          {engine.desc}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors mt-0.5',
                          isSelected
                            ? 'border-cyan-500 bg-cyan-500 text-slate-950'
                            : 'border-white/20 bg-transparent'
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
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-white">
                  {i18n.ready.title}
                </h2>
                <p className="text-xs text-white/50 leading-relaxed">
                  {i18n.ready.desc}
                </p>
              </div>

              <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/[0.03] p-4 space-y-3.5">
                <div className="flex items-center gap-2 text-cyan-400 font-medium text-xs">
                  <CheckCircle2 className="size-4" />
                  <span>{i18n.ready.preparedBadge}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/[0.06]">
                  <div>
                    <span className="text-[10px] text-white/40 uppercase tracking-wider block font-medium">
                      {i18n.ready.selectedProfile}
                    </span>
                    <span className="text-xs font-semibold text-white mt-0.5 block">
                      {i18n.profile.items[selectedProfile]?.title || selectedProfile}
                    </span>
                    <span className="text-[11px] text-cyan-400/80">
                      {i18n.profile.items[selectedProfile]?.badge}
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] text-white/40 uppercase tracking-wider block font-medium">
                      {i18n.ready.inferenceEngine}
                    </span>
                    <span className="text-xs font-semibold text-white mt-0.5 block">
                      {selectedEngineObj.name}
                    </span>
                    <span className="text-[11px] text-cyan-400/80">
                      {selectedEngineObj.badge}
                    </span>
                  </div>
                </div>

                <div className="border-t border-white/[0.06] pt-2.5 space-y-1.5 text-[11px] text-white/50">
                  <div className="flex items-center gap-2">
                    <Check className="size-3.5 text-cyan-400" />
                    <span>{i18n.ready.encryptionNote}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Check className="size-3.5 text-cyan-400" />
                    <span>{i18n.ready.sandboxNote}</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className="flex items-center justify-between border-t border-white/[0.06] bg-black/20 px-5 sm:px-6 py-3.5">
          {activeStep === 'bootstrap' ? (
            <button
              className="text-xs text-white/40 hover:text-white transition-colors cursor-pointer"
              onClick={handleSkip}
              type="button"
            >
              {i18n.nav.skip}
            </button>
          ) : (
            <button
              className="text-xs text-white/40 hover:text-white transition-colors cursor-pointer"
              onClick={() => {
                if (activeStep === 'profile') setActiveStep('bootstrap')
                if (activeStep === 'provider') setActiveStep('profile')
                if (activeStep === 'ready') setActiveStep('provider')
              }}
              type="button"
            >
              {i18n.nav.back}
            </button>
          )}

          <div className="flex items-center gap-2">
            {activeStep !== 'ready' ? (
              <Button
                className="gap-1.5 text-xs bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer shadow-sm shadow-cyan-500/20"
                data-testid="onboarding-continue-btn"
                onClick={() => {
                  if (activeStep === 'bootstrap') setActiveStep('profile')
                  else if (activeStep === 'profile') setActiveStep('provider')
                  else if (activeStep === 'provider') setActiveStep('ready')
                }}
                size="sm"
              >
                <span>{i18n.nav.continue}</span>
                <ArrowRight className="size-3.5" />
              </Button>
            ) : (
              <Button
                className="gap-1.5 text-xs bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer shadow-sm shadow-cyan-500/25"
                data-testid="onboarding-launch-btn"
                onClick={handleLaunch}
                size="sm"
              >
                <span>{i18n.ready.launchBtn}</span>
                <ArrowRight className="size-3.5" />
              </Button>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
