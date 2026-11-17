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
} from '@/core/providers/ProvidersBus';
import type {
  ProviderRecord,
  ProviderApiType,
  CreateCustomProviderPayload,
} from '@/core/providers/ProviderContracts';

type ProviderFilterCategory = 'all' | 'active' | 'cloud' | 'local' | 'custom';

export const ProvidersSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const providers = useStore($providersList);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<ProviderFilterCategory>('all');
  const [probingId, setProbingId] = useState<string | null>(null);
  const [expandedProviderId, setExpandedProviderId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Filtered providers list
  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return providers.filter((p) => {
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
  }, [providers, searchQuery, filterCategory]);

  const handleProbeSingle = async (id: string) => {
    setProbingId(id);
    try {
      await probeProviderLatency(id);
    } finally {
      setProbingId(null);
    }
  };

  return (
    <div className="zv-settings__panel font-sans">
      {/* 1. Header: Clean title, description, and subtle Add Provider button */}
      <div className="zv-settings__panel-header flex items-center justify-between pb-3">
        <div>
          <h2 className="zv-settings__panel-title">AI Model Providers</h2>
          <p className="zv-settings__panel-desc mt-0.5">
            Manage endpoints, API credentials, and models available for reasoning.
          </p>
        </div>
        <button
          type="button"
          data-testid="add-provider-btn"
          onClick={() => setIsCreateModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer"
        >
          <IconPlus size={13} />
          <span>Add Provider</span>
        </button>
      </div>

      {/* 2. Compact Search & Flat Category Pills */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 pb-3">
        <div className="relative flex-1 max-w-xs">
          <IconSearch size={13} className="absolute left-2.5 top-2 text-[var(--zv-alias-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search providers or models..."
            className="w-full bg-black/[0.03] dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.06] focus:border-black/20 dark:focus:border-white/20 rounded-lg pl-8 pr-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder-[var(--zv-alias-text-muted)] outline-none transition-colors"
          />
        </div>

        <div className="flex items-center gap-1 text-xs">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'active', label: 'Active' },
              { id: 'cloud', label: 'Cloud' },
              { id: 'local', label: 'Local' },
              { id: 'custom', label: 'Custom' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCategory(cat.id)}
              className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer ${
                filterCategory === cat.id
                  ? 'bg-black/10 dark:bg-white/10 text-[var(--zv-alias-text-primary)] font-medium'
                  : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Pure Flat List of Providers (Harness Studio Architecture) */}
      <div className="flex flex-col divide-y divide-black/5 dark:divide-white/[0.04]">
        {filteredProviders.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--zv-alias-text-muted)]">
            No AI providers found matching your filter.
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
  readonly onDelete?: () => void;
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

  const handleSave = () => {
    updateProviderConfig(provider.id, {
      apiKey: apiKeyInput.trim() || undefined,
      baseUrl: baseUrlInput.trim(),
    });
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const hasApiKey = Boolean(provider.apiKey && provider.apiKey.trim().length > 0);
  const isLocal = provider.type === 'ollama' || provider.baseUrl.includes('localhost');

  return (
    <div className={`py-2.5 transition-colors ${provider.enabled ? '' : 'opacity-60'}`}>
      <div className="flex items-center justify-between gap-3">
        {/* Left: Status Dot, Provider Name, Badge, Subtitle */}
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Status Dot: green if enabled and ready/has key, amber if enabled without key (unless local), gray if disabled */}
          <span
            className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
              !provider.enabled
                ? 'bg-zinc-600'
                : hasApiKey || isLocal
                ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.4)]'
                : 'bg-amber-500'
            }`}
            title={
              !provider.enabled
                ? 'Disabled'
                : hasApiKey || isLocal
                ? 'Configured & Active'
                : 'Missing API Key'
            }
          />

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)]">
              {provider.name}
            </span>

            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/[0.04] border border-black/5 dark:border-white/[0.06] text-[var(--zv-alias-text-muted)]">
              {provider.isCustom ? 'Custom' : isLocal ? 'Local' : 'Cloud'}
            </span>

            <span className="text-[11.5px] text-[var(--zv-alias-text-muted)] truncate hidden sm:inline">
              • {provider.models.length} {provider.models.length === 1 ? 'model' : 'models'}
            </span>
          </div>
        </div>

        {/* Right: Latency Metric, Clean iOS Toggle Switch, Expand Button */}
        <div className="flex items-center gap-3 shrink-0">
          {provider.enabled && provider.latencyMs ? (
            <span className="hidden sm:inline text-[11px] font-mono text-[var(--zv-alias-text-muted)]">
              {provider.latencyMs}ms
            </span>
          ) : null}

          {/* Clean Flat iOS Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={provider.enabled}
            onClick={() => onToggleActive(!provider.enabled)}
            className={`relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
              provider.enabled ? 'bg-emerald-500' : 'bg-zinc-700/60'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 mt-0.5 ml-0.5 rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${
                provider.enabled ? 'translate-x-3.5' : 'translate-x-0'
              }`}
            />
          </button>

          {/* Expand Drawer Button */}
          <button
            type="button"
            data-testid="expand-provider-btn"
            onClick={onToggleExpand}
            className="p-1 rounded-md text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            title="Configure Provider"
            aria-expanded={isExpanded}
          >
            {isExpanded ? <IconChevronUp size={15} /> : <IconChevronDown size={15} />}
          </button>
        </div>
      </div>

      {/* Inset Configuration Drawer */}
      {isExpanded && (
        <div className="mt-2.5 mb-1 p-3.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.02] border border-black/5 dark:border-white/[0.05] flex flex-col gap-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Base URL */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">Endpoint Base URL</label>
              <input
                type="text"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                className="w-full bg-black/5 dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.07] focus:border-black/20 dark:focus:border-white/20 rounded-md px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
              />
            </div>

            {/* API Key */}
            <div className="flex flex-col gap-1">
              <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">API Key / Secret (Local Vault)</label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="sk-... or leave empty for local"
                  className="w-full bg-black/5 dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.07] focus:border-black/20 dark:focus:border-white/20 rounded-md pl-2.5 pr-8 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-2 top-2 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
                >
                  {showApiKey ? <IconEyeOff size={13} /> : <IconEye size={13} />}
                </button>
              </div>
            </div>
          </div>

          {/* Model Catalog Preview */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">
              Configured Models ({provider.models.length})
            </label>
            <div className="flex flex-wrap gap-1">
              {provider.models.map((m) => (
                <span
                  key={m.id}
                  className="text-[10px] px-2 py-0.5 rounded bg-black/5 dark:bg-white/[0.04] text-[var(--zv-alias-text-secondary)] border border-black/5 dark:border-white/[0.06] font-mono"
                >
                  {m.name || m.id}
                </span>
              ))}
            </div>
          </div>

          {/* Action Row */}
          <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/[0.05]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onProbe}
                disabled={isProbing}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                {isProbing ? <IconLoader2 size={12} className="animate-spin" /> : null}
                <span>{isProbing ? 'Testing...' : 'Test Connection'}</span>
              </button>

              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-rose-500 hover:bg-rose-500/10 text-xs font-medium transition-colors cursor-pointer"
                >
                  <IconTrash size={12} />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[var(--zv-alias-text-primary)] text-[var(--zv-alias-surface-canvas)] hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer shadow-xs"
            >
              {isSaved ? <IconCheck size={12} /> : null}
              <span>{isSaved ? 'Saved' : 'Save Changes'}</span>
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

      const payload: CreateCustomProviderPayload = {
        name: name.trim(),
        apiType,
        baseUrl: baseUrl.trim(),
        apiKey: apiKey.trim() || undefined,
        models: modelsList.length > 0 ? modelsList : undefined,
      };

      const created = addCustomProvider(payload);
      onCreated(created);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register provider');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="relative w-full max-w-md bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] border border-black/10 dark:border-white/[0.08] rounded-xl shadow-2xl p-5 flex flex-col gap-4 font-sans animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-black/5 dark:border-white/[0.06]">
          <div>
            <h3 className="text-sm font-semibold text-[var(--zv-alias-text-primary)]">
              Add Custom AI Provider
            </h3>
            <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">
              Connect a local vLLM, Ollama, LM Studio, or OpenAI-compatible gateway.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={14} />
          </button>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 text-xs">
          {/* Segmented Architecture Switch */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">API Protocol Architecture</label>
            <div className="grid grid-cols-2 p-0.5 rounded-lg bg-black/5 dark:bg-white/[0.04] border border-black/5 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => setApiType('openai-compatible')}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  apiType === 'openai-compatible'
                    ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] shadow-xs'
                    : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
                }`}
              >
                OpenAI Compatible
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
                Custom REST
              </button>
            </div>
          </div>

          {/* Name */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">Provider Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. vLLM Local Server"
              required
              className="bg-black/5 dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.07] focus:border-black/20 dark:focus:border-white/20 rounded-md px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] outline-none"
            />
          </div>

          {/* Base URL */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">Endpoint Base URL *</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://localhost:8000/v1"
              required
              className="bg-black/5 dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.07] focus:border-black/20 dark:focus:border-white/20 rounded-md px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">API Key (Optional for local)</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Leave blank for local endpoints without authentication"
              className="bg-black/5 dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.07] focus:border-black/20 dark:focus:border-white/20 rounded-md px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
            />
          </div>

          {/* Models */}
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-medium text-[var(--zv-alias-text-secondary)]">Models (Comma-separated)</label>
            <input
              type="text"
              value={modelsInput}
              onChange={(e) => setModelsInput(e.target.value)}
              placeholder="llama-3.1-70b, mistral-large"
              className="bg-black/5 dark:bg-white/[0.03] border border-black/10 dark:border-white/[0.07] focus:border-black/20 dark:focus:border-white/20 rounded-md px-2.5 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/5 dark:border-white/[0.06]">
            <button
              type="button"
              data-testid="custom-provider-modal-cancel"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-md bg-[var(--zv-alias-text-primary)] text-[var(--zv-alias-surface-canvas)] hover:opacity-90 font-medium transition-opacity cursor-pointer shadow-xs"
            >
              Save Provider
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
