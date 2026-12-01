import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '@nanostores/react';
import {
  useTranslator,
  createDefaultTranslator,
  BrandIcon,
  type MessageKey,
  type Translator,
} from '@zavorth/ui';
import {
  IconPlus,
  IconSearch,
  IconTrash,
  IconEye,
  IconEyeOff,
  IconCheck,
  IconLoader2,
  IconX,
  IconBolt,
} from '@tabler/icons-react';
import {
  $providersList,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
  removeCustomProvider,
  probeProviderLatency,
} from '@/core/providers/ProvidersBus';
import {
  providerSubViewStore,
  setProviderSubView,
  type ProviderSubView,
} from '@/core/settings/SettingsBus';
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

const defaultTranslator = createDefaultTranslator();

const PROVIDER_DESCRIPTION_KEYS: Record<string, MessageKey> = {
  anthropic: 'providers.desc.anthropic',
  openai: 'providers.desc.openai',
  deepseek: 'providers.desc.deepseek',
  groq: 'providers.desc.groq',
  mistral: 'providers.desc.mistral',
  google: 'providers.desc.google',
  ollama: 'providers.desc.ollama',
  vllm: 'providers.desc.vllm',
  lmstudio: 'providers.desc.lmstudio',
  openrouter: 'providers.desc.openrouter',
  sambanova: 'providers.desc.sambanova',
  cerebras: 'providers.desc.cerebras',
  together: 'providers.desc.together',
  github: 'providers.desc.github',
  cohere: 'providers.desc.cohere',
  huggingface: 'providers.desc.huggingface',
  xai: 'providers.desc.xai',
  perplexity: 'providers.desc.perplexity',
  qwen: 'providers.desc.qwen',
  moonshot: 'providers.desc.moonshot',
  zai: 'providers.desc.zai',
  deepinfra: 'providers.desc.deepinfra',
  fireworks: 'providers.desc.fireworks',
  fal: 'providers.desc.fal',
  runway: 'providers.desc.runway',
  elevenlabs: 'providers.desc.elevenlabs',
  chutes: 'providers.desc.chutes',
};

function getProviderDescription(
  provider: ProviderRecord,
  t: Translator = defaultTranslator,
): string {
  const key = (provider.id || provider.type || '').toLowerCase();
  for (const [k, descKey] of Object.entries(PROVIDER_DESCRIPTION_KEYS)) {
    if (key.includes(k)) return t(descKey);
  }
  return provider.isCustom
    ? t('providers.desc.custom')
    : t('providers.desc.default');
}

/** Compute multimodal capability tags for a given provider based on Zavorth catalog metadata. */
export function getProviderCapabilities(
  provider: ProviderRecord,
  t: Translator = defaultTranslator,
): readonly ProviderCapabilityBadge[] {
  const caps: ProviderCapabilityBadge[] = [];
  const pType = provider.type;
  const pId = provider.id.toLowerCase();

  // All providers support core text / chat reasoning
  caps.push({ id: 'text', label: t('providers.modality.text'), tone: 'emerald' });

  // Vision / Multimodal reasoning
  if (
    ['openai', 'anthropic', 'claude', 'google', 'gemini', 'groq', 'mistral', 'github', 'xai', 'qwen', 'zai'].includes(pType) ||
    pId.includes('vision') ||
    pId.includes('omni')
  ) {
    caps.push({ id: 'vision', label: t('providers.modality.vision'), tone: 'sky' });
  }

  // Image generation
  if (
    ['openai', 'google', 'gemini', 'openrouter', 'together', 'xai', 'minimax', 'comfy', 'fal', 'deepinfra'].some(
      (k) => pId.includes(k) || pType === k,
    )
  ) {
    caps.push({ id: 'image', label: t('providers.modality.image'), tone: 'purple' });
  }

  // Video generation
  if (
    ['openai', 'google', 'gemini', 'openrouter', 'together', 'xai', 'minimax', 'runway', 'byteplus'].some(
      (k) => pId.includes(k) || pType === k,
    )
  ) {
    caps.push({ id: 'video', label: t('providers.modality.video'), tone: 'pink' });
  }

  // Voice / Audio / TTS / Transcription
  if (
    ['openai', 'google', 'gemini', 'elevenlabs', 'minimax', 'azure-speech', 'deepgram', 'mistral', 'senseaudio'].some(
      (k) => pId.includes(k) || pType === k,
    )
  ) {
    caps.push({ id: 'voice', label: t('providers.modality.audio'), tone: 'amber' });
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
    caps.push({ id: 'local', label: t('providers.modality.local'), tone: 'indigo' });
  }

  return caps;
}

