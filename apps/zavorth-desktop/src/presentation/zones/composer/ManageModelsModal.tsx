import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconChevronDown,
  IconChevronRight,
  IconPlus,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $providersList,
  $modelVisibilityStore,
  toggleModelVisibility,
  isModelVisible,
} from '../../../core/providers/ProvidersBus';
import { ProviderGlyph } from './ProviderGlyph';

export interface ManageModelsModalProps {
  readonly onClose: () => void;
  readonly onOpenIntegrations?: () => void;
}

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

export const ManageModelsModal: React.FC<ManageModelsModalProps> = ({
  onClose,
  onOpenIntegrations,
}) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const visibilityMap = useStore($modelVisibilityStore);
  const [searchQuery, setSearchQuery] = useState('');

  // Collapse state: open first 2 providers by default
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
          (m) =>
            m.name.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q) ||
            p.name.toLowerCase().includes(q)
        );
        return { ...p, models: matchingModels };
      })
      .filter((p) => p.models.length > 0);
  }, [searchQuery, canonicalProviders]);

  const handleSetAllVisibility = (visible: boolean) => {
    for (const p of canonicalProviders) {
      for (const m of p.models) {
        toggleModelVisibility(`${p.id}:${m.id}`, visible);
      }
    }
  };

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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[480px] max-w-[calc(100vw-32px)] max-h-[520px] modal-surface border modal-border-subtle rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header with Title, Description, and + Connect Provider action */}
        <div className="flex items-start justify-between px-4 pt-3.5 pb-2.5 shrink-0">
          <div className="flex flex-col">
            <h2 id="manage-models-title" className="text-[13.5px] font-medium text-zv-primary tracking-tight">
              {t('dialog.model.manage')}
            </h2>
            <p className="text-[11px] modal-text-muted mt-0.5">
              {t('dialog.model.manage.description')}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenIntegrations && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenIntegrations();
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium modal-text-secondary hover:text-zv-primary border modal-border-subtle modal-row transition-colors cursor-pointer"
              >
                <IconPlus size={12} />
                <span>{t('dialog.model.connectProvider')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-md modal-text-muted hover:opacity-100 modal-row transition-colors cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={15} />
            </button>
          </div>
        </div>

        {/* Search Bar & Bulk Actions */}
        <div className="px-4 py-2 border-b modal-border-subtle flex items-center justify-between gap-3 shrink-0">
          <div className="relative flex-1 flex items-center gap-2">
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

          <div className="flex items-center gap-2 shrink-0 text-[11px]">
            <button
              type="button"
              onClick={() => handleSetAllVisibility(true)}
              className="modal-text-muted hover:opacity-100 transition-opacity cursor-pointer"
            >
              {t('dialog.manage.enableAll')}
            </button>
            <span className="modal-text-muted opacity-30">•</span>
            <button
              type="button"
              onClick={() => handleSetAllVisibility(false)}
              className="modal-text-muted hover:opacity-100 transition-opacity cursor-pointer"
            >
              {t('dialog.manage.disableAll')}
            </button>
          </div>
        </div>

        {/* Content Provider Accordion List */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-2.5 flex flex-col gap-1.5">
          {filteredProviders.length === 0 ? (
            <div className="text-center py-8 text-[11.5px] modal-text-muted">
              {t('dialog.model.empty')}
            </div>
          ) : (
            filteredProviders.map((provider, index) => {
              const isDefaultCollapsed = index >= 2;
              const isCollapsed =
                (collapsedProviders[provider.id] ?? isDefaultCollapsed) && !searchQuery.trim();
              const allVisible = provider.models.every((m) => isModelVisible(provider.id, m.id));

              return (
                <div key={provider.id} className="flex flex-col">
                  {/* Provider Header with Master Toggle */}
                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-md modal-row transition-colors group">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(provider.id)}
                      className="flex items-center gap-2 text-left font-medium text-[12px] cursor-pointer flex-1 min-w-0"
                    >
                      {isCollapsed ? (
                        <IconChevronRight size={13} className="modal-text-muted shrink-0" />
                      ) : (
                        <IconChevronDown size={13} className="modal-text-muted shrink-0" />
                      )}
                      <ProviderGlyph
                        providerId={provider.id}
                        providerName={provider.name}
                        size={15}
                        className="modal-text-secondary group-hover:text-zv-primary transition-colors"
                      />
                      <span className="truncate modal-text-secondary group-hover:text-zv-primary transition-colors">
                        {provider.name}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allVisible}
                      onClick={() => toggleAllForProvider(provider.id, allVisible)}
                      className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-150 ease-in-out focus:outline-none ${
                        allVisible ? 'bg-zv-accent-solid' : 'modal-toggle-off border modal-border-subtle'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-3 transform rounded-full bg-white shadow-sm transition duration-150 ease-in-out mt-0.5 ml-0.5 ${
                          allVisible ? 'translate-x-3' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Models list underneath */}
                  {!isCollapsed && (
                    <div className="flex flex-col pl-7 pr-2.5 py-0.5 gap-0.5">
                      {provider.models.map((model) => {
                        const visible = isModelVisible(provider.id, model.id);
                        const favKey = `${provider.id}:${model.id}`;

                        return (
                          <div
                            key={model.id}
                            onClick={() => toggleModelVisibility(favKey, !visible)}
                            className="flex items-center justify-between py-1 px-1.5 rounded modal-row transition-colors cursor-pointer select-none group"
                          >
                            <span className="text-[12px] modal-text-secondary group-hover:text-zv-primary truncate transition-colors">
                              {model.name}
                            </span>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={visible}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleModelVisibility(favKey, !visible);
                              }}
                              className={`relative inline-flex h-3.5 w-6 shrink-0 cursor-pointer rounded-full transition-colors duration-150 ease-in-out focus:outline-none ${
                                visible ? 'bg-zv-accent-solid' : 'modal-toggle-off border modal-border-subtle'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block size-2.5 transform rounded-full bg-white shadow-sm transition duration-150 ease-in-out mt-0.5 ml-0.5 ${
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
