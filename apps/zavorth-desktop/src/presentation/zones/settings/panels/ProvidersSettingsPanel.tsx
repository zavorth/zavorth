import React, { useState, useMemo } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCpu,
  IconPlug,
  IconPlus,
  IconSearch,
  IconRefresh,
  IconTrash,
  IconEye,
  IconEyeOff,
  IconCheck,
  IconAlertCircle,
  IconServer,
  IconActivity,
  IconWorld,
  IconChevronDown,
  IconChevronUp,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  $providers,
  $providersList,
  $providerStats,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
  removeCustomProvider,
  probeProviderLatency,
  probeAllProviders,
} from '@/core/providers/ProvidersBus';
import type {
  ProviderRecord,
  ProviderApiType,
  CreateCustomProviderPayload,
} from '@/core/providers/ProviderContracts';

type ProviderFilterCategory = 'all' | 'active' | 'cloud' | 'local' | 'custom';

export const ProvidersSettingsPanel: React.FC = () => {
  const providers = useStore($providersList);
  const stats = useStore($providerStats);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<ProviderFilterCategory>('all');
  const [isProbingAll, setIsProbingAll] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [expandedProviderId, setExpandedProviderId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Filtered providers
  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return providers.filter((p) => {
      // Category match
      if (filterCategory === 'active' && !p.enabled) return false;
      if (filterCategory === 'custom' && !p.isCustom) return false;
      if (filterCategory === 'local' && p.type !== 'ollama' && !p.baseUrl.includes('localhost')) return false;
      if (filterCategory === 'cloud' && (p.isCustom || p.type === 'ollama' || p.baseUrl.includes('localhost')))
        return false;

      // Text query match
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.baseUrl.toLowerCase().includes(q) ||
        p.models.some((m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
      );
    });
  }, [providers, searchQuery, filterCategory]);

  const handleProbeAll = async () => {
    setIsProbingAll(true);
    try {
      await probeAllProviders();
    } finally {
      setIsProbingAll(false);
    }
  };

  const handleProbeSingle = async (id: string) => {
    setProbingId(id);
    try {
      await probeProviderLatency(id);
    } finally {
      setProbingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-5xl mx-auto text-zv-primary font-sans">
      {/* 1. Network Telemetry Radar Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-zv-surface to-zv-canvas border border-zv-line p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-zv-accent/10 border border-zv-accent/20 text-zv-accent">
              <IconActivity size={22} className={isProbingAll ? 'animate-spin' : ''} />
            </div>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-zv-primary flex items-center gap-2">
                AI Provider Mesh & Latency Radar
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                  Live
                </span>
              </h2>
              <p className="text-xs text-zv-muted">
                Dynamic LLM orchestration, model failovers, latency metrics, and custom endpoints.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleProbeAll}
              disabled={isProbingAll}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zv-surface border border-zv-line hover:border-zv-line-accent text-xs font-medium text-zv-primary hover:text-zv-accent transition-colors disabled:opacity-50"
            >
              <IconRefresh size={14} className={isProbingAll ? 'animate-spin' : ''} />
              <span>{isProbingAll ? 'Probing Mesh...' : 'Probe Radar'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-zv-accent text-white hover:bg-zv-accent/90 text-xs font-medium shadow-sm transition-all"
            >
              <IconPlus size={14} />
              <span>Register Custom</span>
            </button>
          </div>
        </div>

        {/* Radar Telemetry Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4 pt-4 border-t border-zv-line/60">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-zv-muted font-semibold">Total Nodes</span>
            <p className="text-lg font-bold text-zv-primary">{stats.totalProviders}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-zv-muted font-semibold">Active Mesh</span>
            <p className="text-lg font-bold text-emerald-500">{stats.activeProviders}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-zv-muted font-semibold">Custom Endpoints</span>
            <p className="text-lg font-bold text-zv-accent">{stats.customProvidersCount}</p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-zv-muted font-semibold">Avg Latency</span>
            <p className="text-lg font-bold text-zv-primary">
              {stats.avgLatencyMs > 0 ? `${stats.avgLatencyMs}ms` : '—'}
            </p>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-zv-muted font-semibold">Avg TTFT</span>
            <p className="text-lg font-bold text-zv-primary">{stats.avgTtftMs > 0 ? `${stats.avgTtftMs}ms` : '—'}</p>
          </div>
        </div>
      </div>

      {/* 2. Controls & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <IconSearch size={14} className="absolute left-3 top-2.5 text-zv-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search provider by name, model, or URL..."
            className="w-full bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg pl-9 pr-3 py-1.5 text-xs text-zv-primary placeholder-zv-muted outline-none transition-colors"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 bg-zv-surface border border-zv-line rounded-lg p-1 text-xs">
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
              className={`px-2.5 py-1 rounded-md transition-colors ${
                filterCategory === cat.id
                  ? 'bg-zv-accent text-white font-medium shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Providers Cards List */}
      <div className="flex flex-col gap-3">
        {filteredProviders.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 border border-dashed border-zv-line rounded-xl text-center">
            <IconAlertCircle size={32} className="text-zv-muted mb-2" />
            <p className="text-sm font-medium text-zv-primary">No AI providers found</p>
            <p className="text-xs text-zv-muted mt-1">Try clearing your search query or registering a custom provider.</p>
          </div>
        ) : (
          filteredProviders.map((provider) => (
            <ProviderCard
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

      {/* 4. Custom Provider Registration Modal */}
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

/* ---------------- Provider Card Component ---------------- */

interface ProviderCardProps {
  readonly provider: ProviderRecord;
  readonly isProbing: boolean;
  readonly isExpanded: boolean;
  readonly onToggleExpand: () => void;
  readonly onProbe: () => void;
  readonly onToggleActive: (state: boolean) => void;
  readonly onDelete?: () => void;
}

const ProviderCard: React.FC<ProviderCardProps> = ({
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
  const [priorityInput, setPriorityInput] = useState(provider.priority);
  const [showApiKey, setShowApiKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const handleSave = () => {
    updateProviderConfig(provider.id, {
      apiKey: apiKeyInput.trim() || undefined,
      baseUrl: baseUrlInput.trim(),
      priority: Number(priorityInput) || 50,
    });
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const latencyColor =
    !provider.latencyMs || provider.latencyMs > 500
      ? 'text-amber-500 bg-amber-500/10 border-amber-500/20'
      : provider.latencyMs < 100
      ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20'
      : 'text-blue-500 bg-blue-500/10 border-blue-500/20';

  return (
    <div
      className={`rounded-xl border transition-all ${
        provider.enabled
          ? 'bg-zv-surface border-zv-line shadow-xs'
          : 'bg-zv-canvas/60 border-zv-line/40 opacity-75'
      }`}
    >
      <div className="flex items-center justify-between p-4 gap-4">
        {/* Left: Info & Badges */}
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-zv-canvas border border-zv-line text-zv-muted flex-shrink-0">
            {provider.type === 'ollama' ? (
              <IconServer size={20} className="text-cyan-500" />
            ) : provider.isCustom ? (
              <IconPlug size={20} className="text-zv-accent" />
            ) : (
              <IconCpu size={20} className="text-zv-primary" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold text-zv-primary truncate">{provider.name}</h3>
              {provider.isCustom && (
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.2 rounded bg-purple-500/10 text-purple-500 border border-purple-500/20">
                  Custom
                </span>
              )}
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-canvas text-zv-muted border border-zv-line">
                {provider.apiType}
              </span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-zv-canvas text-zv-muted border border-zv-line">
                {provider.models.length} {provider.models.length === 1 ? 'model' : 'models'}
              </span>
            </div>
            <p className="text-xs text-zv-muted truncate mt-0.5">{provider.baseUrl}</p>
          </div>
        </div>

        {/* Right: Metrics & Actions */}
        <div className="flex items-center gap-3 flex-shrink-0">
          {/* Latency Pill */}
          {provider.enabled && (
            <div className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono font-medium ${latencyColor}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${provider.status === 'ready' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span>{provider.latencyMs ? `${provider.latencyMs}ms` : '—'}</span>
            </div>
          )}

          {/* Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={provider.enabled}
            onClick={() => onToggleActive(!provider.enabled)}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              provider.enabled ? 'bg-emerald-500' : 'bg-zv-muted/30'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                provider.enabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>

          {/* Expand Settings Drawer */}
          <button
            type="button"
            onClick={onToggleExpand}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-canvas border border-transparent hover:border-zv-line transition-colors"
            title="Configure Provider"
          >
            {isExpanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
          </button>
        </div>
      </div>

      {/* Expanded Settings Drawer */}
      {isExpanded && (
        <div className="border-t border-zv-line p-4 bg-zv-canvas/40 flex flex-col gap-4 text-xs animate-in fade-in duration-150">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Base URL */}
            <div className="flex flex-col gap-1.5">
              <label className="font-medium text-zv-primary">Endpoint Base URL</label>
              <input
                type="text"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-3 py-1.5 text-xs text-zv-primary outline-none"
              />
            </div>

            {/* API Key */}
            <div className="flex flex-col gap-1.5">
              <label className="font-medium text-zv-primary">API Key / Bearer Secret</label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="sk-... or leave empty for local"
                  className="w-full bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg pl-3 pr-8 py-1.5 text-xs text-zv-primary font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-2.5 top-2 text-zv-muted hover:text-zv-primary"
                >
                  {showApiKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Priority */}
            <div className="flex flex-col gap-1.5">
              <label className="font-medium text-zv-primary">Priority (Lower number runs first)</label>
              <input
                type="number"
                value={priorityInput}
                onChange={(e) => setPriorityInput(Number(e.target.value))}
                min={1}
                max={100}
                className="w-full bg-zv-surface border border-zv-line focus:border-zv-line-accent rounded-lg px-3 py-1.5 text-xs text-zv-primary outline-none"
              />
            </div>

            {/* Chat & Models Endpoints */}
            <div className="flex flex-col gap-1.5">
              <label className="font-medium text-zv-primary">Inference Paths</label>
              <div className="text-zv-muted font-mono bg-zv-surface px-3 py-1.5 rounded-lg border border-zv-line text-[11px] truncate">
                Chat: {provider.chatPath || '/chat/completions'} | Models: {provider.modelsPath || '/models'}
              </div>
            </div>
          </div>

          {/* Model Catalog Preview */}
          <div className="flex flex-col gap-1.5">
            <label className="font-medium text-zv-primary">Available Models ({provider.models.length})</label>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar p-1 bg-zv-surface border border-zv-line rounded-lg">
              {provider.models.map((m) => (
                <span
                  key={m.id}
                  className="text-[11px] px-2 py-0.5 rounded bg-zv-canvas text-zv-primary border border-zv-line font-mono"
                >
                  {m.name || m.id}
                </span>
              ))}
            </div>
          </div>

          {/* Actions Bar */}
          <div className="flex items-center justify-between pt-2 border-t border-zv-line/60">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onProbe}
                disabled={isProbing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-surface border border-zv-line hover:border-zv-line-accent text-zv-primary text-xs font-medium transition-colors disabled:opacity-50"
              >
                <IconActivity size={14} className={isProbing ? 'animate-spin' : ''} />
                <span>{isProbing ? 'Testing...' : 'Test Connection'}</span>
              </button>

              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 text-xs font-medium transition-colors"
                >
                  <IconTrash size={14} />
                  <span>Delete Custom</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-zv-accent text-white hover:bg-zv-accent/90 text-xs font-medium shadow-xs transition-colors"
            >
              {isSaved ? <IconCheck size={14} /> : null}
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
  const [prefix, setPrefix] = useState('');
  const [chatPath, setChatPath] = useState('/chat/completions');
  const [modelsPath, setModelsPath] = useState('/models');
  const [modelsInput, setModelsInput] = useState('llama-3.1-70b, deepseek-coder');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Provider name is required');
      return;
    }
    if (!baseUrl.trim()) {
      setErrorMsg('Endpoint Base URL is required');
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
        prefix: prefix.trim() || undefined,
        chatPath: chatPath.trim() || undefined,
        modelsPath: modelsPath.trim() || undefined,
        models: modelsList.length > 0 ? modelsList : undefined,
      };

      const created = addCustomProvider(payload);
      onCreated(created);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register custom provider');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <div className="relative w-full max-w-lg bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] border border-[var(--zv-alias-border-subtle)] rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.28)] p-6 flex flex-col gap-4 font-sans animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--zv-alias-border-subtle)]">
          <div>
            <h3 className="text-base font-semibold text-[var(--zv-alias-text-primary)]">Register Custom AI Provider</h3>
            <p className="text-xs text-[var(--zv-alias-text-muted)]">Connect your own vLLM, Ollama, LM Studio, or OpenAI-compatible gateway.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] p-1.5 rounded-lg hover:bg-[var(--zv-alias-surface-hover)] transition-colors"
          >
            ✕
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 text-xs">
          {/* Architecture Selector */}
          <div className="flex flex-col gap-1.5">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">API Protocol Architecture</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setApiType('openai-compatible');
                  setChatPath('/chat/completions');
                  setModelsPath('/models');
                }}
                className={`p-3 rounded-xl border text-left transition-all ${
                  apiType === 'openai-compatible'
                    ? 'border-[var(--zv-alias-border-accent)] bg-[var(--zv-alias-surface-raised)] shadow-sm'
                    : 'border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] hover:border-[var(--zv-alias-border-default)]'
                }`}
              >
                <div className={`font-semibold text-xs ${apiType === 'openai-compatible' ? 'text-[var(--zv-alias-text-accent)]' : 'text-[var(--zv-alias-text-primary)]'}`}>
                  OpenAI Compatible
                </div>
                <div className="text-[10px] text-[var(--zv-alias-text-muted)] mt-0.5">vLLM, LocalAI, FastChat, TGI</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setApiType('custom-rest');
                  setChatPath('/generate');
                  setModelsPath('/list');
                }}
                className={`p-3 rounded-xl border text-left transition-all ${
                  apiType === 'custom-rest'
                    ? 'border-[var(--zv-alias-border-accent)] bg-[var(--zv-alias-surface-raised)] shadow-sm'
                    : 'border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] hover:border-[var(--zv-alias-border-default)]'
                }`}
              >
                <div className={`font-semibold text-xs ${apiType === 'custom-rest' ? 'text-[var(--zv-alias-text-accent)]' : 'text-[var(--zv-alias-text-primary)]'}`}>
                  Custom REST Endpoint
                </div>
                <div className="text-[10px] text-[var(--zv-alias-text-muted)] mt-0.5">Proprietary internal API or proxy</div>
              </button>
            </div>
          </div>

          {/* Name & Prefix */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Provider Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Corp Local Cluster"
                required
                className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Identifier Prefix (Optional)</label>
              <input
                type="text"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="e.g. corp/"
                className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
              />
            </div>
          </div>

          {/* Base URL */}
          <div className="flex flex-col gap-1">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Endpoint Base URL *</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://localhost:8000/v1 or https://ai.corp.internal/v1"
              required
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
            />
          </div>

          {/* Paths if Custom REST */}
          {apiType === 'custom-rest' && (
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="font-medium text-[var(--zv-alias-text-primary)]">Chat Endpoint Path</label>
                <input
                  type="text"
                  value={chatPath}
                  onChange={(e) => setChatPath(e.target.value)}
                  placeholder="/generate"
                  className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none transition-colors"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="font-medium text-[var(--zv-alias-text-primary)]">Models List Path</label>
                <input
                  type="text"
                  value={modelsPath}
                  onChange={(e) => setModelsPath(e.target.value)}
                  placeholder="/list"
                  className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none transition-colors"
                />
              </div>
            </div>
          )}

          {/* API Key */}
          <div className="flex flex-col gap-1">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Bearer / API Token (Optional for local)</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Bearer secret or leave blank"
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none transition-colors"
            />
          </div>

          {/* Models */}
          <div className="flex flex-col gap-1">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Initial Model Names (Comma-separated)</label>
            <input
              type="text"
              value={modelsInput}
              onChange={(e) => setModelsInput(e.target.value)}
              placeholder="e.g. qwen-2.5-coder-32b, deepseek-r1"
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-2 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--zv-alias-border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-secondary)] hover:text-[var(--zv-alias-text-primary)] text-xs font-medium transition-colors"
            >
              {t('action.cancel')}
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-[var(--zv-alias-border-accent)] text-white hover:opacity-90 text-xs font-medium shadow-xs transition-opacity"
            >
              Register Provider
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
