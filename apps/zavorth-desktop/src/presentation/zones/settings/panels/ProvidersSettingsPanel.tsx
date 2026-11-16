import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCpu,
  IconServer,
  IconRadio,
  IconRefresh,
  IconPlus,
  IconCheck,
  IconTrash,
  IconSearch,
  IconChevronDown,
  IconChevronUp,
  IconEye,
  IconEyeOff,
  IconExternalLink,
  IconAlertTriangle,
  IconShieldLock,
  IconSettings,
} from '@tabler/icons-react';

import {
  $providersList,
  $filteredProviders,
  $providerTelemetryStats,
  $isProbingRadar,
  $providerSearchQuery,
  $providerStatusFilter,
  toggleProviderEnabled,
  updateProviderConfig,
  createCustomProvider,
  deleteCustomProvider,
  probeProviderLatency,
  probeAllProvidersLatency,
  type ProviderRecord,
  type CustomProviderPayload,
  type ProviderConnectionStatus,
} from '../../../core/providers/ProvidersBus';

export const ProvidersSettingsPanel: React.FC = () => {
  const providers = useStore($filteredProviders);
  const telemetry = useStore($providerTelemetryStats);
  const isProbing = useStore($isProbingRadar);
  const searchQuery = useStore($providerSearchQuery);
  const statusFilter = useStore($providerStatusFilter);

  const [expandedProviderId, setExpandedProviderId] = useState<string | null>(null);
  const [apiKeyDrafts, setApiKeyDrafts] = useState<Record<string, string>>({});
  const [showApiKey, setShowApiKey] = useState<Record<string, boolean>>({});
  const [baseUrlDrafts, setBaseUrlDrafts] = useState<Record<string, string>>({});
  const [probingId, setProbingId] = useState<string | null>(null);

  // Custom Provider Modal State
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customType, setCustomType] = useState<'openai-compatible' | 'custom-rest'>('openai-compatible');
  const [customBaseUrl, setCustomBaseUrl] = useState('http://localhost:8000/v1');
  const [customChatPath, setCustomChatPath] = useState('/chat/completions');
  const [customModelsPath, setCustomModelsPath] = useState('/models');
  const [customApiKey, setCustomApiKey] = useState('');
  const [customDefaultModel, setCustomDefaultModel] = useState('');
  const [customModelsList, setCustomModelsList] = useState('');
  const [customNotice, setCustomNotice] = useState<string | null>(null);

  const handleToggle = (id: string, currentEnabled: boolean) => {
    toggleProviderEnabled(id, !currentEnabled);
  };

  const handleProbe = async (id: string) => {
    setProbingId(id);
    try {
      await probeProviderLatency(id);
    } finally {
      setProbingId(null);
    }
  };

  const handleSaveConfig = (provider: ProviderRecord) => {
    const updates: Partial<ProviderRecord> = {};
    if (apiKeyDrafts[provider.id] !== undefined) {
      updates.apiKey = apiKeyDrafts[provider.id];
    }
    if (baseUrlDrafts[provider.id] !== undefined && baseUrlDrafts[provider.id].trim()) {
      updates.baseUrl = baseUrlDrafts[provider.id].trim();
    }
    updateProviderConfig(provider.id, updates);
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customBaseUrl.trim() || !customDefaultModel.trim()) {
      setCustomNotice('Please complete all required fields.');
      return;
    }

    const models = customModelsList
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: CustomProviderPayload = {
      name: customName.trim(),
      type: customType,
      baseUrl: customBaseUrl.trim(),
      chatPath: customType === 'custom-rest' ? customChatPath.trim() : undefined,
      modelsPath: customType === 'custom-rest' ? customModelsPath.trim() : undefined,
      apiKey: customApiKey.trim() || undefined,
      defaultModel: customDefaultModel.trim(),
      models: models.length > 0 ? models : [customDefaultModel.trim()],
    };

    createCustomProvider(payload);
    setIsAddModalOpen(false);

    // Reset Form
    setCustomName('');
    setCustomBaseUrl('http://localhost:8000/v1');
    setCustomDefaultModel('');
    setCustomModelsList('');
    setCustomApiKey('');
    setCustomNotice(null);
  };

  const renderStatusBadge = (status: ProviderConnectionStatus, enabled: boolean) => {
    if (!enabled) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-zv-sunken text-zv-muted border border-zv-line uppercase">
          <span className="size-1.5 rounded-full bg-neutral-500" />
          Disabled
        </span>
      );
    }

    switch (status) {
      case 'optimal':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 uppercase">
            <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Optimal
          </span>
        );
      case 'moderate':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 uppercase">
            <span className="size-1.5 rounded-full bg-amber-400" />
            Moderate
          </span>
        );
      case 'slow':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 uppercase">
            <span className="size-1.5 rounded-full bg-rose-400" />
            High Latency
          </span>
        );
      case 'rate-limited':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20 uppercase">
            <span className="size-1.5 rounded-full bg-purple-400" />
            Rate Limited
          </span>
        );
      case 'offline':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-zv-sunken text-zv-muted border border-zv-line uppercase">
            <span className="size-1.5 rounded-full bg-neutral-500" />
            Offline
          </span>
        );
    }
  };

  return (
    <div data-testid="providers-settings-panel" className="flex-1 flex flex-col p-6 overflow-y-auto bg-zv-canvas text-zv-primary text-[12px] select-text gap-6">
      {/* 1. Header & Live Latency Radar */}
      <div className="flex flex-col gap-4 pb-5 border-b border-zv-line">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-zv-primary flex items-center gap-2">
              <IconRadio size={18} className="text-zv-accent animate-pulse" />
              <span>AI Providers &amp; Execution Endpoints</span>
            </h2>
            <p className="text-[12px] text-zv-muted mt-0.5">
              Agnostic provider mesh dynamically connecting local hardware nodes and cloud endpoints with zero vendor lock-in.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => probeAllProvidersLatency()}
              disabled={isProbing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-raised hover:bg-zv-hover border border-zv-line text-zv-primary text-[11.5px] font-medium transition-colors cursor-pointer shadow-xs disabled:opacity-50"
              title="Ping all active endpoints"
            >
              <IconRefresh size={13} className={isProbing ? 'animate-spin' : ''} />
              <span>{isProbing ? 'Probing Latency...' : 'Probe All Endpoints'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-accent hover:bg-zv-accent/90 text-white text-[11.5px] font-medium transition-colors cursor-pointer shadow-sm"
              title="Register custom OpenAI-compatible or REST provider"
            >
              <IconPlus size={14} />
              <span>Add Custom Provider</span>
            </button>
          </div>
        </div>

        {/* Telemetry Stat Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-zv-raised border border-zv-line flex flex-col gap-1 shadow-xs">
            <span className="text-[10px] font-mono text-zv-muted uppercase tracking-wider">Active Endpoints</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold font-mono text-zv-primary">{telemetry.activeCount}</span>
              <span className="text-[11px] text-zv-muted">/ {telemetry.totalCount} total</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-zv-raised border border-zv-line flex flex-col gap-1 shadow-xs">
            <span className="text-[10px] font-mono text-zv-muted uppercase tracking-wider">Optimal Health</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold font-mono text-emerald-400">{telemetry.optimalCount}</span>
              <span className="text-[11px] text-zv-muted">&le; 180ms</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-zv-raised border border-zv-line flex flex-col gap-1 shadow-xs">
            <span className="text-[10px] font-mono text-zv-muted uppercase tracking-wider">Average Network Ping</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold font-mono text-sky-400">{telemetry.averageLatencyMs}</span>
              <span className="text-[11px] text-zv-muted">ms TTFT</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-zv-raised border border-zv-line flex flex-col gap-1 shadow-xs">
            <span className="text-[10px] font-mono text-zv-muted uppercase tracking-wider">Local &amp; Custom Nodes</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-[18px] font-bold font-mono text-purple-400">
                {providers.filter((p) => p.isCustom || p.type === 'ollama').length}
              </span>
              <span className="text-[11px] text-zv-muted">sovereign</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Search & Filter Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <IconSearch size={13} className="absolute left-3 top-2.5 text-zv-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => $providerSearchQuery.set(e.target.value)}
            placeholder="Search providers, models or endpoints..."
            className="w-full pl-8 pr-3 py-1.5 text-[11.5px] bg-zv-sunken border border-zv-line rounded-lg text-zv-primary placeholder-zv-muted outline-hidden focus:border-zv-accent"
          />
        </div>

        <div className="flex items-center gap-1 bg-zv-sunken p-0.5 rounded-lg border border-zv-line text-[11px]">
          {(['all', 'connected', 'custom', 'local'] as const).map((filterKey) => (
            <button
              key={filterKey}
              type="button"
              onClick={() => $providerStatusFilter.set(filterKey)}
              className={`px-2.5 py-1 rounded-md capitalize transition-all cursor-pointer ${
                statusFilter === filterKey
                  ? 'bg-zv-accent text-white font-semibold shadow-xs'
                  : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              {filterKey === 'all'
                ? 'All Providers'
                : filterKey === 'connected'
                ? 'Connected'
                : filterKey === 'custom'
                ? 'Custom'
                : 'Local Nodes'}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Dynamic Providers List */}
      <div className="flex flex-col gap-3">
        {providers.length === 0 ? (
          <div className="p-8 text-center text-zv-muted bg-zv-raised/40 rounded-xl border border-zv-line font-mono">
            No AI providers match your current filter.
          </div>
        ) : (
          providers.map((p) => {
            const isExpanded = expandedProviderId === p.id;
            const isProbingThis = probingId === p.id;

            return (
              <div
                key={p.id}
                data-testid={`provider-card-${p.id}`}
                className={`rounded-xl border transition-all ${
                  p.enabled
                    ? 'bg-zv-raised border-zv-line shadow-xs'
                    : 'bg-zv-raised/40 border-zv-line/60 opacity-75'
                }`}
              >
                {/* Main Provider Row */}
                <div className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-10 rounded-xl bg-zv-sunken border border-zv-line flex items-center justify-center shrink-0">
                      {p.isCustom ? (
                        <IconCpu size={20} className="text-purple-400" />
                      ) : p.type === 'ollama' ? (
                        <IconServer size={20} className="text-emerald-400" />
                      ) : (
                        <IconCpu size={20} className="text-zv-accent" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-zv-primary text-[13px]">{p.name}</span>
                        {p.isCustom && (
                          <span className="px-1.5 py-0.2 rounded text-[9.5px] font-mono uppercase bg-purple-500/10 text-purple-400 border border-purple-500/20">
                            Custom Node
                          </span>
                        )}
                        <span className="px-1.5 py-0.2 rounded text-[9.5px] font-mono text-zv-muted bg-zv-sunken border border-zv-line uppercase">
                          {p.apiFormat}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-0.5 text-[11px] text-zv-muted font-mono truncate">
                        <span className="truncate max-w-sm">{p.baseUrl}</span>
                        <span>&bull;</span>
                        <span>{p.models.length} models</span>
                        {p.defaultModel && (
                          <>
                            <span>&bull;</span>
                            <span className="text-zv-primary">Default: {p.defaultModel}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {p.latencyMs && p.enabled && (
                      <span className="text-[11px] font-mono text-zv-muted bg-zv-sunken px-2 py-0.5 rounded border border-zv-line">
                        {p.latencyMs}ms
                      </span>
                    )}

                    {renderStatusBadge(p.status, p.enabled)}

                    {/* Enable Switch */}
                    <button
                      type="button"
                      onClick={() => handleToggle(p.id, p.enabled)}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        p.enabled ? 'bg-zv-accent' : 'bg-zv-sunken'
                      }`}
                      role="switch"
                      aria-checked={p.enabled}
                      title={p.enabled ? 'Disable Provider' : 'Enable Provider'}
                    >
                      <span
                        className={`pointer-events-none inline-block size-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          p.enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>

                    {/* Quick Probe Ping */}
                    <button
                      type="button"
                      onClick={() => handleProbe(p.id)}
                      disabled={!p.enabled || isProbingThis}
                      className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-40"
                      title="Probe latency"
                    >
                      <IconRefresh size={14} className={isProbingThis ? 'animate-spin' : ''} />
                    </button>

                    {/* Expand Details / Config */}
                    <button
                      type="button"
                      onClick={() => setExpandedProviderId(isExpanded ? null : p.id)}
                      className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                      title={isExpanded ? 'Collapse config' : 'Configure credentials'}
                    >
                      <IconSettings size={14} />
                    </button>

                    {/* Delete if custom */}
                    {p.isCustom && (
                      <button
                        type="button"
                        onClick={() => deleteCustomProvider(p.id)}
                        className="p-1.5 rounded-lg text-zv-muted hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title="Delete custom provider"
                      >
                        <IconTrash size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Configuration Drawer */}
                {isExpanded && (
                  <div className="px-5 pb-5 pt-2 border-t border-zv-line/60 bg-zv-sunken/30 flex flex-col gap-4 animate-in slide-in-from-top-1 duration-150">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* API Key */}
                      <div>
                        <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                          API Key / Authentication Token:
                        </label>
                        <div className="relative">
                          <input
                            type={showApiKey[p.id] ? 'text' : 'password'}
                            value={apiKeyDrafts[p.id] ?? p.apiKey ?? ''}
                            onChange={(e) =>
                              setApiKeyDrafts({ ...apiKeyDrafts, [p.id]: e.target.value })
                            }
                            placeholder="Enter API key or leave blank for local"
                            className="w-full pl-3 pr-8 py-1.5 text-[11.5px] font-mono bg-zv-canvas border border-zv-line rounded-lg text-zv-primary placeholder-zv-muted outline-hidden focus:border-zv-accent"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setShowApiKey({ ...showApiKey, [p.id]: !showApiKey[p.id] })
                            }
                            className="absolute right-2 top-2 text-zv-muted hover:text-zv-primary"
                          >
                            {showApiKey[p.id] ? <IconEyeOff size={13} /> : <IconEye size={13} />}
                          </button>
                        </div>
                      </div>

                      {/* Base URL Override */}
                      <div>
                        <label className="text-[11px] font-semibold text-zv-muted block mb-1">
                          Base Endpoint URL:
                        </label>
                        <input
                          type="text"
                          value={baseUrlDrafts[p.id] ?? p.baseUrl}
                          onChange={(e) =>
                            setBaseUrlDrafts({ ...baseUrlDrafts, [p.id]: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-[11.5px] font-mono bg-zv-canvas border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                        />
                      </div>
                    </div>

                    {/* Models Catalog for this provider */}
                    <div>
                      <span className="text-[11px] font-semibold text-zv-muted block mb-1.5">
                        Registered Models ({p.models.length}):
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {p.models.map((m) => (
                          <span
                            key={m.id}
                            className={`px-2 py-1 rounded-md text-[10.5px] font-mono border ${
                              m.id === p.defaultModel
                                ? 'bg-zv-accent/15 text-zv-accent border-zv-accent/30 font-semibold'
                                : 'bg-zv-canvas text-zv-muted border-zv-line'
                            }`}
                          >
                            {m.name}
                            {m.contextLength && (
                              <span className="opacity-60 ml-1">({Math.round(m.contextLength / 1000)}k)</span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-zv-line/40">
                      <button
                        type="button"
                        onClick={() => handleSaveConfig(p)}
                        className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zv-accent text-white text-[11px] font-medium hover:bg-zv-accent/90 cursor-pointer shadow-xs"
                      >
                        <IconCheck size={13} />
                        <span>Save Provider Config</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 4. Add Custom Provider Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div
            className="w-full max-w-lg bg-zv-canvas border border-zv-line rounded-2xl shadow-zv-xl p-6 flex flex-col gap-4 text-zv-primary"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zv-line">
              <div className="flex items-center gap-2">
                <IconCpu size={18} className="text-purple-400" />
                <h3 className="text-[14px] font-bold">Register Custom AI Provider</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded text-zv-muted hover:text-zv-primary"
              >
                &times;
              </button>
            </div>

            {customNotice && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[11px] flex items-center gap-2">
                <IconAlertTriangle size={14} className="shrink-0" />
                <span>{customNotice}</span>
              </div>
            )}

            <form onSubmit={handleCreateCustom} className="flex flex-col gap-3.5 text-[11.5px]">
              <div>
                <label className="font-semibold text-zv-muted block mb-1">Provider Display Name *</label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="e.g. Local vLLM Server or Private Proxy"
                  className="w-full px-3 py-1.5 bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                />
              </div>

              <div>
                <label className="font-semibold text-zv-muted block mb-1">Architecture Format *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCustomType('openai-compatible');
                      setCustomChatPath('/chat/completions');
                      setCustomModelsPath('/models');
                    }}
                    className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 cursor-pointer ${
                      customType === 'openai-compatible'
                        ? 'bg-zv-raised border-zv-accent text-zv-primary shadow-xs ring-1 ring-zv-accent'
                        : 'bg-zv-sunken border-zv-line text-zv-muted'
                    }`}
                  >
                    <span className="font-semibold text-[11.5px]">OpenAI-Compatible</span>
                    <span className="text-[10px] opacity-75">/chat/completions &amp; /models</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCustomType('custom-rest')}
                    className={`p-2.5 rounded-xl border text-left flex flex-col gap-0.5 cursor-pointer ${
                      customType === 'custom-rest'
                        ? 'bg-zv-raised border-zv-accent text-zv-primary shadow-xs ring-1 ring-zv-accent'
                        : 'bg-zv-sunken border-zv-line text-zv-muted'
                    }`}
                  >
                    <span className="font-semibold text-[11.5px]">Custom REST Endpoint</span>
                    <span className="text-[10px] opacity-75">Configurable paths &amp; format</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="font-semibold text-zv-muted block mb-1">Base URL *</label>
                <input
                  type="text"
                  required
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="http://localhost:8000/v1"
                  className="w-full px-3 py-1.5 font-mono bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                />
              </div>

              {customType === 'custom-rest' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-semibold text-zv-muted block mb-1">Chat Path</label>
                    <input
                      type="text"
                      value={customChatPath}
                      onChange={(e) => setCustomChatPath(e.target.value)}
                      placeholder="/v1/chat"
                      className="w-full px-3 py-1.5 font-mono bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-zv-muted block mb-1">Models Path</label>
                    <input
                      type="text"
                      value={customModelsPath}
                      onChange={(e) => setCustomModelsPath(e.target.value)}
                      placeholder="/v1/models"
                      className="w-full px-3 py-1.5 font-mono bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="font-semibold text-zv-muted block mb-1">API Key / Bearer Token</label>
                <input
                  type="password"
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder="Optional for local offline models"
                  className="w-full px-3 py-1.5 font-mono bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-zv-muted block mb-1">Default Model Name *</label>
                  <input
                    type="text"
                    required
                    value={customDefaultModel}
                    onChange={(e) => setCustomDefaultModel(e.target.value)}
                    placeholder="e.g. meta-llama/Llama-3.3-70B"
                    className="w-full px-3 py-1.5 font-mono bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                  />
                </div>
                <div>
                  <label className="font-semibold text-zv-muted block mb-1">Other Models (comma-separated)</label>
                  <input
                    type="text"
                    value={customModelsList}
                    onChange={(e) => setCustomModelsList(e.target.value)}
                    placeholder="model-1, model-2"
                    className="w-full px-3 py-1.5 font-mono bg-zv-sunken border border-zv-line rounded-lg text-zv-primary outline-hidden focus:border-zv-accent"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zv-line mt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-zv-line hover:bg-zv-hover text-zv-muted hover:text-zv-primary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-zv-accent text-white font-medium hover:bg-zv-accent/90 shadow-sm cursor-pointer"
                >
                  <IconCheck size={14} />
                  <span>Register Provider</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
