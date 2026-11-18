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
import { ProviderIcon } from './ProviderIcons';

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

  // Open first 3 providers by default for breathable scan
  const [collapsedProviders, setCollapsedProviders] = useState<Record<string, boolean>>({});

  const toggleCollapse = (providerId: string) => {
    setCollapsedProviders((prev) => ({
      ...prev,
      [providerId]: prev[providerId] === undefined ? true : !prev[providerId],
    }));
  };

  const canonicalProviders = useMemo(() => {
    return providers
      .filter((p) => p.enabled && !ALIAS_SUPPRESSION[p.id])
      .map((p) => {
        const hasCreds = Boolean(p.apiKey && p.apiKey.trim()) || p.isCustom;
        const models = hasCreds ? p.models : p.models.filter((m) => !m.id.endsWith('-default'));
        return { ...p, models };
      })
      .filter((p) => p.models.length > 0);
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
      <div className="w-[460px] max-w-[calc(100vw-32px)] max-h-[520px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Clean Minimal Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-3 shrink-0">
          <div className="flex flex-col">
            <h2 id="manage-models-title" className="text-[14px] font-medium modal-text-primary tracking-tight">
              {t('dialog.model.manage')}
            </h2>
            <p className="text-[11.5px] modal-text-muted mt-0.5">
              {t('dialog.model.manage.description')}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onOpenIntegrations && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenIntegrations();
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] modal-text-secondary hover:modal-text-primary modal-row transition-colors cursor-pointer"
              >
                <IconPlus size={13} />
                <span>{t('dialog.model.connectProvider')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={15} />
            </button>
          </div>
        </div>

        {/* Clean Hairline Search Bar */}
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

        {/* Breathable Provider Tree List (Zero heavy cards, clear whitespace & hairline separation) */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-4 py-2 flex flex-col">
          {filteredProviders.length === 0 ? (
            <div className="text-center py-12 text-[12px] modal-text-muted">
              {t('dialog.model.empty')}
            </div>
          ) : (
            filteredProviders.map((provider, index) => {
              const isDefaultCollapsed = index >= 3;
              const isCollapsed =
                (collapsedProviders[provider.id] ?? isDefaultCollapsed) && !searchQuery.trim();

              const visibleCount = provider.models.filter((m) =>
                isModelVisible(provider.id, m.id)
              ).length;
              const allVisible =
                visibleCount === provider.models.length && provider.models.length > 0;
              // Re-read visibilityMap dependency for reactive updates
              void visibilityMap;

              return (
                <div
                  key={provider.id}
                  className="shrink-0 flex flex-col py-3.5 first:pt-1.5 last:pb-1.5 border-b modal-border-subtle last:border-b-0"
                >
                  {/* Provider Section Header */}
                  <div className="flex items-center justify-between px-2 py-1.5 rounded-lg modal-row transition-colors group">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(provider.id)}
                      className="flex items-center gap-2.5 text-left cursor-pointer flex-1 min-w-0"
                    >
                      {isCollapsed ? (
                        <IconChevronRight size={14} className="modal-text-muted shrink-0" />
                      ) : (
                        <IconChevronDown size={14} className="modal-text-muted shrink-0" />
                      )}
                      <ProviderIcon
                        providerId={provider.id}
                        providerName={provider.name}
                        size={15}
                        className="modal-text-secondary group-hover:modal-text-primary transition-colors shrink-0"
                      />
                      <span className="truncate text-[13px] font-medium modal-text-primary">
                        {provider.name}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={allVisible}
                      aria-label={provider.name}
                      onClick={() => toggleAllForProvider(provider.id, allVisible)}
                      className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none ml-3 ${
                        allVisible ? 'modal-toggle-on' : 'modal-toggle-off'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-3 transform rounded-full shadow-xs transition duration-150 mt-0.5 ml-0.5 ${
                          allVisible
                            ? 'translate-x-3 modal-toggle-thumb-on'
                            : 'translate-x-0 modal-toggle-thumb-off'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Child Models with Vertical Guide & Breathable Single-Line Rows */}
                  {!isCollapsed && (
                    <div className="flex flex-col ml-4 pl-4 mt-1.5 border-l modal-border-subtle gap-0.5">
                      {provider.models.map((model) => {
                        const visible = isModelVisible(provider.id, model.id);
                        const favKey = `${provider.id}:${model.id}`;

                        return (
                          <div
                            key={model.id}
                            onClick={() => toggleModelVisibility(favKey, !visible)}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg modal-row transition-colors cursor-pointer select-none group"
                          >
                            <span className="text-[12.5px] modal-text-secondary group-hover:modal-text-primary truncate transition-colors font-normal">
                              {model.name}
                            </span>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={visible}
                              aria-label={model.name}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleModelVisibility(favKey, !visible);
                              }}
                              className={`relative inline-flex h-3.5 w-6 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none ml-3 ${
                                visible ? 'modal-toggle-on' : 'modal-toggle-off'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block size-2.5 transform rounded-full shadow-xs transition duration-150 mt-0.5 ml-0.5 ${
                                  visible
                                    ? 'translate-x-2.5 modal-toggle-thumb-on'
                                    : 'translate-x-0 modal-toggle-thumb-off'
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
