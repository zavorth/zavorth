import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconPlus,
  IconChevronRight,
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
}

const CATALOG_POPULAR: readonly PopularCatalogProvider[] = [
  { id: 'opencode', name: 'OpenCode Console' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'github-copilot', name: 'GitHub Copilot' },
  { id: 'anthropic', name: 'Anthropic' },
  { id: 'google', name: 'Google' },
  { id: 'deepseek', name: 'DeepSeek' },
  { id: 'ollama', name: 'Ollama (Local)' },
  { id: 'nvidia', name: 'Nvidia' },
  { id: 'openrouter', name: 'OpenRouter' },
  { id: 'groq', name: 'Groq' },
  { id: 'mistral', name: 'Mistral' },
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
      (item) => item.name.toLowerCase().includes(q) || item.id.toLowerCase().includes(q)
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
      <div className="w-[450px] max-w-[calc(100vw-32px)] max-h-[520px] modal-surface border modal-border-subtle rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-4 pt-3.5 pb-2.5 shrink-0">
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

        {/* Clean borderless list of providers */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-2 flex flex-col gap-3">
          {/* Connected Providers */}
          {filteredConnected.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div className="px-2 py-1 text-[10px] font-medium modal-text-muted uppercase tracking-wider select-none">
                {t('dialog.integrations.connected')}
              </div>
              <div className="flex flex-col gap-0.5">
                {filteredConnected.map((provider) => (
                  <button
                    key={provider.id}
                    type="button"
                    onClick={() => handleOpenSettings(provider.id)}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-md modal-row transition-colors cursor-pointer text-left w-full group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProviderIcon
                        providerId={provider.id}
                        providerName={provider.name}
                        size={16}
                        className="modal-text-secondary group-hover:text-zv-primary transition-colors"
                      />
                      <span className="text-[12.5px] modal-text-secondary group-hover:text-zv-primary font-normal truncate transition-colors">
                        {provider.name}
                      </span>
                    </div>

                    <IconChevronRight
                      size={13}
                      className="modal-text-muted opacity-40 group-hover:opacity-100 transition-opacity shrink-0"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Popular Providers */}
          {filteredAvailable.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div className="px-2 py-1 text-[10px] font-medium modal-text-muted uppercase tracking-wider select-none">
                {t('dialog.integrations.popular')}
              </div>
              <div className="flex flex-col gap-0.5">
                {filteredAvailable.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleConnectCatalogProvider(item.id)}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-md modal-row transition-colors cursor-pointer text-left w-full group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ProviderIcon
                        providerId={item.id}
                        providerName={item.name}
                        size={16}
                        className="modal-text-muted group-hover:modal-text-secondary transition-colors"
                      />
                      <span className="text-[12.5px] modal-text-secondary group-hover:text-zv-primary font-normal truncate transition-colors">
                        {item.name}
                      </span>
                    </div>

                    <span className="text-[11px] modal-text-muted group-hover:opacity-100 transition-opacity">
                      <IconPlus size={13} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredConnected.length === 0 && filteredAvailable.length === 0 && (
            <div className="text-center py-8 modal-text-muted text-[11.5px]">
              {t('dialog.model.empty')}
            </div>
          )}

          {/* Custom Provider Row at the bottom */}
          <div className="pt-2 mt-auto border-t modal-border-subtle">
            <button
              type="button"
              onClick={() => handleOpenSettings()}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md modal-row transition-colors cursor-pointer text-left group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ProviderIcon
                  providerId="custom"
                  providerName="Custom Provider"
                  size={16}
                  className="modal-text-muted group-hover:modal-text-secondary transition-colors"
                />
                <span className="text-[12px] modal-text-secondary group-hover:text-zv-primary font-normal truncate transition-colors">
                  {t('dialog.integrations.custom')}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px] modal-text-muted group-hover:opacity-100 transition-opacity">
                <IconPlus size={12} />
                <span>{t('action.add')}</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
