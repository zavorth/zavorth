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
  IconChevronDown,
} from '@tabler/icons-react';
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
    <div className="flex flex-col gap-5 p-6 max-w-4xl mx-auto text-[var(--zv-alias-text-primary)] font-sans">
      {/* 1. Refined, Minimal Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--zv-alias-border-subtle)]">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[var(--zv-alias-text-primary)]">
            Provedores de IA
          </h2>
          <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">
            Gerencie conexões de inferência, chaves de API e endpoints locais ou customizados.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleProbeAll}
            disabled={isProbingAll}
            title="Atualizar latência de todos os provedores"
            className="p-1.5 rounded-lg border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <IconRefresh size={14} className={isProbingAll ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--zv-alias-accent-solid)] text-white text-xs font-medium hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
          >
            <IconPlus size={13} />
            <span>Adicionar Provedor</span>
          </button>
        </div>
      </div>

      {/* 2. Controls: Minimal Search & Category Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 max-w-xs">
          <IconSearch size={13} className="absolute left-2.5 top-2.5 text-[var(--zv-alias-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar provedor ou modelo..."
            className="w-full bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
          />
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 bg-[var(--zv-alias-surface-sunken)] p-0.5 rounded-lg border border-[var(--zv-alias-border-subtle)] text-xs">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'active', label: 'Ativos' },
              { id: 'cloud', label: 'Nuvem' },
              { id: 'local', label: 'Local' },
              { id: 'custom', label: 'Custom' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setFilterCategory(cat.id)}
              className={`px-2.5 py-1 rounded-md transition-colors font-medium cursor-pointer ${
                filterCategory === cat.id
                  ? 'bg-[var(--zv-alias-surface-raised)] text-[var(--zv-alias-text-primary)] shadow-xs'
                  : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Refined Providers List (Clean Dividers, No Chunky Boxes) */}
      <div className="rounded-xl border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] divide-y divide-[var(--zv-alias-border-subtle)] overflow-hidden shadow-xs">
        {filteredProviders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
            <IconAlertCircle size={24} className="text-[var(--zv-alias-text-muted)] mb-2 opacity-60" />
            <p className="text-sm font-medium text-[var(--zv-alias-text-primary)]">Nenhum provedor encontrado</p>
            <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">Tente limpar o filtro de busca ou adicionar um novo provedor.</p>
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

/* ---------------- Refined Provider Row Component ---------------- */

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

  return (
    <div className="flex flex-col transition-colors">
      {/* Primary Row Header */}
      <div className="flex items-center justify-between p-3.5 hover:bg-[var(--zv-alias-surface-hover)] transition-colors gap-3">
        {/* Left: Icon & Provider Meta */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--zv-alias-surface-raised)] border border-[var(--zv-alias-border-subtle)] text-[var(--zv-alias-text-secondary)] shrink-0">
            {provider.type === 'ollama' ? (
              <IconServer size={16} className="text-cyan-600 dark:text-cyan-400" />
            ) : provider.isCustom ? (
              <IconPlug size={16} className="text-[var(--zv-alias-accent-solid)]" />
            ) : (
              <IconCpu size={16} className="text-[var(--zv-alias-text-primary)]" />
            )}
          </div>

          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-[var(--zv-alias-text-primary)] truncate">
                {provider.name}
              </span>
              {provider.isCustom && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border border-[var(--zv-alias-border-subtle)] font-medium">
                  Custom
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--zv-alias-text-muted)] truncate mt-0.5">
              {provider.baseUrl} • {provider.models.length} {provider.models.length === 1 ? 'modelo' : 'modelos'}
            </p>
          </div>
        </div>

        {/* Right: Latency, Switch & Configure Button */}
        <div className="flex items-center gap-3 shrink-0">
          {provider.enabled && (
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-mono text-[var(--zv-alias-text-muted)]">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  provider.status === 'ready' ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              <span>{provider.latencyMs ? `${provider.latencyMs}ms` : '—'}</span>
            </div>
          )}

          {/* Clean Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={provider.enabled}
            onClick={() => onToggleActive(!provider.enabled)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              provider.enabled ? 'bg-emerald-500' : 'bg-[var(--zv-alias-border-strong)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out ${
                provider.enabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>

          {/* Configure Drawer Trigger */}
          <button
            type="button"
            onClick={onToggleExpand}
            className="p-1.5 rounded-lg text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-raised)] transition-colors cursor-pointer"
            title="Configurar Provedor"
          >
            <IconChevronDown
              size={14}
              className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Expanded Configuration Drawer */}
      {isExpanded && (
        <div className="border-t border-[var(--zv-alias-border-subtle)] p-4 bg-[var(--zv-alias-surface-sunken)] flex flex-col gap-3.5 text-xs animate-in fade-in duration-150">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Base URL */}
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Endpoint Base URL</label>
              <input
                type="text"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder="https://api.openai.com/v1"
                className="w-full bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] outline-none transition-colors"
              />
            </div>

            {/* API Key */}
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Chave de API / Bearer Token</label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="sk-... ou deixe vazio para local"
                  className="w-full bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg pl-3 pr-8 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-2.5 top-2 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
                >
                  {showApiKey ? <IconEyeOff size={13} /> : <IconEye size={13} />}
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Priority */}
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Prioridade de Fallback (Menor executa primeiro)</label>
              <input
                type="number"
                value={priorityInput}
                onChange={(e) => setPriorityInput(Number(e.target.value))}
                min={1}
                max={100}
                className="w-full bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-border-accent)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] outline-none transition-colors"
              />
            </div>

            {/* Inference Paths */}
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Rotas de Inferência</label>
              <div className="text-[var(--zv-alias-text-muted)] font-mono bg-[var(--zv-alias-surface-canvas)] px-3 py-1.5 rounded-lg border border-[var(--zv-alias-border-subtle)] text-[11px] truncate">
                Chat: {provider.chatPath || '/chat/completions'} | Models: {provider.modelsPath || '/models'}
              </div>
            </div>
          </div>

          {/* Model Catalog Preview */}
          <div className="flex flex-col gap-1">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Modelos Disponíveis ({provider.models.length})</label>
            <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 bg-[var(--zv-alias-surface-canvas)] border border-[var(--zv-alias-border-subtle)] rounded-lg">
              {provider.models.map((m) => (
                <span
                  key={m.id}
                  className="text-[11px] px-2 py-0.5 rounded bg-[var(--zv-alias-surface-raised)] text-[var(--zv-alias-text-primary)] border border-[var(--zv-alias-border-subtle)] font-mono"
                >
                  {m.name || m.id}
                </span>
              ))}
            </div>
          </div>

          {/* Actions Bar */}
          <div className="flex items-center justify-between pt-2 border-t border-[var(--zv-alias-border-subtle)]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onProbe}
                disabled={isProbing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] hover:bg-[var(--zv-alias-surface-raised)] text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer disabled:opacity-50"
              >
                <IconRefresh size={12} className={isProbing ? 'animate-spin' : ''} />
                <span>{isProbing ? 'Testando...' : 'Testar Conexão'}</span>
              </button>

              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors cursor-pointer"
                >
                  <IconTrash size={12} />
                  <span>Remover Provedor</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--zv-alias-accent-solid)] text-white font-medium hover:opacity-90 transition-all cursor-pointer shadow-xs"
            >
              {isSaved ? <IconCheck size={13} /> : null}
              <span>{isSaved ? 'Configurações Salvas' : 'Salvar Alterações'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ---------------- Refined Custom Provider Modal ---------------- */

interface CreateCustomProviderModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onCreated: (record: ProviderRecord) => void;
}

