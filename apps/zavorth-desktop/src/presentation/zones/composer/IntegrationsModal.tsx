import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconPlus,
  IconChevronRight,
  IconArrowLeft,
  IconEye,
  IconEyeOff,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $providersList,
  toggleProvider,
  updateProviderConfig,
  addCustomProvider,
} from '../../../core/providers/ProvidersBus';
import type { ProviderRecord } from '../../../core/providers/ProviderContracts';
import { ProviderIcon } from './ProviderIcons';

export interface IntegrationsModalProps {
  readonly onClose: () => void;
  readonly onOpenManageModels?: () => void;
}

interface CatalogEntry {
  readonly id: string;
  readonly name: string;
}

const POPULAR_CATALOG: readonly CatalogEntry[] = [
  { id: 'anthropic', name: 'Anthropic' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'google', name: 'Google AI' },
  { id: 'deepseek', name: 'DeepSeek' },
  { id: 'ollama', name: 'Ollama (local)' },
  { id: 'vllm', name: 'vLLM' },
  { id: 'lmstudio', name: 'LM Studio' },
  { id: 'openrouter', name: 'OpenRouter' },
  { id: 'groq', name: 'Groq' },
  { id: 'mistral', name: 'Mistral' },
  { id: 'github', name: 'GitHub Models' },
];

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

