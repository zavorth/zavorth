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
  IconSettings,
  IconSparkles,
  IconActivity,
  IconServer,
  IconExternalLink,
} from '@tabler/icons-react';
import {
  $providersList,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
  removeCustomProvider,
  probeProviderLatency,
} from '@/core/providers/ProvidersBus';
import type {
  ProviderRecord,
  ProviderApiType,
  CreateCustomProviderPayload,
} from '@/core/providers/ProviderContracts';

type ProviderFilterCategory = 'all' | 'connected' | 'multimodal' | 'local' | 'custom';

export interface ProviderCapabilityBadge {
  readonly id: string;
  readonly label: string;
  readonly tone: 'emerald' | 'sky' | 'purple' | 'pink' | 'amber' | 'indigo';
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
  if (
    provider.type === 'ollama' ||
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
  const [probingId, setProbingId] = useState<string | null>(null);
  const [configuringProvider, setConfiguringProvider] = useState<ProviderRecord | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Filtered providers list
  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return providers.filter((p) => {
      const isLocal = p.type === 'ollama' || p.baseUrl.includes('localhost') || p.baseUrl.includes('127.0.0.1');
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
        p.baseUrl.toLowerCase().includes(q) ||
        p.models.some((m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      );
    });
  }, [providers, searchQuery, filterCategory]);

  const handleProbe = async (id: string) => {
    setProbingId(id);
    try {
      await probeProviderLatency(id);
    } finally {
      setProbingId(null);
    }
  };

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
            placeholder="Search providers or models..."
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

      {/* 3. Plump, Refined 2-Column Responsive Card Grid (Matching Connectors Architecture) */}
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
                isProbing={probingId === provider.id}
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

