import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconPlus,
  IconSettings,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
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
  readonly summary: string;
}

const CATALOG_POPULAR: readonly PopularCatalogProvider[] = [
  { id: 'anthropic', name: 'Anthropic', summary: 'Claude 3.7 Sonnet, Opus 3.5 & Haiku' },
  { id: 'deepseek', name: 'DeepSeek', summary: 'DeepSeek-V4.1-Flash & DeepSeek-R1' },
  { id: 'openai', name: 'OpenAI', summary: 'GPT-4o, o3-mini & GPT-4.1' },
  { id: 'ollama', name: 'Ollama (Local)', summary: 'Local mesh: Llama 3.3, Qwen 2.5 Coder' },
  { id: 'google', name: 'Google AI', summary: 'Gemini 2.5 Pro & Flash' },
  { id: 'groq', name: 'Groq', summary: 'Ultra-low latency inference' },
  { id: 'openrouter', name: 'OpenRouter', summary: 'Unified routing gateway' },
  { id: 'mistral', name: 'Mistral AI', summary: 'Mistral Large, Codestral & Pixtral' },
];

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

export const IntegrationsModal: React.FC<IntegrationsModalProps> = ({ onClose }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const [searchQuery, setSearchQuery] = useState('');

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
    const q = searchQuery.trim().toLowerCase();
    if (!q) return connectedProviders;
    return connectedProviders.filter(
      (p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
    );
  }, [searchQuery, connectedProviders]);

  const filteredAvailable = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableCatalog;
    return availableCatalog.filter(
      (item) => item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q)
    );
  }, [searchQuery, availableCatalog]);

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
      <div className="w-[480px] max-w-[calc(100vw-32px)] max-h-[520px] modal-surface border modal-border-subtle rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-4 pt-3.5 pb-2.5 border-b modal-border-subtle shrink-0">
          <div className="flex flex-col">
            <h2 id="integrations-mesh-title" className="text-[13.5px] font-medium text-zv-primary tracking-tight">
              {t('dialog.integrations.title')}
            </h2>
            <p className="text-[11px] modal-text-muted mt-0.5">
              {t('dialog.integrations.subtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md modal-text-muted hover:opacity-100 modal-row transition-colors cursor-pointer"
            aria-label={t('action.close')}
          >
            <IconX size={15} />
          </button>
        </div>

        {/* Search Bar */}
        <div className="px-4 py-2 border-b modal-border-subtle flex items-center gap-2 shrink-0">
          <IconSearch size={13} className="modal-text-muted shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('dialog.integrations.search')}
            className="w-full bg-transparent border-none text-[12px] modal-input outline-none"
            autoFocus
          />
        </div>

        {/* List of Providers */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-2 flex flex-col gap-2.5">
          {/* Connected Providers */}
          {filteredConnected.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div className="px-2 py-0.5 text-[10px] font-medium modal-text-muted uppercase tracking-wider select-none">
                {t('dialog.integrations.connected')}
              </div>
              <div className="flex flex-col divide-y modal-border-subtle rounded-lg border modal-border-subtle overflow-hidden">
                {filteredConnected.map((provider) => (
                  <div
                    key={provider.id}
                    className="flex items-center justify-between px-3 py-2 modal-row transition-colors"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium text-[12px] truncate">
                        {provider.name}
                      </span>
                      <span className="text-[10px] modal-text-muted truncate">
                        {provider.type === 'ollama' ? 'Local Daemon' : t('dialog.integrations.status.active')}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenSettings(provider.id)}
                      className="flex items-center gap-1 px-2 py-1 rounded text-[11px] modal-text-secondary hover:text-zv-primary border modal-border-subtle hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <IconSettings size={12} />
                      <span>{t('dialog.integrations.configure')}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Available Providers */}
          {filteredAvailable.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div className="px-2 py-0.5 text-[10px] font-medium modal-text-muted uppercase tracking-wider select-none">
                {t('dialog.integrations.popular')}
              </div>
              <div className="flex flex-col divide-y modal-border-subtle rounded-lg border modal-border-subtle overflow-hidden">
                {filteredAvailable.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between px-3 py-2 modal-row transition-colors"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-medium text-[12px] truncate">
                        {item.name}
                      </span>
                      <span className="text-[10px] modal-text-muted truncate">
                        {item.summary}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleConnectCatalogProvider(item.id)}
                      className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border modal-border-subtle hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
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
            <div className="text-center py-8 modal-text-muted text-[11.5px]">
              {t('dialog.model.empty')}
            </div>
          )}

          {/* Custom Provider Row */}
          <div
            onClick={() => handleOpenSettings()}
            className="p-2.5 rounded-lg border border-dashed modal-border-subtle hover:border-black/20 dark:hover:border-white/20 hover:bg-black/5 dark:hover:bg-white/5 transition-all cursor-pointer flex items-center justify-between gap-3 shrink-0"
          >
            <div className="flex flex-col min-w-0">
              <span className="text-[11.5px] font-medium">
                {t('dialog.integrations.custom.title')}
              </span>
              <span className="text-[10px] modal-text-muted">
                {t('dialog.integrations.custom.desc')}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-medium modal-text-muted hover:opacity-100 transition-opacity shrink-0">
              <IconPlus size={12} />
              <span>{t('action.add')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