export interface ProvidersSettingsPanelProps {
  readonly externalSearchQuery?: string;
}

export const ProvidersSettingsPanel: React.FC<ProvidersSettingsPanelProps> = ({
  externalSearchQuery,
}) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const subView = useStore(providerSubViewStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<ProviderFilterCategory>('all');
  const [configuringProvider, setConfiguringProvider] = useState<ProviderRecord | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const activeSearchQuery = externalSearchQuery !== undefined ? externalSearchQuery : searchQuery;

  // Filtered providers list (suppressing duplicate aliases like claude/gemini)
  const filteredProviders = useMemo(() => {
    const q = activeSearchQuery.trim().toLowerCase();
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

      if (subView === 'local' && !isLocal) return false;
      if (subView === 'custom-endpoints' && !p.isCustom) return false;
      if (subView === 'keys' && (p.isCustom || isLocal)) return false;

      const caps = getProviderCapabilities(p, t);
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
  }, [providers, activeSearchQuery, filterCategory, subView, t]);

  const subViewTabs: ReadonlyArray<{ id: ProviderSubView; label: string }> = [
    { id: 'accounts', label: t('providers.filter.all') },
    { id: 'keys', label: t('providers.modal.apiKey') },
    { id: 'custom-endpoints', label: t('providers.filter.custom') },
    { id: 'local', label: t('providers.filter.local') },
  ];

  const filterOptions: ReadonlyArray<{ id: ProviderFilterCategory; label: string }> = [
    { id: 'all', label: t('providers.filter.all') },
    { id: 'connected', label: t('providers.filter.connected') },
    { id: 'multimodal', label: t('providers.filter.multimodal') },
    { id: 'local', label: t('providers.filter.local') },
    { id: 'custom', label: t('providers.filter.custom') },
  ];

  return (
    <div className="zv-settings__panel font-sans w-full zv-animate-fade">
      {/* 1. Header: Clean title, description, and prominent Add Provider button */}
      <div className="zv-settings__panel-header flex items-center justify-between pb-3">
        <div>
          <h2 className="zv-settings__panel-title">
            {t('providers.title')}
          </h2>
          <p className="zv-settings__panel-desc mt-0.5">
            {t('providers.subtitle')}
          </p>
        </div>

        <button
          type="button"
          data-testid="add-provider-btn"
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-sm"
        >
          <IconPlus size={14} />
          <span>{t('providers.addProvider')}</span>
        </button>
      </div>

      {/* Sub-view route strip (accounts, keys, custom-endpoints, local) */}
      <div className="flex flex-wrap items-center gap-1.5 pt-2 pb-1">
        {subViewTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`providers-pview-${tab.id}`}
            onClick={() => setProviderSubView(tab.id)}
            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors cursor-pointer ${
              subView === tab.id
                ? 'bg-zv-accent-soft border-zv-line-accent text-zv-accent'
                : 'bg-zv-surface border-zv-line text-zv-muted hover:text-zv-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 2. Search (standalone only) & Sub-Filter Pills */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 pb-4">
        {externalSearchQuery === undefined ? (
          <div className="relative w-full sm:w-64">
            <IconSearch size={13} className="absolute left-2.5 top-2.5 text-zv-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('providers.searchPlaceholder')}
              className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/40 rounded-xl pl-8 pr-7 py-1.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-2 text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={t('action.clearSearch')}
              >
                <IconX size={12} />
              </button>
            )}
          </div>
        ) : (
          <div />
        )}

        {/* Filter Pills */}
        <div className="flex items-center gap-1 bg-zv-surface p-0.5 rounded-xl border border-zv-line self-start sm:self-auto">
          {filterOptions.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCategory(cat.id)}
              className={`h-6.5 px-3 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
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
            <span className="text-xs font-medium text-zv-primary">{t('providers.empty')}</span>
            <span className="text-[11px] text-zv-muted mt-1">{t('marketplace.emptyBody')}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredProviders.map((provider, idx) => (
              <ProviderCard
                key={provider.id}
                provider={provider}
                index={idx}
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
  readonly index: number;
  readonly onOpenConfigure: () => void;
  readonly onQuickToggle: (e: React.MouseEvent) => void;
}

const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  index,
  onOpenConfigure,
  onQuickToggle,
}) => {
  const t = useTranslator();
  const caps = useMemo(() => getProviderCapabilities(provider, t), [provider, t]);
  const description = useMemo(() => getProviderDescription(provider, t), [provider, t]);

  const hasApiKey = Boolean(provider.apiKey && provider.apiKey.trim().length > 0);
  const pTypeStr = provider.type as string;
  const isLocal =
    pTypeStr === 'ollama' ||
    pTypeStr === 'vllm' ||
    pTypeStr === 'lmstudio' ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1');

  const isConnected = provider.enabled && (hasApiKey || isLocal);
  const needsKey = provider.enabled && !isLocal && !hasApiKey;

  const translateCapLabel = (cap: ProviderCapabilityBadge): string => {
    switch (cap.id) {
      case 'text':
        return t('providers.modality.text');
      case 'vision':
        return t('providers.modality.vision');
      case 'image':
        return t('providers.modality.image');
      case 'video':
        return t('providers.modality.video');
      case 'voice':
        return t('providers.modality.audio');
      case 'local':
        return t('providers.modality.local');
      default:
        return cap.label;
    }
  };

  const renderCapBadge = (c: ProviderCapabilityBadge) => (
    <span
      key={c.id}
      className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-zv-canvas/80 text-zv-secondary border border-zv-line/35"
    >
      {translateCapLabel(c)}
    </span>
  );

  return (
    <div
      data-testid={`provider-card-${provider.id}`}
      onClick={onOpenConfigure}
      style={{ '--zv-stagger-index': Math.min(index, 12) } as React.CSSProperties}
      className="group relative flex items-center justify-between p-5 rounded-2xl bg-zv-surface hover:bg-zv-hover border border-zv-line/35 hover:border-zv-line/70 transition-all duration-200 cursor-pointer zv-card-elevated zv-animate-card-stagger hover:-translate-y-0.5 gap-4"
    >
      {/* Left: Brand Icon + Provider Info */}
      <div className="flex items-start gap-3.5 min-w-0 flex-1">
        <div className="shrink-0 mt-0.5 transition-transform duration-200 group-hover:scale-105">
          <BrandIcon name={provider.name || provider.id || provider.type} size={42} />
        </div>

        <div className="min-w-0 flex flex-col flex-1">
          {/* Title Row: Name + Connection Dot */}
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-zv-primary truncate">
              {provider.name}
            </span>

            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isConnected
                  ? 'bg-emerald-500 zv-animate-pulse-soft'
                  : 'bg-zv-muted/40'
              }`}
              title={
                isConnected
                  ? t('marketplace.connected')
                  : needsKey
                  ? t('providers.setupRequired')
                  : t('marketplace.disconnect')
              }
            />
          </div>

          {/* Clean Description */}
          <p className="text-xs text-zv-secondary line-clamp-2 mt-1 leading-relaxed">
            {description}
          </p>

          {/* Footer row: Zavorth Integration Attribution & Capabilities */}
          <div className="flex items-center justify-between gap-2 mt-2 text-[11px] text-zv-muted">
            <span className="shrink-0 text-zv-muted font-medium truncate">
              {isLocal
                ? `${t('providers.byAuthor', { author: 'Zavorth' })} • ${t('providers.localRuntime')}`
                : t('providers.byAuthor', { author: 'Zavorth' })}
            </span>

            {/* Modality Badges + Interactive Hover Popover for +N */}
            <div className="flex items-center gap-1 shrink-0 relative">
              {caps.slice(0, 2).map(renderCapBadge)}
              {caps.length > 2 && (
                <div className="relative group/caps">
                  <span
                    className="text-[10px] text-zv-muted font-mono px-1.5 py-0.5 rounded-md bg-zv-canvas/80 border border-zv-line/35"
                    title={caps.slice(2).map(translateCapLabel).join(', ')}
                  >
                    +{caps.length - 2}
                  </span>
                  <div
                    role="tooltip"
                    className="hidden group-hover/caps:flex items-center gap-1 absolute bottom-full right-0 mb-1.5 px-2 py-1.5 rounded-xl bg-zv-canvas border border-zv-line shadow-xl z-20 whitespace-nowrap zv-animate-menu"
                  >
                    {caps.slice(2).map(renderCapBadge)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Connect / Configure Action Button */}
      <div className="shrink-0 flex items-center gap-1.5 self-center pl-2">
        <button
          type="button"
          data-testid="expand-provider-btn"
          onClick={(e) => {
            e.stopPropagation();
            onOpenConfigure();
          }}
          title={t('marketplace.action.configure')}
          aria-label={`${t('marketplace.action.configure')} ${provider.name}`}
          className="px-2.5 py-1.5 rounded-full text-xs font-medium border border-zv-line/45 bg-zv-canvas hover:bg-zv-hover text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
        >
          {t('marketplace.action.configure')}
        </button>
        <button
          type="button"
          onClick={needsKey ? (e) => { e.stopPropagation(); onOpenConfigure(); } : onQuickToggle}
          className={`group/btn px-3.5 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
            isConnected
              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-rose-500/10 hover:text-rose-500'
              : 'bg-zv-canvas hover:bg-zv-primary hover:text-zv-canvas text-zv-primary border border-zv-line/45 hover:border-transparent shadow-xs'
          }`}
        >
          {isConnected ? (
            <>
              <IconCheck size={13} className="group-hover/btn:hidden" />
              <IconX size={13} className="hidden group-hover/btn:inline-block" />
              <span className="group-hover/btn:hidden">{t('marketplace.connected')}</span>
              <span className="hidden group-hover/btn:inline">{t('marketplace.disconnect')}</span>
            </>
          ) : needsKey ? (
            <span>{t('marketplace.action.configure')}</span>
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
  const [isTesting, setIsTesting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testOutcome, setTestOutcome] = useState<{ ok: boolean; latency?: number; error?: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const pTypeStr = provider.type as string;
  const isLocal =
    pTypeStr === 'ollama' ||
    pTypeStr === 'vllm' ||
    pTypeStr === 'lmstudio' ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1');

  const handleSave = async () => {
    setSaveError(null);
    const trimmedUrl = baseUrl.trim() || provider.baseUrl;
    const trimmedKey = apiKey.trim();
    const res = await updateProviderConfig(provider.id, {
      ...(trimmedKey ? { apiKey: trimmedKey } : {}),
      baseUrl: trimmedUrl,
    });
    if (!res.ok) {
      setBaseUrl(provider.baseUrl);
      setSaveError(t('providers.error.credentialMutationFailed'));
      return;
    }

    if (!provider.enabled && (trimmedKey || isLocal)) {
      toggleProvider(provider.id, true);
    }

    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 350);
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestOutcome(null);
    setSaveError(null);
    const trimmedKey = apiKey.trim();
    const res = await updateProviderConfig(provider.id, {
      ...(trimmedKey ? { apiKey: trimmedKey } : {}),
      baseUrl: baseUrl.trim() || provider.baseUrl,
    });
    if (!res.ok) {
      setIsTesting(false);
      setBaseUrl(provider.baseUrl);
      setSaveError(t('providers.error.credentialMutationFailed'));
      return;
    }
    const metric = await probeProviderLatency(provider.id);
    setIsTesting(false);
    setTestOutcome({
      ok: metric.isHealthy,
      latency: metric.pingMs,
      error: metric.errorMessage,
    });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm zv-animate-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-zv-canvas text-zv-primary border border-zv-line rounded-2xl shadow-2xl p-6 flex flex-col gap-5 font-sans zv-animate-modal-surface"
      >
        {/* Header: Brand Icon + Name + Close */}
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
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">
              {t('providers.modal.apiKey')}
            </label>
            <div className="relative">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={isLocal ? t('providers.modal.apiKeyPlaceholder') : 'sk-...'}
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl pl-3 pr-10 py-2 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowApiKey(!showApiKey)}
                className="absolute right-3 top-2.5 text-zv-muted hover:text-zv-primary cursor-pointer"
                aria-label={showApiKey ? t('action.hide') : t('action.show')}
              >
                {showApiKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-zv-secondary">
              {t('providers.modal.endpointUrl')}
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full bg-zv-surface border border-zv-line focus:border-zv-primary/50 rounded-xl px-3 py-2 text-xs text-zv-primary outline-none transition-colors"
            />
          </div>

          {saveError && (
            <div
              role="alert"
              data-testid="provider-save-error"
              className="flex items-center justify-between gap-2 text-[11px] font-medium px-3 py-2 rounded-xl border bg-zv-danger-soft border-zv-line text-zv-danger"
            >
              <span>{saveError}</span>
              <button
                type="button"
                data-testid="provider-save-retry"
                onClick={() => void handleSave()}
                className="px-2 py-0.5 rounded-lg border border-zv-line hover:bg-zv-hover cursor-pointer shrink-0"
              >
                {t('action.retry')}
              </button>
            </div>
          )}

          {testOutcome && (
            <div
              className={`text-[11px] font-medium px-3 py-2 rounded-xl border ${
                testOutcome.ok
                  ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500'
                  : 'bg-rose-500/10 border-rose-500/20 text-rose-500'
              }`}
            >
              {testOutcome.ok
                ? t('providers.modal.connectionOk', { latency: String(testOutcome.latency ?? 0) })
                : testOutcome.error || t('providers.modal.connectionFailed')}
            </div>
          )}
        </div>

        {/* Footer: Test Connection, Delete (if custom), Cancel & Save */}
        <div className="flex items-center justify-between pt-3 border-t border-zv-line/30 mt-1 gap-2">
          <div className="flex items-center gap-1.5">
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 text-xs font-medium transition-colors cursor-pointer"
              >
                <IconTrash size={13} />
                <span>{t('marketplace.action.delete')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleTestConnection()}
              disabled={isTesting}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-zv-secondary hover:text-zv-primary hover:bg-zv-hover text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              {isTesting ? <IconLoader2 size={13} className="animate-spin" /> : <IconBolt size={13} />}
              <span>{isTesting ? t('providers.modal.testing') : t('providers.modal.testConnection')}</span>
            </button>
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
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-sm"
            >
              {isSaved ? <IconCheck size={13} /> : null}
              <span>{isSaved ? t('providers.modal.saved') : t('providers.modal.saveChanges')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*             Minimalist Add Custom Provider Modal (OpenAI-Compatible)       */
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

  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [defaultModel, setDefaultModel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanUrl = baseUrl.trim();

    if (!cleanName) {
      setErrorMsg(t('providers.modal.errorNameRequired'));
      return;
    }

    if (!cleanUrl) {
      setErrorMsg(t('providers.modal.errorUrlRequired'));
      return;
    }

    try {
      new URL(cleanUrl);
    } catch {
      setErrorMsg(t('providers.modal.errorInvalidUrl'));
      return;
    }

    try {
      const payload: CreateCustomProviderPayload = {
        name: cleanName,
        apiType: 'openai-compatible',
        baseUrl: cleanUrl,
        apiKey: apiKey.trim() || undefined,
        models: defaultModel.trim() ? [defaultModel.trim()] : undefined,
      };

      const res = await addCustomProvider(payload);
      if (!res.ok || !res.record) {
        setErrorMsg(t('providers.modal.connectionFailed'));
        return;
      }
      onCreated(res.record);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : t('providers.modal.connectionFailed'));
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm zv-animate-modal-backdrop"
      data-testid="add-provider-modal-overlay"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md bg-zv-canvas text-zv-primary border border-zv-line/60 rounded-2xl shadow-2xl p-6 flex flex-col gap-5 font-sans zv-animate-modal-surface"
      >
        {/* Header: Title + Subtitle + Close */}
        <div className="flex items-start justify-between pb-3 border-b border-zv-line/30">
          <div>
            <h3 className="text-base font-semibold text-zv-primary">
              {t('providers.addCustomTitle')}
            </h3>
            <p className="text-xs text-zv-secondary mt-0.5 leading-relaxed">
              {t('providers.addCustomDesc')}
            </p>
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

        {errorMsg && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/10 text-rose-500 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 text-xs">
          {/* Provider Name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-medium text-zv-secondary">
              {t('providers.addModal.name')} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={t('providers.modal.customNamePlaceholder')}
              required
              autoFocus
              className="bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors border border-zv-line/40 focus:border-zv-primary/50"
            />
          </div>

          {/* Endpoint URL */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-medium text-zv-secondary">
              {t('providers.addModal.endpointUrl')} *
            </label>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={t('providers.modal.endpointPlaceholder')}
              required
              className="bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors border border-zv-line/40 focus:border-zv-primary/50"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-medium text-zv-secondary">
              {t('providers.addModal.apiKey')}
            </label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={t('providers.modal.apiKeyPlaceholder')}
              className="bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors border border-zv-line/40 focus:border-zv-primary/50"
            />
          </div>

          {/* Default Model ID */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-medium text-zv-secondary">
              {t('providers.modal.defaultModel')}
            </label>
            <input
              type="text"
              value={defaultModel}
              onChange={(e) => setDefaultModel(e.target.value)}
              placeholder={t('providers.modal.defaultModelPlaceholder')}
              className="bg-zv-surface/75 focus:bg-zv-surface rounded-xl px-3.5 py-2.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors border border-zv-line/40 focus:border-zv-primary/50"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zv-line/30 mt-1">
            <button
              type="button"
              data-testid="custom-provider-modal-cancel"
              onClick={onClose}
              className="px-3.5 py-2 rounded-full text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer text-xs"
            >
              {t('action.cancel')}
            </button>

            <button
              type="submit"
              data-testid="custom-provider-modal-submit"
              className="px-4 py-2 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 font-medium transition-opacity cursor-pointer shadow-xs text-xs"
            >
              {t('providers.addModal.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