      {/* 4. Configure Provider Modal / Drawer */}
      {configuringProvider && (
        <ConfigureProviderModal
          provider={configuringProvider}
          isProbing={probingId === configuringProvider.id}
          onClose={() => setConfiguringProvider(null)}
          onProbe={() => handleProbe(configuringProvider.id)}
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

      {/* 5. Add Custom Provider Modal (OpenAI-Compatible & Advanced REST Tabs) */}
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
  readonly isProbing: boolean;
  readonly onOpenConfigure: () => void;
  readonly onQuickToggle: (e: React.MouseEvent) => void;
}

const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  isProbing,
  onOpenConfigure,
  onQuickToggle,
}) => {
  const t = useTranslator();
  const caps = useMemo(() => getProviderCapabilities(provider), [provider]);

  const hasApiKey = Boolean(provider.apiKey && provider.apiKey.trim().length > 0);
  const isLocal = provider.type === 'ollama' || provider.baseUrl.includes('localhost') || provider.baseUrl.includes('127.0.0.1');
  const isConnected = provider.enabled && (hasApiKey || isLocal);

  // Clean hostname for endpoint display
  const hostDisplay = useMemo(() => {
    try {
      const url = new URL(provider.baseUrl);
      return url.hostname;
    } catch {
      return provider.baseUrl || 'endpoint';
    }
  }, [provider.baseUrl]);

  return (
    <div
      data-testid={`provider-card-${provider.id}`}
      onClick={onOpenConfigure}
      className="group relative flex items-center justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/30 hover:border-zv-line/60 transition-all duration-200 cursor-pointer shadow-sm hover:shadow-md hover:-translate-y-0.5 gap-4"
    >
      {/* Left: Brand Icon + Provider Info */}
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <div className="shrink-0">
          <BrandIcon name={provider.id || provider.type} size={42} />
        </div>

        <div className="min-w-0 flex flex-col flex-1">
          {/* Title Row: Name + Connection Dot + Capabilities */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-sm text-zv-primary truncate">
              {provider.name}
            </span>

            {/* Status indicator dot */}
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !provider.enabled
                  ? 'bg-zinc-500'
                  : isConnected
                  ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.4)]'
                  : 'bg-amber-500'
              }`}
              title={
                !provider.enabled
                  ? 'Disabled'
                  : isConnected
                  ? 'Connected & Active'
                  : 'Requires API key'
              }
            />

            {/* Modality Badges */}
            <div className="flex items-center gap-1 ml-1">
              {caps.slice(0, 3).map((c) => (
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
              {caps.length > 3 && (
                <span className="text-[9.5px] text-zv-muted font-mono">
                  +{caps.length - 3}
                </span>
              )}
            </div>
          </div>

          {/* Subtitle / Details */}
          <p className="text-xs text-zv-secondary truncate mt-1 leading-relaxed">
            {provider.models.length} {provider.models.length === 1 ? 'model' : 'models'} available • {hostDisplay}
          </p>

          {/* Latency & Protocol Row */}
          <div className="flex items-center gap-2 mt-1.5 text-[11px] text-zv-muted">
            <span className="capitalize">{provider.isCustom ? 'Custom Provider' : isLocal ? 'Local Runtime' : 'Cloud API'}</span>
            {provider.enabled && provider.latencyMs ? (
              <span>• {provider.latencyMs}ms ping</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Right: Connect / Configure Action Button */}
      <div className="shrink-0 flex items-center">
        <button
          type="button"
          onClick={onQuickToggle}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
            provider.enabled
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-rose-500/10 hover:text-rose-500'
              : 'bg-zv-canvas hover:bg-zv-primary hover:text-zv-canvas text-zv-primary border border-zv-line/40 hover:border-transparent shadow-xs'
          }`}
          title={provider.enabled ? 'Click to disconnect' : 'Click to connect'}
        >
          {isProbing ? (
            <IconLoader2 size={13} className="animate-spin" />
          ) : provider.enabled ? (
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
/*                       Configure Provider Modal / Drawer                    */
/* -------------------------------------------------------------------------- */

interface ConfigureModalProps {
  readonly provider: ProviderRecord;
  readonly isProbing: boolean;
  readonly onClose: () => void;
  readonly onProbe: () => void;
  readonly onDelete?: () => void;
}

const ConfigureProviderModal: React.FC<ConfigureModalProps> = ({
  provider,
  isProbing,
  onClose,
  onProbe,
  onDelete,
}) => {
  const t = useTranslator();
  const [apiKey, setApiKey] = useState(provider.apiKey || '');
  const [baseUrl, setBaseUrl] = useState(provider.baseUrl);
  const [selectedDefaultModel, setSelectedDefaultModel] = useState<string>(
    provider.models[0]?.id || '',
  );
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const caps = useMemo(() => getProviderCapabilities(provider), [provider]);

  const handleSave = () => {
    updateProviderConfig(provider.id, {
      apiKey: apiKey.trim() || undefined,
      baseUrl: baseUrl.trim(),
    });
    // Ensure enabled when configured with API key
    if (!provider.enabled && (apiKey.trim() || provider.type === 'ollama' || baseUrl.includes('localhost'))) {
      toggleProvider(provider.id, true);
    }
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg bg-zv-canvas text-zv-primary border border-zv-line rounded-2xl shadow-2xl p-6 flex flex-col gap-5 font-sans animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zv-line">
          <div className="flex items-center gap-3">
            <BrandIcon name={provider.id || provider.type} size={40} />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-zv-primary">
                  {provider.name}
                </h3>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zv-surface border border-zv-line text-zv-muted">
                  {provider.isCustom ? 'Custom' : provider.apiType}
                </span>
              </div>
              <p className="text-xs text-zv-muted mt-0.5">
                Configure connection credentials, endpoint routing, and default models.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-zv-muted hover:text-zv-primary p-1 rounded-lg hover:bg-zv-hover transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Multimodal Capabilities Ledger */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-zv-secondary">Supported Modalities</label>
          <div className="flex flex-wrap gap-1.5">
            {caps.map((c) => (
              <span
                key={c.id}
                className={`text-[11px] font-medium px-2 py-0.5 rounded-lg ${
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
          </div>
        </div>

        {/* Inputs */}
        <div className="flex flex-col gap-3 text-xs">
          {/* Base URL */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-zv-secondary">Endpoint Base URL</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary font-mono outline-none transition-colors"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-zv-secondary">API Key / Access Token</label>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-... or leave empty for local endpoints"
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl pl-3 pr-10 py-2 text-xs text-zv-primary font-mono outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3 top-2.5 text-zv-muted hover:text-zv-primary cursor-pointer"
              >
                {showApiKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
              </button>
            </div>
            <p className="text-[11px] text-zv-muted mt-0.5">
              Credentials are encrypted and stored solely in your local secure vault.
            </p>
          </div>

          {/* Models Selection */}
          <div className="flex flex-col gap-1 mt-1">
            <label className="text-xs font-medium text-zv-secondary">
              Available Models ({provider.models.length})
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl bg-zv-surface/50 border border-zv-line">
              {provider.models.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedDefaultModel(m.id)}
                  className={`text-[10.5px] px-2.5 py-1 rounded-lg font-mono transition-all cursor-pointer ${
                    selectedDefaultModel === m.id
                      ? 'bg-zv-primary text-zv-canvas font-semibold shadow-xs'
                      : 'bg-zv-surface text-zv-secondary border border-zv-line/40 hover:text-zv-primary'
                  }`}
                >
                  {m.name || m.id}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer: Live Probe Test, Enable Toggle, and Save */}
        <div className="flex items-center justify-between pt-4 border-t border-zv-line mt-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onProbe}
              disabled={isProbing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zv-line hover:bg-zv-hover text-zv-secondary hover:text-zv-primary text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {isProbing ? <IconLoader2 size={13} className="animate-spin" /> : <IconActivity size={13} />}
              <span>{isProbing ? 'Testing...' : 'Test Latency'}</span>
            </button>

            {provider.latencyMs ? (
              <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                {provider.latencyMs}ms
              </span>
            ) : null}

            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-medium transition-colors cursor-pointer ml-1"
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
/*                     Add AI Provider Modal (Dual Tab)                       */
/* -------------------------------------------------------------------------- */

interface AddProviderModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onCreated: (record: ProviderRecord) => void;
}

const AddProviderModal: React.FC<AddProviderModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const t = useTranslator();
  const [tabMode, setTabMode] = useState<'openai' | 'advanced'>('openai');

  // Form states
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [modelsInput, setModelsInput] = useState('llama-3.3-70b, deepseek-coder');
  const [prefix, setPrefix] = useState('');
  const [chatPath, setChatPath] = useState('/chat/completions');
  const [modelsPath, setModelsPath] = useState('/models');
  const [customHeaders, setCustomHeaders] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Provider name is required.');
      return;
    }
    if (!baseUrl.trim()) {
      setErrorMsg('Endpoint Base URL is required.');
      return;
    }

    try {
      const modelsList = modelsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      let parsedHeaders: Record<string, string> | undefined;
      if (tabMode === 'advanced' && customHeaders.trim()) {
        try {
          parsedHeaders = JSON.parse(customHeaders.trim()) as Record<string, string>;
        } catch {
          setErrorMsg('Custom headers must be a valid JSON object e.g. {"X-Auth": "token"}.');
          return;
        }
      }

      const payload: CreateCustomProviderPayload = {
        name: name.trim(),
        apiType: tabMode === 'openai' ? 'openai-compatible' : 'custom-rest',
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        prefix: prefix.trim() || undefined,
        chatPath: tabMode === 'advanced' ? chatPath.trim() : undefined,
        modelsPath: tabMode === 'advanced' ? modelsPath.trim() : undefined,
        customHeaders: parsedHeaders,
        models: modelsList.length > 0 ? modelsList : undefined,
      };

      const created = addCustomProvider(payload);
      onCreated(created);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register provider.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="relative w-full max-w-md bg-zv-canvas text-zv-primary border border-zv-line rounded-2xl shadow-2xl p-6 flex flex-col gap-4 font-sans animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zv-line">
          <div>
            <h3 className="text-base font-bold text-zv-primary">
              Add AI Model Provider
            </h3>
            <p className="text-xs text-zv-muted mt-0.5">
              Connect a local vLLM, Ollama instance, or sovereign OpenAI gateway.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-zv-muted hover:text-zv-primary p-1 rounded-lg hover:bg-zv-hover transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Dual Mode Switch: Standard (OpenAI-Compatible) vs Advanced */}
        <div className="grid grid-cols-2 p-1 rounded-xl bg-zv-surface border border-zv-line text-xs font-medium">
          <button
            type="button"
            onClick={() => setTabMode('openai')}
            className={`py-1.5 rounded-lg transition-all cursor-pointer ${
              tabMode === 'openai'
                ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            OpenAI-Compatible
          </button>

          <button
            type="button"
            onClick={() => setTabMode('advanced')}
            className={`py-1.5 rounded-lg transition-all cursor-pointer ${
              tabMode === 'advanced'
                ? 'bg-zv-canvas text-zv-primary shadow-xs font-semibold'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            Advanced REST
          </button>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-xs">
          {/* Provider Name */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-zv-secondary">Provider Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Local vLLM Server"
              required
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-1.5 text-xs text-zv-primary outline-none transition-colors"
            />
          </div>

          {/* Endpoint Base URL */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-zv-secondary">Endpoint Base URL *</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://localhost:8000/v1"
              required
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-1.5 text-xs text-zv-primary font-mono outline-none transition-colors"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-zv-secondary">API Key (Optional for local)</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Leave blank for unauthenticated local endpoints"
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-1.5 text-xs text-zv-primary font-mono outline-none transition-colors"
            />
          </div>

          {/* Models */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-zv-secondary">Models (Comma-separated)</label>
            <input
              type="text"
              value={modelsInput}
              onChange={(e) => setModelsInput(e.target.value)}
              placeholder="llama-3.3-70b, deepseek-v3"
              className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-1.5 text-xs text-zv-primary font-mono outline-none transition-colors"
            />
          </div>

          {/* Advanced fields if tabMode === 'advanced' */}
          {tabMode === 'advanced' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-zv-secondary">Chat Path</label>
                  <input
                    type="text"
                    value={chatPath}
                    onChange={(e) => setChatPath(e.target.value)}
                    placeholder="/chat/completions"
                    className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-2.5 py-1.5 text-xs text-zv-primary font-mono outline-none transition-colors"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-zv-secondary">Models Path</label>
                  <input
                    type="text"
                    value={modelsPath}
                    onChange={(e) => setModelsPath(e.target.value)}
                    placeholder="/models"
                    className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-2.5 py-1.5 text-xs text-zv-primary font-mono outline-none transition-colors"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-zv-secondary">Custom Headers (JSON)</label>
                <input
                  type="text"
                  value={customHeaders}
                  onChange={(e) => setCustomHeaders(e.target.value)}
                  placeholder='{"X-Custom-Auth": "secret"}'
                  className="bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-1.5 text-xs text-zv-primary font-mono outline-none transition-colors"
                />
              </div>
            </>
          )}

          {/* Action Row */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zv-line mt-1">
            <button
              type="button"
              data-testid="custom-provider-modal-cancel"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer text-xs"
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
