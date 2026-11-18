import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconPlus,
  IconSettings,
  IconCheck,
  IconSparkles,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $providersList,
  toggleProvider,
} from '../../../core/providers/ProvidersBus';
import { openSettings } from '@/core/settings/SettingsBus';
import { ProviderIcon } from './ProviderIcons';

export interface IntegrationsModalProps {
  readonly onClose: () => void;
  readonly onOpenManageModels?: () => void;
}

interface PopularCatalogProvider {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
}

const CATALOG_POPULAR: readonly PopularCatalogProvider[] = [
  { id: 'opencode', name: 'OpenCode Console', description: 'Unified OpenCode models & endpoints' },
  { id: 'openai', name: 'OpenAI', description: 'GPT-4o, o3-mini & embeddings' },
  { id: 'github-copilot', name: 'GitHub Copilot', description: 'Models connected via GitHub account' },
  { id: 'anthropic', name: 'Anthropic', description: 'Claude 3.7 Sonnet, Opus 3.5 & Haiku' },
  { id: 'google', name: 'Google AI', description: 'Gemini 2.5 Flash, Pro & Thinking' },
  { id: 'deepseek', name: 'DeepSeek', description: 'DeepSeek-V4.1-Flash & DeepSeek-R1' },
  { id: 'ollama', name: 'Ollama (Local)', description: 'Local open-source model runtime' },
  { id: 'nvidia', name: 'Nvidia', description: 'Nvidia NIM & accelerated models' },
  { id: 'openrouter', name: 'OpenRouter', description: 'Multi-provider LLM router' },
  { id: 'groq', name: 'Groq', description: 'Ultra-fast LPU inference (Llama, Mixtral)' },
  { id: 'mistral', name: 'Mistral', description: 'Mistral Large, Codestral & Pixtral' },
];

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

