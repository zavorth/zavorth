import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator, BrandIcon } from '@zavorth/ui';
import {
  IconPlus,
  IconSearch,
  IconTrash,
  IconEye,
  IconEyeOff,
  IconCheck,
  IconLoader2,
  IconX,
  IconChevronDown,
} from '@tabler/icons-react';
import {
  $providersList,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
  removeCustomProvider,
} from '@/core/providers/ProvidersBus';
import type {
  ProviderRecord,
  CreateCustomProviderPayload,
} from '@/core/providers/ProviderContracts';

type ProviderFilterCategory = 'all' | 'connected' | 'multimodal' | 'local' | 'custom';

export interface ProviderCapabilityBadge {
  readonly id: string;
  readonly label: string;
  readonly tone: 'emerald' | 'sky' | 'purple' | 'pink' | 'amber' | 'indigo';
}

/** Providers that are aliases of canonical entries and should be suppressed from the primary list. */
const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

const PROVIDER_DESCRIPTIONS: Record<string, string> = {
  anthropic: 'Frontier intelligence for deep reasoning, coding, and analysis',
  openai: 'State-of-the-art multimodal reasoning, coding, and vision',
  deepseek: 'Breakthrough open-weights reasoning with DeepSeek-R1 and V3',
  groq: 'Ultra-low latency LPU engine for real-time streaming inference',
  mistral: 'Efficient, open European frontier models and specialized coders',
  google: 'Multimodal frontier models with ultra-long context windows',
  ollama: 'Local on-device inference with zero cloud dependencies or telemetry',
  vllm: 'High-throughput local LLM serving engine with PagedAttention',
  lmstudio: 'Local desktop inference runtime with cross-platform model loader',
  openrouter: 'Unified API gateway accessing hundreds of AI models worldwide',
  sambanova: 'Full-stack AI platform powered by Reconfigurable Dataflow Units',
  cerebras: "World's fastest AI inference powered by Wafer-Scale Engines",
  together: 'High-performance decentralized cloud inference and fine-tuning',
  github: 'Explore, prototype, and test frontier models directly with GitHub',
  cohere: 'Enterprise language models tailored for search, RAG, and embeddings',
  huggingface: 'Open-source community models and hosted serverless inference',
};

function getProviderDescription(provider: ProviderRecord): string {
  const key = (provider.id || provider.type || '').toLowerCase();
  for (const [k, desc] of Object.entries(PROVIDER_DESCRIPTIONS)) {
    if (key.includes(k)) return desc;
  }
  return provider.isCustom
    ? 'Custom inference endpoint for agentic workflows'
    : 'High-performance reasoning and multimodal inference endpoint';
}

/** Compute multimodal capability tags for a given provider based on Zavorth catalog metadata. */
export function getProviderCapabilities(provider: ProviderRecord): readonly ProviderCapabilityBadge[] {
  const caps: ProviderCapabilityBadge[] = [];
  const pType = provider.type;
  const pId = provider.id.toLowerCase();

  // All providers support core text / chat reasoning
  caps.push({ id: 'text', label: 'Text', tone: 'emerald' });

  // Vision / Multimodal reasoning
  if (
    ['openai', 'anthropic', 'claude', 'google', 'gemini', 'groq', 'mistral', 'github', 'xai'].includes(pType) ||
    pId.includes('vision') ||
    pId.includes('omni')
  ) {
    caps.push({ id: 'vision', label: 'Vision', tone: 'sky' });
  }

  // Image generation
  if (
    ['openai', 'google', 'gemini', 'openrouter', 'together', 'xai', 'minimax', 'comfy', 'fal', 'deepinfra'].some(
      (k) => pId.includes(k) || pType === k,
    )
  ) {
    caps.push({ id: 'image', label: 'Image', tone: 'purple' });
  }

  // Video generation
  if (
    ['openai', 'google', 'gemini', 'openrouter', 'together', 'xai', 'minimax', 'runway', 'byteplus'].some(
      (k) => pId.includes(k) || pType === k,
    )
  ) {
    caps.push({ id: 'video', label: 'Video', tone: 'pink' });
  }

  // Voice / Audio / TTS / Transcription
  if (
    ['openai', 'google', 'gemini', 'elevenlabs', 'minimax', 'azure-speech', 'deepgram', 'mistral', 'senseaudio'].some(
      (k) => pId.includes(k) || pType === k,
    )
  ) {
    caps.push({ id: 'voice', label: 'Voice', tone: 'amber' });
  }

  // Local execution runtime
  const pTypeStr = provider.type as string;
  if (
    pTypeStr === 'ollama' ||
    pTypeStr === 'vllm' ||
    pTypeStr === 'lmstudio' ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1')
  ) {
    caps.push({ id: 'local', label: 'Local', tone: 'indigo' });
  }

  return caps;
}