function isLocalRuntime(provider: ProviderRecord): boolean {
  const typeStr = String(provider.type);
  return (
    typeStr === 'ollama' ||
    typeStr === 'vllm' ||
    typeStr === 'lmstudio' ||
    provider.baseUrl.includes('localhost') ||
    provider.baseUrl.includes('127.0.0.1')
  );
}

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({ onClose }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [isCreatingCustom, setIsCreatingCustom] = useState(false);

  // Inline edit state
  const [draftApiKey, setDraftApiKey] = useState('');
  const [draftBaseUrl, setDraftBaseUrl] = useState('');
  const [draftEnabled, setDraftEnabled] = useState(true);
  const [showKey, setShowKey] = useState(false);

  // Custom provider draft state
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customKey, setCustomKey] = useState('');
  const [customModels, setCustomModels] = useState('');

  const canonicalProviders = useMemo(() => {
    return providers.filter((p) => !ALIAS_SUPPRESSION[p.id]);
  }, [providers]);

  const isProviderConnected = (p: ProviderRecord): boolean => {
    const hasKey = Boolean(p.apiKey && p.apiKey.trim().length > 0);
    return p.enabled && (hasKey || isLocalRuntime(p) || p.isCustom);
  };

  const activeProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return canonicalProviders.filter((p) => {
      if (!isProviderConnected(p)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q);
    });
  }, [canonicalProviders, searchQuery]);

  const availableProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const unconfiguredFromStore = canonicalProviders.filter((p) => !isProviderConnected(p));
    const existingIds = new Set(canonicalProviders.map((p) => p.id));
    const missingFromCatalog = POPULAR_CATALOG.filter((item) => !existingIds.has(item.id));

    const combined: CatalogEntry[] = [
      ...unconfiguredFromStore.map((p) => ({ id: p.id, name: p.name })),
      ...missingFromCatalog,
    ];

    const filtered = q
      ? combined.filter((item) => item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q))
      : combined;

    const popularOrder = new Map(POPULAR_CATALOG.map((item, idx) => [item.id, idx]));
    return filtered.sort((a, b) => {
      const rankA = popularOrder.get(a.id) ?? 99;
      const rankB = popularOrder.get(b.id) ?? 99;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });
  }, [canonicalProviders, searchQuery]);

  const editingProvider = useMemo(
    () => (editingProviderId ? providers.find((p) => p.id === editingProviderId) ?? null : null),
    [editingProviderId, providers]
  );

  const openEditView = (provider: ProviderRecord) => {
    setDraftApiKey(provider.apiKey || '');
    setDraftBaseUrl(provider.baseUrl || '');
    setDraftEnabled(provider.enabled);
    setShowKey(false);
    setIsCreatingCustom(false);
    setEditingProviderId(provider.id);
  };

  const openAvailableEntry = (entry: CatalogEntry) => {
    const existing = providers.find((p) => p.id === entry.id);
    if (existing) {
      openEditView({ ...existing, enabled: true });
      return;
    }
    toggleProvider(entry.id, true);
  };

  const openCustomForm = () => {
    setCustomName('');
    setCustomUrl('');
    setCustomKey('');
    setCustomModels('');
    setShowKey(false);
    setEditingProviderId(null);
    setIsCreatingCustom(true);
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProvider) return;
    setEditingProviderId(null);
    await updateProviderConfig(editingProvider.id, {
      apiKey: draftApiKey.trim() || undefined,
      baseUrl: draftBaseUrl.trim() || editingProvider.baseUrl,
      enabled: draftEnabled,
    });
  };

  const handleCreateCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim() || !customUrl.trim()) return;
    const parsedModels = customModels
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setIsCreatingCustom(false);
    await addCustomProvider({
      name: customName.trim(),
      apiType: 'openai-compatible',
      baseUrl: customUrl.trim(),
      apiKey: customKey.trim() || undefined,
      models: parsedModels.length > 0 ? parsedModels : undefined,
    });
  };

  const handleBack = () => {
    setEditingProviderId(null);
    setIsCreatingCustom(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="integrations-mesh-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[440px] max-w-[calc(100vw-32px)] max-h-[520px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {editingProvider ? (
          /* Inline Provider Configuration View */
          <form onSubmit={(e) => void handleSaveProvider(e)} className="flex flex-col">
            <div className="flex items-center justify-between px-4 py-3.5 border-b modal-border-subtle">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleBack}
                  className="p-1 -ml-1 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                  aria-label={t('action.back')}
                >
                  <IconArrowLeft size={15} />
                </button>
                <ProviderIcon
                  providerId={editingProvider.id}
                  providerName={editingProvider.name}
                  size={16}
                  className="modal-text-primary shrink-0"
                />
                <h2 id="integrations-mesh-title" className="text-[13.5px] font-medium modal-text-primary truncate">
                  {editingProvider.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <IconX size={15} />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11.5px] font-medium modal-text-secondary">
                  {t('dialog.integrations.apiKeyLabel')}
                </label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={draftApiKey}
                    onChange={(e) => setDraftApiKey(e.target.value)}
                    placeholder={
                      isLocalRuntime(editingProvider)
                        ? t('dialog.integrations.apiKeyLocalPlaceholder')
                        : t('dialog.integrations.apiKeyPlaceholder')
                    }
                    className="w-full modal-input-box border rounded-xl pl-3 pr-9 py-2 text-[12.5px] modal-input outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    className="absolute right-2.5 top-2 modal-text-muted hover:modal-text-primary transition-colors cursor-pointer"
                    aria-label={showKey ? t('action.hide') : t('action.show')}
                  >
                    {showKey ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                  </button>
                </div>
              </div>

              {(editingProvider.isCustom || isLocalRuntime(editingProvider)) && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11.5px] font-medium modal-text-secondary">
                    {t('dialog.integrations.endpointUrl')}
                  </label>
                  <input
                    type="text"
                    value={draftBaseUrl}
                    onChange={(e) => setDraftBaseUrl(e.target.value)}
                    className="w-full modal-input-box border rounded-xl px-3 py-2 text-[12.5px] modal-input outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[12.5px] modal-text-secondary">
                  {t('dialog.integrations.enableProvider')}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftEnabled}
                  onClick={() => setDraftEnabled((prev) => !prev)}
                  className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none ${
                    draftEnabled ? 'modal-toggle-on' : 'modal-toggle-off'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block size-3 transform rounded-full transition duration-150 mt-0.5 ml-0.5 ${
                      draftEnabled
                        ? 'translate-x-3 modal-toggle-thumb-on'
                        : 'translate-x-0 modal-toggle-thumb-off'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t modal-border-subtle">
              <button
                type="button"
                onClick={handleBack}
                className="px-3 py-1.5 rounded-lg text-[12px] modal-text-secondary hover:modal-text-primary modal-row transition-colors cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium modal-btn-primary hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('action.save')}
              </button>
            </div>
          </form>
        ) : isCreatingCustom ? (
          /* Inline Custom Provider Form */
          <form onSubmit={handleCreateCustom} className="flex flex-col">
            <div className="flex items-center justify-between px-4 py-3.5 border-b modal-border-subtle">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={handleBack}
                  className="p-1 -ml-1 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                  aria-label={t('action.back')}
                >
                  <IconArrowLeft size={15} />
                </button>
                <ProviderIcon providerId="custom" providerName="Custom" size={16} className="modal-text-primary shrink-0" />
                <h2 id="integrations-mesh-title" className="text-[13.5px] font-medium modal-text-primary truncate">
                  {t('dialog.integrations.custom')}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <IconX size={15} />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-3.5">
              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-medium modal-text-secondary">
                  {t('dialog.integrations.providerName')}
                </label>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={t('dialog.integrations.providerNamePlaceholder')}
                  required
                  autoFocus
                  className="w-full modal-input-box border rounded-xl px-3 py-2 text-[12.5px] modal-input outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-medium modal-text-secondary">
                  {t('dialog.integrations.endpointUrl')}
                </label>
                <input
                  type="text"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://127.0.0.1:1234/v1"
                  required
                  className="w-full modal-input-box border rounded-xl px-3 py-2 text-[12.5px] modal-input outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-medium modal-text-secondary">
                  {t('dialog.integrations.apiKeyLabel')}
                </label>
                <input
                  type="password"
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  placeholder={t('dialog.integrations.apiKeyLocalPlaceholder')}
                  className="w-full modal-input-box border rounded-xl px-3 py-2 text-[12.5px] modal-input outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11.5px] font-medium modal-text-secondary">
                  {t('dialog.integrations.modelsInput')}
                </label>
                <input
                  type="text"
                  value={customModels}
                  onChange={(e) => setCustomModels(e.target.value)}
                  placeholder={t('dialog.integrations.modelsPlaceholder')}
                  className="w-full modal-input-box border rounded-xl px-3 py-2 text-[12.5px] modal-input outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t modal-border-subtle">
              <button
                type="button"
                onClick={handleBack}
                className="px-3 py-1.5 rounded-lg text-[12px] modal-text-secondary hover:modal-text-primary modal-row transition-colors cursor-pointer"
              >
                {t('action.cancel')}
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg text-[12px] font-medium modal-btn-primary hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('action.add')}
              </button>
            </div>
          </form>
        ) : (
          /* Minimalist Flat Borderless List View */
          <>
            <div className="flex items-start justify-between px-5 pt-4 pb-3 shrink-0">
              <div className="flex flex-col">
                <h2 id="integrations-mesh-title" className="text-[14px] font-medium modal-text-primary tracking-tight">
                  {t('dialog.integrations.title')}
                </h2>
                <p className="text-[11.5px] modal-text-muted mt-0.5">
                  {t('dialog.integrations.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                aria-label={t('action.close')}
              >
                <IconX size={15} />
              </button>
            </div>

            {/* Clean Hairline Search Row */}
            <div className="px-5 py-2.5 border-y modal-border-subtle flex items-center gap-2.5 shrink-0">
              <IconSearch size={14} className="modal-text-muted shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('dialog.integrations.search')}
                className="w-full bg-transparent border-none text-[13px] modal-input outline-none"
                autoFocus
              />
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 rounded-md modal-text-muted hover:modal-text-primary transition-colors cursor-pointer"
                >
                  <IconX size={13} />
                </button>
              )}
            </div>

            {/* Flat Borderless Providers List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-2 flex flex-col">
              {activeProviders.length > 0 && (
                <div className="flex flex-col">
                  <div className="px-3 pt-2 pb-1 text-[11px] font-medium modal-text-muted select-none">
                    {t('dialog.integrations.connected')}
                  </div>
                  {activeProviders.map((provider) => {
                    const hasCredentials =
                      Boolean(provider.apiKey && provider.apiKey.trim()) || isLocalRuntime(provider);

                    return (
                      <button
                        key={provider.id}
                        type="button"
                        onClick={() => openEditView(provider)}
                        className="shrink-0 w-full flex items-center justify-between px-3 py-2 rounded-lg modal-row transition-colors cursor-pointer text-left group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ProviderIcon
                            providerId={provider.id}
                            providerName={provider.name}
                            size={16}
                            className="modal-text-secondary group-hover:modal-text-primary transition-colors shrink-0"
                          />
                          <span className="text-[13px] modal-text-primary font-normal truncate">
                            {provider.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 ml-2">
                          {hasCredentials && (
                            <span className="size-1.5 rounded-full modal-status-dot shrink-0" />
                          )}
                          <IconChevronRight
                            size={14}
                            className="modal-text-muted opacity-0 group-hover:opacity-75 transition-opacity"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {availableProviders.length > 0 && (
                <div className="flex flex-col mt-1">
                  <div className="px-3 pt-2 pb-1 text-[11px] font-medium modal-text-muted select-none">
                    {t('dialog.integrations.popular')}
                  </div>
                  {availableProviders.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openAvailableEntry(item)}
                      className="shrink-0 w-full flex items-center justify-between px-3 py-2 rounded-lg modal-row transition-colors cursor-pointer text-left group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProviderIcon
                          providerId={item.id}
                          providerName={item.name}
                          size={16}
                          className="modal-text-muted group-hover:modal-text-primary transition-colors shrink-0"
                        />
                        <span className="text-[13px] modal-text-secondary group-hover:modal-text-primary font-normal truncate transition-colors">
                          {item.name}
                        </span>
                      </div>

                      <IconPlus
                        size={14}
                        className="modal-text-muted group-hover:modal-text-primary transition-colors shrink-0 ml-2"
                      />
                    </button>
                  ))}
                </div>
              )}

              {activeProviders.length === 0 && availableProviders.length === 0 && (
                <div className="text-center py-10 text-[12px] modal-text-muted">
                  {t('dialog.model.empty')}
                </div>
              )}
            </div>

            {/* Minimal Docked Custom Provider Footer */}
            <div className="p-2 border-t modal-border-subtle shrink-0">
              <button
                type="button"
                onClick={openCustomForm}
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg modal-row transition-colors cursor-pointer text-left group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ProviderIcon
                    providerId="custom"
                    providerName="Custom Provider"
                    size={16}
                    className="modal-text-muted group-hover:modal-text-primary transition-colors shrink-0"
                  />
                  <span className="text-[13px] modal-text-secondary group-hover:modal-text-primary font-normal truncate transition-colors">
                    {t('dialog.integrations.custom')}
                  </span>
                </div>
                <IconPlus
                  size={14}
                  className="modal-text-muted group-hover:modal-text-primary transition-colors shrink-0"
                />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
