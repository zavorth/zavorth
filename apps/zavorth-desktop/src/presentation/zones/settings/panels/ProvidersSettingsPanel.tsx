import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  IconPlus,
  IconSearch,
  IconTrash,
  IconEye,
  IconEyeOff,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconLoader2,
  IconX,
} from '@tabler/icons-react';
import {
  $providersList,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
  removeCustomProvider,
  probeProviderLatency,
  probeAllProviders,
} from '@/core/providers/ProvidersBus';
import { providerSubViewStore, setProviderSubView, type ProviderSubView } from '@/core/settings/SettingsBus';
import type {
  ProviderRecord,
  ProviderApiType,
  CreateCustomProviderPayload,
} from '@/core/providers/ProviderContracts';
import { ProviderOAuthAccountsSection } from './ProviderOAuthAccountsSection';
import { ProviderRadarAndFoldersSection } from './CockpitOpsSection';

type ProviderFilterCategory = 'all' | 'active' | 'cloud' | 'local' | 'custom';

/** Renders a minimal brand/protocol monogram icon */
function ProviderBrandIcon({ provider }: { readonly provider: ProviderRecord }) {
  const name = provider.name.toLowerCase();
  let monogram = provider.name.slice(0, 2).toUpperCase();
  let bgClass = 'bg-[var(--zv-alias-surface-raised)] text-[var(--zv-alias-text-secondary)] border border-[var(--zv-alias-border-subtle)]';

  if (name.includes('anthropic') || name.includes('claude')) {
    monogram = 'AN';
    bgClass = 'bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)] border border-[var(--zv-alias-border-warning)]';
  } else if (name.includes('openai') || name.includes('gpt')) {
    monogram = 'OA';
    bgClass = 'bg-[var(--zv-alias-success-soft)] text-[var(--zv-alias-text-success)] border border-[var(--zv-alias-border-success)]';
  } else if (name.includes('deepseek')) {
    monogram = 'DS';
    bgClass = 'bg-[var(--zv-alias-info-soft)] text-[var(--zv-alias-text-info)] border border-[var(--zv-alias-border-info)]';
  } else if (name.includes('groq')) {
    monogram = 'GQ';
    bgClass = 'bg-[var(--zv-alias-warning-soft)] text-[var(--zv-alias-text-warning)] border border-[var(--zv-alias-border-warning)]';
  } else if (name.includes('ollama')) {
    monogram = 'OL';
    bgClass = 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-secondary)] border border-[var(--zv-alias-border-subtle)]';
  } else if (name.includes('mistral')) {
    monogram = 'MS';
    bgClass = 'bg-[var(--zv-alias-danger-soft)] text-[var(--zv-alias-text-danger)] border border-[var(--zv-alias-border-danger)]';
  } else if (name.includes('gemini') || name.includes('google')) {
    monogram = 'GO';
    bgClass = 'bg-[var(--zv-alias-violet-soft)] text-[var(--zv-alias-text-violet)] border border-[var(--zv-alias-border-violet)]';
  }

  return (
    <div
      className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold tracking-tight shrink-0 select-none ${bgClass}`}
    >
      {monogram}
    </div>
  );
}

export const ProvidersSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const subView = useStore(providerSubViewStore);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<ProviderFilterCategory>('all');
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probingAll, setProbingAll] = useState(false);
  const [expandedProviderId, setExpandedProviderId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Filtered providers list
  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return providers.filter((p) => {
      if (subView === 'local' && p.type !== 'ollama' && !p.baseUrl.includes('localhost')) return false;
      if (subView === 'custom-endpoints' && !p.isCustom) return false;
      if (filterCategory === 'active' && !p.enabled) return false;
      if (filterCategory === 'custom' && !p.isCustom) return false;
      if (filterCategory === 'local' && p.type !== 'ollama' && !p.baseUrl.includes('localhost')) return false;
      if (filterCategory === 'cloud' && (p.isCustom || p.type === 'ollama' || p.baseUrl.includes('localhost'))) {
        return false;
      }

      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.baseUrl.toLowerCase().includes(q) ||
        p.models.some((m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      );
    });
  }, [providers, searchQuery, filterCategory, subView]);

  const handleProbeSingle = async (id: string) => {
    setProbingId(id);
    try {
      await probeProviderLatency(id);
    } finally {
      setProbingId(null);
    }
  };

  const handleProbeAll = async () => {
    setProbingAll(true);
    try {
      await probeAllProviders();
    } finally {
      setProbingAll(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 p-6 max-w-4xl mx-auto text-[var(--zv-alias-text-primary)] font-sans">
      {/* 1. Header: Clean title and quiet Add button */}
      <div className="flex items-center justify-between pb-4 border-b border-[var(--zv-alias-border-subtle)]">
        <div>
          <h2 className="text-base font-semibold text-[var(--zv-alias-text-primary)]">{t('providers.title')}</h2>
          <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">
            {t('providers.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="probe-all-providers-btn"
            disabled={probingAll}
            onClick={() => void handleProbeAll()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {probingAll ? <IconLoader2 size={13} className="animate-spin" /> : null}
            <span>{t('providers.probeAll')}</span>
          </button>
          <button
            type="button"
            data-testid="add-provider-btn"
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--zv-alias-text-primary)] text-[var(--zv-alias-surface-canvas)] hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-xs"
          >
            <IconPlus size={14} />
            <span>{t('providers.addCustom')}</span>
          </button>
        </div>
      </div>

      {/* Sub-views (`?pview=`) */}
      <div className="flex flex-wrap items-center gap-1 text-[11px]">
        {(
          [
            { id: 'accounts', label: t('providers.pview.accounts') },
            { id: 'keys', label: t('providers.pview.keys') },
            { id: 'custom-endpoints', label: t('providers.pview.customEndpoints') },
            { id: 'local', label: t('providers.pview.local') },
          ] as ReadonlyArray<{ id: ProviderSubView; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`providers-pview-${tab.id}`}
            onClick={() => setProviderSubView(tab.id)}
            className={`px-2 py-1 rounded border cursor-pointer ${
              subView === tab.id
                ? 'border-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-accent-soft)] font-medium'
                : 'border-[var(--zv-alias-border-subtle)] text-[var(--zv-alias-text-muted)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 2. Search & Segmented Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <IconSearch size={14} className="absolute left-3 top-2.5 text-[var(--zv-alias-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('providers.searchPlaceholder')}
            aria-label={t('providers.title')}
            className="w-full bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg pl-9 pr-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder:[var(--zv-alias-text-muted)] outline-none transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 bg-[var(--zv-alias-surface-sunken)] p-1 rounded-lg border border-[var(--zv-alias-border-subtle)] text-xs">
          {(
            [
              { id: 'all', label: t('providers.pview.overview') },
              { id: 'active', label: t('providers.configured') },
              { id: 'cloud', label: t('providers.pview.accounts') },
              { id: 'local', label: t('providers.pview.local') },
              { id: 'custom', label: t('providers.pview.customEndpoints') },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCategory(cat.id)}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                filterCategory === cat.id
                  ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs border border-[var(--zv-alias-border-subtle)]'
                  : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {subView === 'accounts' && <ProviderOAuthAccountsSection />}

      {subView === 'local' && <ProviderRadarAndFoldersSection />}

      {/* 3. Divided List of Providers */}
      <div className="rounded-xl border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] divide-y divide-[var(--zv-alias-border-subtle)] overflow-hidden">
        {filteredProviders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--zv-alias-text-muted)]">
            {t('providers.noModels')}
          </div>
        ) : (
          filteredProviders.map((provider) => (
            <ProviderRow
              key={provider.id}
              provider={provider}
              isProbing={probingId === provider.id}
              isExpanded={expandedProviderId === provider.id}
              onToggleExpand={() =>
                setExpandedProviderId((prev) => (prev === provider.id ? null : provider.id))
              }
              onProbe={() => handleProbeSingle(provider.id)}
              onToggleActive={(state) => toggleProvider(provider.id, state)}
              onDelete={provider.isCustom ? () => removeCustomProvider(provider.id) : undefined}
            />
          ))
        )}
      </div>

      {/* 4. Modal: Register Custom Provider */}
      {isCreateModalOpen && (
        <CreateCustomProviderModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onCreated={(record) => {
            setIsCreateModalOpen(false);
            setExpandedProviderId(record.id);
          }}
        />
      )}
    </div>
  );
};