const CreateCustomProviderModal: React.FC<CreateCustomProviderModalProps> = ({
  isOpen,
  onClose,
  onCreated,
}) => {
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
      setErrorMsg('O nome do provedor é obrigatório');
      return;
    }
    if (!baseUrl.trim()) {
      setErrorMsg('A URL base do endpoint é obrigatória');
      return;
    }

    try {
      const modelsList = modelsInput
        .split(',')
        .map((m) => m.trim())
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
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao registrar provedor');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="relative w-full max-w-lg bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] border border-[var(--zv-alias-border-subtle)] rounded-2xl shadow-2xl p-6 flex flex-col gap-4 font-sans animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--zv-alias-border-subtle)]">
          <div>
            <h3 className="text-sm font-semibold text-[var(--zv-alias-text-primary)]">Adicionar Provedor de IA</h3>
            <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">Conecte servidores vLLM, Ollama, LM Studio ou proxies customizados.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] p-1 rounded-md hover:bg-[var(--zv-alias-surface-hover)] transition-colors cursor-pointer"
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
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Protocolo da API</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setApiType('openai-compatible');
                  setChatPath('/chat/completions');
                  setModelsPath('/models');
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  apiType === 'openai-compatible'
                    ? 'border-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-surface-raised)] shadow-xs'
                    : 'border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] hover:border-[var(--zv-alias-border-strong)]'
                }`}
              >
                <div className={`font-semibold text-xs ${apiType === 'openai-compatible' ? 'text-[var(--zv-alias-accent-solid)]' : 'text-[var(--zv-alias-text-primary)]'}`}>
                  OpenAI Compatible
                </div>
                <div className="text-[10px] text-[var(--zv-alias-text-muted)] mt-0.5">vLLM, Ollama, LocalAI, TGI</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setApiType('custom-rest');
                  setChatPath('/generate');
                  setModelsPath('/list');
                }}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  apiType === 'custom-rest'
                    ? 'border-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-surface-raised)] shadow-xs'
                    : 'border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] hover:border-[var(--zv-alias-border-strong)]'
                }`}
              >
                <div className={`font-semibold text-xs ${apiType === 'custom-rest' ? 'text-[var(--zv-alias-accent-solid)]' : 'text-[var(--zv-alias-text-primary)]'}`}>
                  REST Personalizado
                </div>
                <div className="text-[10px] text-[var(--zv-alias-text-muted)] mt-0.5">Proxy proprietário ou rotas específicas</div>
              </button>
            </div>
          </div>

          {/* Name & Prefix */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Nome do Provedor *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Cluster Local vLLM"
                required
                className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Prefixo de Modelo (Opcional)</label>
              <input
                type="text"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder="Ex: corp/"
                className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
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
              placeholder="http://localhost:8000/v1 ou https://ai.corp.internal/v1"
              required
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
            />
          </div>

          {/* API Key */}
          <div className="flex flex-col gap-1">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Chave de API (Opcional)</label>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="sk-... ou deixe vazio para local"
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] font-mono placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
            />
          </div>

          {/* Inference Paths */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Rota de Chat</label>
              <input
                type="text"
                value={chatPath}
                onChange={(e) => setChatPath(e.target.value)}
                placeholder="/chat/completions"
                className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs font-mono text-[var(--zv-alias-text-primary)] outline-none transition-colors"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="font-medium text-[var(--zv-alias-text-primary)]">Rota de Modelos</label>
              <input
                type="text"
                value={modelsPath}
                onChange={(e) => setModelsPath(e.target.value)}
                placeholder="/models"
                className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs font-mono text-[var(--zv-alias-text-primary)] outline-none transition-colors"
              />
            </div>
          </div>

          {/* Models */}
          <div className="flex flex-col gap-1">
            <label className="font-medium text-[var(--zv-alias-text-primary)]">Modelos (Separados por vírgula)</label>
            <input
              type="text"
              value={modelsInput}
              onChange={(e) => setModelsInput(e.target.value)}
              placeholder="Ex: llama-3.1-70b, deepseek-coder"
              className="bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] focus:border-[var(--zv-alias-accent-solid)] rounded-lg px-3 py-1.5 text-xs text-[var(--zv-alias-text-primary)] placeholder:text-[var(--zv-alias-text-muted)] outline-none transition-colors"
            />
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--zv-alias-border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-[var(--zv-alias-accent-solid)] text-white text-xs font-medium hover:opacity-90 transition-opacity shadow-xs cursor-pointer"
            >
              Adicionar Provedor
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