type IntegrationsFilter = 'all' | 'connected' | 'available';

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({ onClose }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<IntegrationsFilter>('all');

  const connectedProviders = useMemo(() => {
    return providers.filter((p) => p.enabled && !ALIAS_SUPPRESSION[p.id]);
  }, [providers]);

  const connectedIds = useMemo(() => {
    return new Set(connectedProviders.map((p) => p.id));
  }, [connectedProviders]);

  const availableCatalog = useMemo(() => {
    return CATALOG_POPULAR.filter((item) => !connectedIds.has(item.id));
  }, [connectedIds]);

  const filteredConnected = useMemo(() => {
    if (activeFilter === 'available') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return connectedProviders;
    return connectedProviders.filter(
      (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
    );
  }, [searchQuery, connectedProviders, activeFilter]);

  const filteredAvailable = useMemo(() => {
    if (activeFilter === 'connected') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableCatalog;
    return availableCatalog.filter(
      (item) => item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
    );
  }, [searchQuery, availableCatalog, activeFilter]);

  const handleOpenSettings = (_providerId?: string) => {
    onClose();
    openSettings('providers');
  };

  const handleConnectCatalogProvider = (providerId: string) => {
    toggleProvider(providerId, true);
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
      <div className="w-[490px] max-w-[calc(100vw-32px)] max-h-[560px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-2.5 shrink-0">
          <div className="flex flex-col">
            <h2 id="integrations-mesh-title" className="text-[14px] font-medium text-zv-primary tracking-tight">
              {t('dialog.integrations.title')}
            </h2>
            <p className="text-[11px] modal-text-muted mt-0.5">
              {t('dialog.integrations.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg modal-text-muted hover:opacity-100 modal-row transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="px-5 py-2.5 border-b modal-border-subtle flex flex-col gap-2 shrink-0">
          <div className="flex items-center gap-2 bg-black/[0.03] dark:bg-white/[0.04] border modal-border-subtle rounded-xl px-3 py-1.5 focus-within:border-zv-primary transition-colors">
            <IconSearch size={14} className="modal-text-muted shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('dialog.integrations.search')}
              className="w-full bg-transparent border-none text-[12.5px] modal-input outline-none"
              autoFocus
            />
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 rounded modal-text-muted hover:opacity-100 transition-opacity cursor-pointer"
              >
                <IconX size={13} />
              </button>
            )}
          </div>

          {/* Quick Filter Pills */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-0.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                activeFilter === 'all'
                  ? 'bg-zv-accent-solid text-white font-medium'
                  : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
              }`}
            >
              {t('dialog.integrations.filter.all')} ({connectedProviders.length + availableCatalog.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('connected')}
              className={`px-2.5 py-0.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                activeFilter === 'connected'
                  ? 'bg-zv-accent-solid text-white font-medium'
                  : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
              }`}
            >
              {t('dialog.integrations.filter.connected')} ({connectedProviders.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('available')}
              className={`px-2.5 py-0.5 rounded-lg text-[11px] transition-all cursor-pointer ${
                activeFilter === 'available'
                  ? 'bg-zv-accent-solid text-white font-medium'
                  : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
              }`}
            >
              {t('dialog.integrations.filter.available')} ({availableCatalog.length})
            </button>
          </div>
        </div>

        {/* Cards Grid / List */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-3.5 flex flex-col gap-2.5">
          {/* Connected Providers Cards */}
          {filteredConnected.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="px-1 text-[10.5px] font-medium modal-text-muted uppercase tracking-wider select-none">
                {t('dialog.integrations.connected')}
              </div>
              <div className="flex flex-col gap-1.5">
                {filteredConnected.map((provider) => (
                  <div
                    key={provider.id}
                    className="shrink-0 flex items-center justify-between p-2.5 rounded-xl border modal-border-subtle bg-black/[0.015] dark:bg-white/[0.02] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-9 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border modal-border-subtle flex items-center justify-center shrink-0">
                        <ProviderIcon
                          providerId={provider.id}
                          providerName={provider.name}
                          size={17}
                          className="text-zv-primary"
                        />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[13px] font-medium text-zv-primary truncate">
                          {provider.name}
                        </span>
                        <div className="flex items-center gap-1.5 text-[10.5px] modal-text-muted">
                          <span className="size-1.5 rounded-full bg-zv-accent-solid shrink-0" />
                          <span className="truncate">{t('dialog.integrations.status.active')}</span>
                          <span className="opacity-50">·</span>
                          <span className="truncate">{provider.models.length} models</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenSettings(provider.id)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg border modal-border-subtle modal-row text-[11px] font-medium text-zv-primary hover:border-zv-primary transition-colors cursor-pointer shrink-0 ml-2"
                    >
                      <IconSettings size={12} className="opacity-70" />
                      <span>{t('dialog.integrations.configure')}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Popular Catalog Providers Cards */}
          {filteredAvailable.length > 0 && (
            <div className="flex flex-col gap-1.5 mt-1">
              <div className="px-1 text-[10.5px] font-medium modal-text-muted uppercase tracking-wider select-none">
                {t('dialog.integrations.popular')}
              </div>
              <div className="flex flex-col gap-1.5">
                {filteredAvailable.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between p-2.5 rounded-xl border modal-border-subtle bg-black/[0.015] dark:bg-white/[0.02] hover:bg-black/[0.035] dark:hover:bg-white/[0.04] transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="size-9 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border modal-border-subtle flex items-center justify-center shrink-0">
                        <ProviderIcon
                          providerId={item.id}
                          providerName={item.name}
                          size={17}
                          className="modal-text-secondary"
                        />
                      </div>
                      <div className="flex flex-col min-w-0">
                        <span className="text-[13px] font-medium text-zv-primary truncate">
                          {item.name}
                        </span>
                        <span className="text-[10.5px] modal-text-muted truncate">
                          {item.description || t('dialog.integrations.status.available')}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConnectCatalogProvider(item.id)}
                      className="flex items-center gap-1 px-3 py-1 rounded-lg bg-zv-accent-solid text-white text-[11px] font-medium hover:opacity-90 transition-opacity cursor-pointer shrink-0 ml-2 shadow-sm"
                    >
                      <IconPlus size={12} />
                      <span>{t('dialog.integrations.connect')}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {filteredConnected.length === 0 && filteredAvailable.length === 0 && (
            <div className="text-center py-10 modal-text-muted text-[12px]">
              {t('dialog.model.empty')}
            </div>
          )}

          {/* Custom Provider Card at bottom */}
          <div className="mt-2 pt-2 border-t modal-border-subtle">
            <div className="flex items-center justify-between p-2.5 rounded-xl border modal-border-subtle bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-all">
              <div className="flex items-center gap-3 min-w-0">
                <div className="size-9 rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border modal-border-subtle flex items-center justify-center shrink-0">
                  <ProviderIcon
                    providerId="custom"
                    providerName="Custom Provider"
                    size={17}
                    className="modal-text-secondary"
                  />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[12.5px] font-medium text-zv-primary truncate">
                    {t('dialog.integrations.custom.title')}
                  </span>
                  <span className="text-[10.5px] modal-text-muted truncate">
                    {t('dialog.integrations.custom.desc')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleOpenSettings()}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border modal-border-subtle modal-row text-[11px] font-medium text-zv-primary hover:border-zv-primary transition-colors cursor-pointer shrink-0 ml-2"
              >
                <IconPlus size={12} />
                <span>{t('action.add')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