/* ---------------- Provider Row Component ---------------- */

interface ProviderRowProps {
  readonly provider: ProviderRecord;
  readonly isProbing: boolean;
  readonly isExpanded: boolean;
  readonly onToggleExpand: () => void;
  readonly onProbe: () => void;
  readonly onToggleActive: (state: boolean) => void;
  readonly onDelete?: () => Promise<{ readonly ok: boolean; readonly errorCode?: string }>;
}

const ProviderRow: React.FC<ProviderRowProps> = ({
  provider,
  isProbing,
  isExpanded,
  onToggleExpand,
  onProbe,
  onToggleActive,
  onDelete,
}) => {
  const [apiKeyInput, setApiKeyInput] = useState(provider.apiKey || '');
  const [baseUrlInput, setBaseUrlInput] = useState(provider.baseUrl);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const t = useTranslator();

  const handleDelete = async () => {
    if (!onDelete) return;
    setIsSaving(true);
    setSaveError(null);
    const result = await onDelete();
    setIsSaving(false);
    if (!result.ok) setSaveError(t('providers.secretMutationFailed'));
  };

  const handleSave = async () => {
    setIsSaving(true);
    setIsSaved(false);
    setSaveError(null);
    const apiKey = apiKeyInput.trim();
    const result = await updateProviderConfig(provider.id, {
      ...(apiKey === (provider.apiKey ?? '') ? {} : { apiKey }),
      baseUrl: baseUrlInput.trim(),
    });
    setIsSaving(false);
    if (!result.ok) {
      setBaseUrlInput(provider.baseUrl);
      setSaveError(t('providers.secretMutationFailed'));
      return;
    }
    setApiKeyInput(apiKey);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  return (
    <div className={`transition-colors ${provider.enabled ? '' : 'opacity-60 bg-[var(--zv-alias-surface-sunken)]/20'}`}>
      <div className="flex items-center justify-between px-4 py-3 gap-3">
        {/* Left: Monogram Icon and Name/URL */}
        <div className="flex items-center gap-3 min-w-0">
          <ProviderBrandIcon provider={provider} />

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)] truncate">
                {provider.name}
              </span>
              {provider.isCustom && (
                <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                  {t('providers.pview.customEndpoints')}
                </span>
              )}
              <span className="text-[11px] text-[var(--zv-alias-text-muted)]">
                • {t('providers.modelsCount', { count: provider.models.length })}
              </span>
            </div>
            <p className="text-[11.5px] text-[var(--zv-alias-text-muted)] font-mono truncate mt-0.5">
              {provider.baseUrl}
            </p>
          </div>
        </div>

        {/* Right: Latency Dot, Toggle Switch, Expand Button */}
        <div className="flex items-center gap-3 shrink-0">
          {provider.enabled && (
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  provider.status === 'ready'
                    ? 'bg-[var(--zv-alias-success-solid)]'
                    : 'bg-[var(--zv-alias-warning-solid)]'
                }`}
              />
              <span>{provider.latencyMs ? `${provider.latencyMs}ms` : t('providers.configured')}</span>
            </div>
          )}

          {/* Clean Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={provider.enabled}
            onClick={() => onToggleActive(!provider.enabled)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              provider.enabled
                ? 'bg-[var(--zv-alias-success-solid)]'
                : 'bg-[var(--zv-alias-border-default)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                provider.enabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>

          {/* Expand Drawer Button */}
          <button
            type="button"
            data-testid="expand-provider-btn"
            onClick={onToggleExpand}
            className="p-1 rounded-md text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors cursor-pointer"
            title={t('providers.title')}
            aria-expanded={isExpanded}
          >
            {isExpanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
          </button>
        </div>
      </div>

      {/* Expanded Drawer */}
      {isExpanded && (
        <div className="p-4 bg-[var(--zv-alias-surface-sunken)]/40 border-t border-[var(--zv-alias-border-subtle)] flex flex-col gap-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Base URL */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">{t('providers.baseUrlLabel')}</label>
              <input
                type="text"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                className="w-full bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
              />
            </div>

            {/* API Key */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">{t('providers.apiKeyLabel')}</label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={t('vault.valuePlaceholder')}
                  className="w-full bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg pl-2.5 pr-8 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-2 top-2 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
                >
                  {showApiKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                </button>
              </div>
            </div>
          </div>

          {/* Model Catalog Preview */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">
              {t('providers.modelsCount', { count: provider.models.length })}
            </label>
            <div className="flex flex-wrap gap-1">
              {provider.models.map((m) => (
                <span
                  key={m.id}
                  className="text-[10.5px] px-2 py-0.5 rounded bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-secondary)] border border-[var(--zv-alias-border-subtle)] font-mono"
                >
                  {m.name || m.id}
                </span>
              ))}
            </div>
          </div>

          {saveError && (
            <div role="alert" data-testid="provider-save-error" className="flex items-center justify-between text-[var(--zv-alias-text-danger)]">
              <span>{saveError}</span>
              <button
                type="button"
                data-testid="provider-save-retry"
                onClick={() => void handleSave()}
                className="underline font-medium cursor-pointer ml-2"
              >
                {t('action.retry')}
              </button>
            </div>
          )}

          {/* Action Row */}
          <div className="flex items-center justify-between pt-2 border-t border-[var(--zv-alias-border-subtle)]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onProbe}
                disabled={isProbing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {isProbing ? <IconLoader2 size={13} className="animate-spin" /> : null}
                <span>{t('settings.connections.probe')}</span>
              </button>

              {onDelete && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[var(--zv-alias-text-danger)] hover:bg-[var(--zv-alias-danger-soft)] text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  <IconTrash size={13} />
                  <span>{t('vault.removeAria')}</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[var(--zv-alias-text-primary)] text-[var(--zv-alias-surface-canvas)] hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-xs disabled:opacity-50"
            >
              {isSaved ? <IconCheck size={13} /> : null}
              <span>{isSaved ? t('providers.saved') : t('providers.saveChanges')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ---------------- Create Custom Provider Modal ---------------- */

interface CreateCustomModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onCreated: (record: ProviderRecord) => void;
}

const CreateCustomProviderModal: React.FC<CreateCustomModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
  const t = useTranslator();
  const [name, setName] = useState('');
  const [apiType, setApiType] = useState<ProviderApiType>('openai-compatible');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [modelsInput, setModelsInput] = useState('llama-3.1-70b, deepseek-coder');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg(t('providers.registerFailed'));
      return;
    }
    if (!baseUrl.trim()) {
      setErrorMsg(t('providers.registerFailed'));
      return;
    }

    try {
      const modelsList = modelsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const payload: CreateCustomProviderPayload = {
        name: name.trim(),
        apiType,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        models: modelsList.length > 0 ? modelsList : undefined,
      };

      const result = await addCustomProvider(payload);
      if (!result.ok || !result.record) {
        setErrorMsg(t('providers.secretMutationFailed'));
        return;
      }
      onCreated(result.record);
    } catch {
      setErrorMsg(t('providers.registerFailed'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="relative w-full max-w-md bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] border border-[var(--zv-alias-border-subtle)] rounded-xl shadow-2xl p-5 flex flex-col gap-4 font-sans animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--zv-alias-border-subtle)]">
          <div>
            <h3 className="text-sm font-semibold text-[var(--zv-alias-text-primary)]">
              {t('providers.customTitle')}
            </h3>
            <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">
              {t('providers.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] p-1 rounded-md hover:bg-[var(--zv-alias-surface-hover)] transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={14} />
          </button>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-[var(--zv-alias-danger-soft)] border border-[var(--zv-alias-border-danger)] text-[var(--zv-alias-text-danger)] text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-3 text-xs">
          {/* Segmented Architecture Switch */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">API</label>
            <div className="grid grid-cols-2 p-0.5 rounded-lg bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)]">
              <button
                type="button"
                onClick={() => setApiType('openai-compatible')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  apiType === 'openai-compatible'
                    ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] shadow-xs'
                    : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
                }`}
              >
                OpenAI
              </button>
              <button
                type="button"
                onClick={() => setApiType('custom-rest')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  apiType === 'custom-rest'
                    ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] shadow-xs'
                    : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
                }`}
              >
                REST
              </button>
            </div>
          </div>

          {/* Name */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">{t('providers.customNamePlaceholder')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('providers.customIdPlaceholder')}
              required
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] outline-none"
            />
          </div>

          {/* Base URL */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">{t('providers.baseUrlLabel')}</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://localhost:8000/v1"
              required
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">{t('providers.apiKeyLabel')}</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={t('vault.valuePlaceholder')}
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
            />
          </div>

          {/* Models */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">{t('providers.customModelsPlaceholder')}</label>
            <input
              type="text"
              value={modelsInput}
              onChange={(e) => setModelsInput(e.target.value)}
              placeholder="llama-3.1-70b, mistral-large"
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--zv-alias-border-subtle)]">
            <button
              type="button"
              data-testid="custom-provider-modal-cancel"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-[var(--zv-alias-text-primary)] text-[var(--zv-alias-surface-canvas)] hover:opacity-90 font-medium transition-opacity cursor-pointer shadow-xs"
            >
              {t('action.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
