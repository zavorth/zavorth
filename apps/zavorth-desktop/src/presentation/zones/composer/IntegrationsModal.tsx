import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconPlus,
  IconPlug,
  IconSettings,
  IconServer,
  IconSparkles,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator, BrandIcon } from '@zavorth/ui';
import {
  $providersList,
  toggleProvider,
} from '../../../core/providers/ProvidersBus';
import { openSettings } from '@/core/settings/SettingsBus';

export interface IntegrationsModalProps {
  readonly onClose: () => void;
  readonly onOpenManageModels?: () => void;
}

interface PopularCatalogProvider {
  readonly id: string;
  readonly name: string;
  readonly brandKey: string;
  readonly summary: string;
}

const CATALOG_POPULAR: readonly PopularCatalogProvider[] = [
  { id: 'anthropic', name: 'Anthropic', brandKey: 'anthropic', summary: 'Claude 3.7 Sonnet, Opus 3.5 & Haiku' },
  { id: 'deepseek', name: 'DeepSeek', brandKey: 'deepseek', summary: 'DeepSeek-V4.1-Flash & DeepSeek-R1' },
  { id: 'openai', name: 'OpenAI', brandKey: 'openai', summary: 'GPT-4o, o3-mini & GPT-4.1' },
  { id: 'ollama', name: 'Ollama (Local)', brandKey: 'ollama', summary: 'Llama 3.3, Qwen 2.5 Coder & DeepSeek R1' },
  { id: 'google', name: 'Google AI', brandKey: 'gemini', summary: 'Gemini 2.5 Pro & Gemini 2.5 Flash' },
  { id: 'groq', name: 'Groq', brandKey: 'groq', summary: 'Ultra-low latency Llama 3.3 & R1 Distill' },
  { id: 'openrouter', name: 'OpenRouter', brandKey: 'openrouter', summary: 'Aggregated unified routing gateway' },
  { id: 'mistral', name: 'Mistral AI', brandKey: 'mistral', summary: 'Mistral Large, Codestral & Pixtral' },
];

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({ onClose }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'connected' | 'available'>('all');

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
    if (selectedFilter === 'available') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return connectedProviders;
    return connectedProviders.filter(
      (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
    );
  }, [searchQuery, connectedProviders, selectedFilter]);

  const filteredAvailable = useMemo(() => {
    if (selectedFilter === 'connected') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableCatalog;
    return availableCatalog.filter(
      (item) => item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q)
    );
  }, [searchQuery, availableCatalog, selectedFilter]);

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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 backdrop-blur-xl animate-in fade-in duration-150 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[640px] max-w-[calc(100vw-32px)] max-h-[640px] bg-[#121214]/95 border border-white/[0.08] rounded-2xl shadow-[0_32px_80px_rgba(0,0,0,0.85)] flex flex-col text-[12px] overflow-hidden backdrop-blur-2xl animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-gradient-to-br from-zv-accent/20 to-purple-500/20 border border-zv-accent/30 flex items-center justify-center text-zv-accent shadow-sm">
              <IconPlug size={18} />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h2 id="integrations-mesh-title" className="text-[15px] font-semibold text-zv-primary tracking-tight">
                  {t('dialog.integrations.title')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zv-surface text-zv-primary border border-zv-line">
                  {connectedProviders.length} {t('dialog.integrations.filter.connected').toLowerCase()}
                </span>
              </div>
              <p className="text-[11.5px] text-zv-muted mt-0.5">
                {t('dialog.integrations.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={16} />
          </button>
        </div>

        {/* Search & Segmented Filter Bar */}
        <div className="px-6 py-3 border-b border-white/[0.06] flex items-center justify-between gap-3 shrink-0 bg-white/[0.01]">
          <div className="relative flex-1">
            <IconSearch size={14} className="absolute left-3 top-2.5 text-zv-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('dialog.integrations.search')}
              className="w-full bg-white/[0.03] border border-white/[0.06] focus:border-zv-accent/50 rounded-xl pl-9 pr-3 py-1.5 text-[12px] text-zv-primary placeholder-zv-muted/70 outline-none transition-all"
              autoFocus
            />
          </div>

          <div className="flex items-center gap-1 bg-white/[0.03] p-1 rounded-xl border border-white/[0.05] shrink-0 text-[11px]">
            <button
              type="button"
              onClick={() => setSelectedFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-medium ${
                selectedFilter === 'all'
                  ? 'bg-white/[0.1] text-zv-primary'
                  : 'text-zv-muted hover:text-zv-secondary'
              }`}
            >
              {t('dialog.integrations.filter.all')}
            </button>
            <button
              type="button"
              onClick={() => setSelectedFilter('connected')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-medium flex items-center gap-1.5 ${
                selectedFilter === 'connected'
                  ? 'bg-white/[0.1] text-zv-primary'
                  : 'text-zv-muted hover:text-zv-secondary'
              }`}
            >
              <span className="size-1.5 rounded-full bg-zv-accent" />
              <span>{t('dialog.integrations.filter.connected')}</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedFilter('available')}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer font-medium ${
                selectedFilter === 'available'
                  ? 'bg-white/[0.1] text-zv-primary'
                  : 'text-zv-muted hover:text-zv-secondary'
              }`}
            >
              {t('dialog.integrations.filter.available')}
            </button>
          </div>
        </div>

        {/* 2-Column Responsive Card Grid */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-6 py-4 flex flex-col gap-4">
          {/* Connected Grid */}
          {filteredConnected.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
                {t('dialog.integrations.connected')}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {filteredConnected.map((provider) => {
                  const modelsCount = provider.models.length;
                  return (
                    <div
                      key={provider.id}
                      className="group relative p-3 rounded-xl bg-white/[0.025] hover:bg-white/[0.05] border border-white/[0.06] hover:border-zv-accent/30 transition-all duration-150 flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="size-8 rounded-lg bg-black/40 border border-white/[0.08] flex items-center justify-center shrink-0 shadow-inner group-hover:border-white/[0.16] transition-colors">
                            <BrandIcon name={provider.id} size={20} />
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="font-medium text-zv-primary text-[12.5px] truncate">
                              {provider.name}
                            </span>
                            <span className="text-[10.5px] text-zv-muted truncate">
                              {provider.type === 'ollama' ? 'Local Mesh' : `${modelsCount} active models`}
                            </span>
                          </div>
                        </div>

                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-medium bg-zv-surface text-zv-primary border border-zv-line shrink-0">
                          <span className="size-1.5 rounded-full bg-zv-accent" />
                          <span>{t('dialog.integrations.status.active')}</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-white/[0.04]">
                        <span className="text-[10px] text-zv-muted/80 font-mono">
                          {provider.latencyMs ? `${provider.latencyMs}ms ping` : 'Ready'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenSettings(provider.id)}
                            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10.5px] font-medium text-zv-secondary hover:text-zv-primary bg-white/[0.04] hover:bg-white/[0.08] transition-colors cursor-pointer"
                          >
                            <IconSettings size={11} />
                            <span>{t('dialog.integrations.configure')}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Available Catalog Grid */}
          {filteredAvailable.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
                {t('dialog.integrations.popular')}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {filteredAvailable.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-white/[0.015] hover:bg-white/[0.04] border border-white/[0.05] hover:border-white/[0.1] transition-all duration-150 flex flex-col justify-between gap-2.5 group"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="size-8 rounded-lg bg-black/40 border border-white/[0.08] flex items-center justify-center shrink-0 shadow-inner group-hover:border-white/[0.16] transition-colors">
                          <BrandIcon name={item.brandKey} size={20} />
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="font-medium text-zv-secondary text-[12.5px] truncate group-hover:text-zv-primary transition-colors">
                            {item.name}
                          </span>
                          <span className="text-[10px] text-zv-muted truncate">
                            {item.summary}
                          </span>
                        </div>
                      </div>

                      <span className="px-2 py-0.5 rounded-full text-[9.5px] text-zv-muted bg-white/[0.04] border border-white/[0.04] shrink-0">
                        {t('dialog.integrations.status.available')}
                      </span>
                    </div>

                    <div className="flex items-center justify-end pt-2 border-t border-white/[0.04]">
                      <button
                        type="button"
                        onClick={() => handleConnectCatalogProvider(item.id)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[10.5px] font-medium text-zv-primary bg-zv-accent hover:opacity-90 transition-opacity cursor-pointer shadow-sm"
                      >
                        <IconPlus size={11} />
                        <span>{t('dialog.integrations.connect')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty search fallback */}
          {filteredConnected.length === 0 && filteredAvailable.length === 0 && (
            <div className="text-center py-10 text-zv-muted text-[12px]">
              {t('dialog.model.empty')}
            </div>
          )}

          {/* Custom Provider Banner */}
          <div
            onClick={() => handleOpenSettings()}
            className="p-3.5 rounded-xl bg-gradient-to-r from-white/[0.03] to-white/[0.01] hover:from-white/[0.06] hover:to-white/[0.03] border border-dashed border-white/[0.12] hover:border-zv-accent/40 transition-all cursor-pointer flex items-center justify-between gap-3 group shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="size-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-zv-muted group-hover:text-zv-accent transition-colors">
                <IconServer size={16} />
              </div>
              <div className="flex flex-col">
                <span className="text-[12px] font-medium text-zv-primary group-hover:text-zv-accent transition-colors">
                  {t('dialog.integrations.custom.title')}
                </span>
                <span className="text-[10.5px] text-zv-muted">
                  {t('dialog.integrations.custom.desc')}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium text-zv-muted group-hover:text-zv-primary transition-colors">
              <IconPlus size={13} />
              <span>{t('action.add')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