export const ProvidersSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const providers = useStore($providersList);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<ProviderFilterCategory>('all');
  const [configuringProvider, setConfiguringProvider] = useState<ProviderRecord | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Filtered providers list (suppressing duplicate aliases like claude/gemini)
  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return providers.filter((p) => {
      // Suppress duplicate alias records
      if (ALIAS_SUPPRESSION[p.id]) return false;

      const pTypeStr = p.type as string;
      const isLocal =
        pTypeStr === 'ollama' ||
        pTypeStr === 'vllm' ||
        pTypeStr === 'lmstudio' ||
        p.baseUrl.includes('localhost') ||
        p.baseUrl.includes('127.0.0.1');

      const caps = getProviderCapabilities(p);
      const isMultimodal = caps.some((c) => c.id === 'image' || c.id === 'video' || c.id === 'voice');

      if (filterCategory === 'connected' && !p.enabled) return false;
      if (filterCategory === 'custom' && !p.isCustom) return false;
      if (filterCategory === 'local' && !isLocal) return false;
      if (filterCategory === 'multimodal' && !isMultimodal) return false;

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.baseUrl.toLowerCase().includes(q)
      );
    });
  }, [providers, searchQuery, filterCategory]);

  return (
    <div className="zv-settings__panel font-sans w-full">
      {/* 1. Header: Clean title, description, and prominent Add Provider button */}
      <div className="zv-settings__panel-header flex items-center justify-between pb-3">
        <div>
          <h2 className="zv-settings__panel-title">
            {t('settings.tab.providers')}
          </h2>
          <p className="zv-settings__panel-desc mt-0.5">
            Configure reasoning endpoints, API credentials, and multimodal generation models.
          </p>
        </div>

        <button
          type="button"
          data-testid="add-provider-btn"
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-sm"
        >
          <IconPlus size={14} />
          <span>Add Provider</span>
        </button>
      </div>

      {/* 2. Compact Search & Clean Sub-Filter Pills */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 pb-4">
        {/* Search on left */}
        <div className="relative w-full sm:w-64">
          <IconSearch size={13} className="absolute left-2.5 top-2 text-zv-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`${t('common.search')}...`}
            className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/40 rounded-xl pl-8 pr-7 py-1.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-2 text-zv-muted hover:text-zv-primary cursor-pointer"
            >
              <IconX size={12} />
            </button>
          )}
        </div>

        {/* Filter Pills on right */}
        <div className="flex items-center gap-1 bg-zv-surface p-0.5 rounded-xl border border-zv-line self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'connected', label: 'Connected' },
              { id: 'multimodal', label: 'Multimodal' },
              { id: 'local', label: 'Local' },
              { id: 'custom', label: 'Custom' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCategory(cat.id)}
              className={`h-6.5 px-3 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer capitalize ${
                filterCategory === cat.id
                  ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Refined 2-Column Responsive Card Grid */}
      <div className="flex flex-col gap-3">
        {filteredProviders.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 border border-dashed border-zv-line rounded-2xl text-center">
            <span className="text-xs font-medium text-zv-primary">No AI providers found</span>
            <span className="text-[11px] text-zv-muted mt-1">Try adjusting your search query or category filter.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredProviders.map((provider) => (
              <ProviderCard
                key={provider.id}
                provider={provider}
                onOpenConfigure={() => setConfiguringProvider(provider)}
                onQuickToggle={(e) => {
                  e.stopPropagation();
                  toggleProvider(provider.id, !provider.enabled);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* 4. Minimalist Configure Provider Modal (No cards, no preferred model selector) */}
      {configuringProvider && (
        <ConfigureProviderModal
          provider={configuringProvider}
          onClose={() => setConfiguringProvider(null)}
          onDelete={
            configuringProvider.isCustom
              ? () => {
                  removeCustomProvider(configuringProvider.id);
                  setConfiguringProvider(null);
                }
              : undefined
          }
        />
      )}

      {/* 5. Minimalist Add Custom / Native Provider Modal */}
      {isCreateModalOpen && (
        <AddProviderModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onCreated={(record) => {
            setIsCreateModalOpen(false);
            setConfiguringProvider(record);
          }}
        />
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               Provider Card                                */
/* -------------------------------------------------------------------------- */

interface ProviderCardProps {
  readonly provider: ProviderRecord;
  readonly onOpenConfigure: () => void;
  readonly onQuickToggle: (e: React.MouseEvent) => void;
}

const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  onOpenConfigure,
  onQuickToggle,
}) => {
  const t = useTranslator();
  const caps = useMemo(() => getProviderCapabilities(provider), [provider]);
  const description = useMemo(() => getProviderDescription(provider), [provider]);

  const hasApiKey = Boolean(provider.apiKey && provider.apiKey.trim().length > 0);
  const pTypeStr = provider.type as string;
  const isLocal =
    pTypeStr === 'ollama' ||
    pTypeStr === 'vllm' ||
    pTypeStr === 'lmstudio' ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1');

  const isConnected = provider.enabled && (hasApiKey || isLocal);

  return (
    <div
      data-testid={`provider-card-${provider.id}`}
      onClick={onOpenConfigure}
      className="group relative flex items-center justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/30 hover:border-zv-line/70 transition-all duration-200 cursor-pointer shadow-sm hover:shadow-md hover:-translate-y-0.5 gap-4"
    >
      {/* Left: Brand Icon + Provider Info */}
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        <div className="shrink-0 mt-0.5">
          <BrandIcon name={provider.name || provider.id || provider.type} size={42} />
        </div>

        <div className="min-w-0 flex flex-col flex-1">
          {/* Title Row: Name + Connection Dot */}
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-zv-primary truncate">
              {provider.name}
            </span>

            {/* Connection status dot */}
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isConnected
                  ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)]'
                  : 'bg-zinc-500/40'
              }`}
              title={
                isConnected
                  ? 'Connected & Ready'
                  : provider.enabled
                  ? 'API key required'
                  : 'Disconnected'
              }
            />
          </div>

          {/* Clean Description */}
          <p className="text-xs text-zv-secondary line-clamp-2 mt-1 leading-relaxed">
            {description}
          </p>

          {/* Subtitle / Footer row: Author & Capabilities */}
          <div className="flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-zv-line/20 text-[11px] text-zv-muted">
            <span className="shrink-0 text-zv-muted font-medium">
              {isLocal
                ? 'Local runtime'
                : `by ${provider.name.replace(/\s*\(Anthropic\)/i, '').replace(/\s*\(Google\)/i, '').replace(/\s*\(local\)/i, '')}`}
            </span>

            {/* Modality Badges */}
            <div className="flex items-center gap-1 shrink-0">
              {caps.slice(0, 2).map((c) => (
                <span
                  key={c.id}
                  className={`text-[9.5px] font-medium px-1.5 py-0.2 rounded-md ${
                    c.tone === 'emerald'
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : c.tone === 'sky'
                      ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400'
                      : c.tone === 'purple'
                      ? 'bg-purple-500/10 text-purple-600 dark:text-purple-400'
                      : c.tone === 'pink'
                      ? 'bg-pink-500/10 text-pink-600 dark:text-pink-400'
                      : c.tone === 'amber'
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                      : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400'
                  }`}
                >
                  {c.label}
                </span>
              ))}
              {caps.length > 2 && (
                <span className="text-[9.5px] text-zv-muted font-mono">
                  +{caps.length - 2}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Connect / Configure Action Button */}
      <div className="shrink-0 flex items-center self-center pl-2">
        <button
          type="button"
          onClick={onQuickToggle}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
            provider.enabled
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-rose-500/10 hover:text-rose-500 hover:border-rose-500/20'
              : 'bg-zv-canvas hover:bg-zv-primary hover:text-zv-canvas text-zv-primary border border-zv-line/50 hover:border-transparent shadow-xs'
          }`}
          title={provider.enabled ? 'Click to disconnect' : 'Click to connect'}
        >
          {provider.enabled ? (
            <>
              <IconCheck size={13} />
              <span>{t('marketplace.connected')}</span>
            </>
          ) : (
            <>
              <IconPlus size={13} />
              <span>{t('marketplace.connect')}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*         Minimalist Configure Provider Modal (No Cards, No Model Chips)     */
/* -------------------------------------------------------------------------- */

interface ConfigureModalProps {
  readonly provider: ProviderRecord;
  readonly onClose: () => void;
  readonly onDelete?: () => void;
}

const ConfigureProviderModal: React.FC<ConfigureModalProps> = ({
  provider,
  onClose,
  onDelete,
}) => {
  const t = useTranslator();
  const [apiKey, setApiKey] = useState(provider.apiKey || '');
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const pTypeStr = provider.type as string;
  const isLocal =
    pTypeStr === 'ollama' ||
    pTypeStr === 'vllm' ||
    pTypeStr === 'lmstudio' ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1');

  const handleSave = () => {
    updateProviderConfig(provider.id, {
      apiKey: apiKey.trim() || undefined,
      baseUrl: baseUrl.trim(),
    });

    if (!provider.enabled && (apiKey.trim() || isLocal)) {
      toggleProvider(provider.id, true);
    }

    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 400);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-md bg-zv-canvas text-zv-primary border border-zv-line rounded-2xl shadow-2xl p-6 flex flex-col gap-5 font-sans animate-in zoom-in-95 duration-150">
        {/* Header: Brand Icon + Name + Close (Minimalist, no redundant subtitles) */}
        <div className="flex items-center justify-between pb-3 border-b border-zv-line/30">
          <div className="flex items-center gap-3">
            <BrandIcon name={provider.name || provider.id || provider.type} size={36} />
            <h3 className="text-base font-semibold text-zv-primary">
              {provider.name}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-zv-muted hover:text-zv-primary p-1 rounded-lg hover:bg-zv-hover transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Minimalist Form (No nested cards) */}
        <div className="flex flex-col gap-4 text-xs">
          {/* API Key */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">
              API Key
            </label>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={isLocal ? 'Optional for local runtimes' : 'sk-...'}
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl pl-3 pr-10 py-2 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3 top-2.5 text-zv-muted hover:text-zv-primary cursor-pointer"
                title={showApiKey ? 'Hide key' : 'Show key'}
              >
                {showApiKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
              </button>
            </div>
          </div>

          {/* Endpoint URL (editable for custom providers or local runtimes) */}
          {(provider.isCustom || isLocal) && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-zv-secondary">
                Endpoint URL
              </label>
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary outline-none transition-colors"
              />
            </div>
          )}
        </div>

        {/* Footer: Delete (if custom), Cancel and Save */}
        <div className="flex items-center justify-between pt-3 border-t border-zv-line/30 mt-1">
          <div>
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-medium transition-colors cursor-pointer"
              >
                <IconTrash size={13} />
                <span>Delete</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer text-xs"
            >
              {t('action.cancel')}
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-sm"
            >
              {isSaved ? <IconCheck size={13} /> : null}
              <span>{isSaved ? 'Saved' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                  Minimalist Add Provider Modal                             */
/* -------------------------------------------------------------------------- */

interface AddProviderModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onCreated: (record: ProviderRecord) => void;
}

/** Pre-defined supported agent providers from Zavorth's internal capability matrix. */
const ZAVORTH_SUPPORTED_PROVIDERS = [
  { id: 'custom-openai', name: 'OpenAI-Compatible (Custom)', baseUrl: 'https://api.example.com/v1' },
  { id: 'xai', name: 'xAI (Grok)', baseUrl: 'https://api.x.ai/v1' },
  { id: 'perplexity', name: 'Perplexity AI', baseUrl: 'https://api.perplexity.ai' },
  { id: 'qwen', name: 'Alibaba Qwen', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'moonshot', name: 'Moonshot / Kimi', baseUrl: 'https://api.moonshot.cn/v1' },
  { id: 'zai', name: 'Z.AI / GLM (Zhipu)', baseUrl: 'https://api.z.ai/api/coding/paas/v4' },
  { id: 'deepinfra', name: 'DeepInfra', baseUrl: 'https://api.deepinfra.com/v1/openai' },
  { id: 'fireworks', name: 'Fireworks AI', baseUrl: 'https://api.fireworks.ai/inference/v1' },
  { id: 'fal', name: 'Fal.ai (Media)', baseUrl: 'https://queue.fal.run' },
  { id: 'runway', name: 'Runway (Video)', baseUrl: 'https://api.runwayml.com/v1' },
  { id: 'elevenlabs', name: 'ElevenLabs (Voice)', baseUrl: 'https://api.elevenlabs.io/v1' },
  { id: 'chutes', name: 'Chutes', baseUrl: 'https://chutes.ai/v1' },
] as const;

const AddProviderModal: React.FC<AddProviderModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const t = useTranslator();

  // Form states
  const [selectedTemplate, setSelectedTemplate] = useState<string>('custom-openai');
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplate(templateId);
    const found = ZAVORTH_SUPPORTED_PROVIDERS.find((p) => p.id === templateId);
    if (found && templateId !== 'custom-openai') {
      setName(found.name);
      setBaseUrl(found.baseUrl);
    } else {
      setName('');
      setBaseUrl('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Provider name is required.');
      return;
    }
    if (!baseUrl.trim()) {
      setErrorMsg('Endpoint URL is required.');
      return;
    }

    try {
      const payload: CreateCustomProviderPayload = {
        name: name.trim(),
        apiType: 'openai-compatible',
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
      };

      const created = addCustomProvider(payload);
      onCreated(created);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register provider.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-md bg-zv-canvas text-zv-primary border border-zv-line rounded-2xl shadow-2xl p-6 flex flex-col gap-5 font-sans animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zv-line/30">
          <h3 className="text-base font-semibold text-zv-primary">
            Add AI Provider
          </h3>

          <button
            type="button"
            onClick={onClose}
            className="text-zv-muted hover:text-zv-primary p-1 rounded-lg hover:bg-zv-hover transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={16} />
          </button>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 text-xs">
          {/* Provider Type Selection */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">Provider Type</label>
            <div className="relative">
              <select
                value={selectedTemplate}
                onChange={(e) => handleTemplateChange(e.target.value)}
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary outline-none transition-colors appearance-none cursor-pointer"
              >
                {ZAVORTH_SUPPORTED_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id} className="bg-zv-surface text-zv-primary">
                    {p.name}
                  </option>
                ))}
              </select>
              <IconChevronDown size={14} className="absolute right-3 top-2.5 text-zv-muted pointer-events-none" />
            </div>
          </div>

          {/* Provider Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">Provider Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. My Private Gateway"
              required
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary outline-none transition-colors"
            />
          </div>

          {/* Endpoint Base URL */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">Endpoint URL *</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.your-endpoint.com/v1"
              required
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary outline-none transition-colors"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">API Key (Optional for local)</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-... or leave blank if unauthenticated"
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary outline-none transition-colors"
            />
          </div>

          {/* Action Row */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zv-line/30 mt-1">
            <button
              type="button"
              data-testid="custom-provider-modal-cancel"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer text-xs"
            >
              {t('action.cancel')}
            </button>

            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 font-medium transition-opacity cursor-pointer shadow-sm text-xs"
            >
              Save Provider
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
