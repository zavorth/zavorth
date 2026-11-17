import React, { useState, useMemo } from 'react';
import { IconSearch, IconX, IconPlus, IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $providersList,
  $modelVisibilityStore,
  toggleModelVisibility,
  isModelVisible,
  type ModelOption,
} from '../../../core/providers/ProvidersBus';

export interface ManageModelsModalProps {
  readonly onClose: () => void;
  readonly onOpenIntegrations?: () => void;
}

// Dedup provider aliases so we don't show both "anthropic" and "claude", or "google" and "gemini"
const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

export const ManageModelsModal: React.FC<ManageModelsModalProps> = ({ onClose, onOpenIntegrations }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const visibilityMap = useStore($modelVisibilityStore);
  const [searchQuery, setSearchQuery] = useState('');
  
  // Collapse state: open first provider by default
  const [collapsedProviders, setCollapsedProviders] = useState<Record<string, boolean>>({});

  const toggleCollapse = (providerId: string) => {
    setCollapsedProviders((prev) => ({
      ...prev,
      [providerId]: prev[providerId] === undefined ? true : !prev[providerId],
    }));
  };

  const canonicalProviders = useMemo(() => {
    return providers.filter((p) => {
      if (!p.enabled) return false;
      if (ALIAS_SUPPRESSION[p.id]) return false;
      return true;
    });
  }, [providers]);

  const filteredProviders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return canonicalProviders;
    return canonicalProviders
      .map((p) => {
        const matchingModels = p.models.filter(
          (m) => m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
        );
        return { ...p, models: matchingModels };
      })
      .filter((p) => p.models.length > 0);
  }, [searchQuery, canonicalProviders]);

  const toggleAllForProvider = (providerId: string, currentAllVisible: boolean) => {
    const targetProvider = providers.find((p) => p.id === providerId);
    if (!targetProvider) return;
    const nextState = !currentAllVisible;
    for (const m of targetProvider.models) {
      toggleModelVisibility(`${providerId}:${m.id}`, nextState);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-models-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-md animate-in fade-in duration-150 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[500px] max-w-[calc(100vw-32px)] max-h-[540px] bg-[#141416] border border-white/[0.08] rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-2 border-b border-white/[0.06] shrink-0">
          <div className="flex flex-col">
            <h2 id="manage-models-title" className="text-[14px] font-semibold text-zv-primary tracking-tight">
              {t('dialog.model.manage')}
            </h2>
            <p className="text-[11px] text-zv-muted mt-0.5">
              {t('dialog.model.manage.description')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenIntegrations && (
              <button
                type="button"
                onClick={onOpenIntegrations}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-zv-secondary hover:text-zv-primary bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors cursor-pointer"
              >
                <IconPlus size={11} />
                <span>{t('dialog.model.connectProvider')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={15} />
            </button>
          </div>
        </div>

        {/* Search input */}
        <div className="px-5 py-2.5 border-b border-white/[0.06] flex items-center gap-2 shrink-0">
          <IconSearch size={13} className="text-zv-muted shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('dialog.integrations.search')}
            className="w-full bg-transparent border-none text-[12px] text-zv-primary placeholder-zv-muted/70 outline-none"
            autoFocus
          />
        </div>

        {/* Content list */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-2 flex flex-col gap-2">
          {filteredProviders.length === 0 ? (
            <div className="text-center py-8 text-[11.5px] text-zv-muted">
              {t('dialog.model.empty')}
            </div>
          ) : (
            filteredProviders.map((provider, index) => {
              // Open first 2 providers by default; others collapsed unless searching
              const isDefaultCollapsed = index >= 2;
              const isCollapsed =
                (collapsedProviders[provider.id] ?? isDefaultCollapsed) && !searchQuery.trim();
              const allVisible = provider.models.every((m) => isModelVisible(provider.id, m.id));

              return (
                <div key={provider.id} className="flex flex-col rounded-lg bg-white/[0.02] border border-white/[0.04] overflow-hidden shrink-0">
                  {/* Provider Header with Master Toggle */}
                  <div className="flex items-center justify-between px-3 py-2 hover:bg-white/[0.03] transition-colors">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(provider.id)}
                      className="flex items-center gap-2 text-left text-zv-primary font-medium text-[12px] cursor-pointer"
                    >
                      {isCollapsed ? (
                        <IconChevronRight size={13} className="text-zv-muted" />
                      ) : (
                        <IconChevronDown size={13} className="text-zv-muted" />
                      )}
                      <span>{provider.name}</span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allVisible}
                      onClick={() => toggleAllForProvider(provider.id, allVisible)}
                      className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                        allVisible ? 'bg-zv-accent' : 'bg-white/[0.15]'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-3 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out mt-0.5 ml-0.5 ${
                          allVisible ? 'translate-x-3' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Models list */}
                  {!isCollapsed && (
                    <div className="flex flex-col border-t border-white/[0.04] px-1 py-1 gap-0.5">
                      {provider.models.map((model) => {
                        const visible = isModelVisible(provider.id, model.id);
                        return (
                          <div
                            key={model.id}
                            onClick={() => toggleModelVisibility(`${provider.id}:${model.id}`, !visible)}
                            className="flex items-center justify-between px-3 py-1.5 rounded-md hover:bg-white/[0.04] transition-colors cursor-pointer select-none pl-6"
                          >
                            <span className="text-[11.5px] text-zv-secondary">{model.name}</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={visible}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleModelVisibility(`${provider.id}:${model.id}`, !visible);
                              }}
                              className={`relative inline-flex h-3.5 w-6 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                                visible ? 'bg-zv-accent' : 'bg-white/[0.15]'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block size-2.5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out mt-0.5 ml-0.5 ${
                                  visible ? 'translate-x-2.5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
