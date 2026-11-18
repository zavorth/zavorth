import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconChevronDown,
  IconChevronRight,
  IconPlus,
  IconBrain,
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

function formatTokens(len?: number): string {
  if (!len) return '';
  if (len >= 1_000_000) return `${(len / 1_000_000).toFixed(0)}M tokens`;
  return `${Math.round(len / 1_000)}k tokens`;
}

export const ManageModelsModal: React.FC<ManageModelsModalProps> = ({
  onClose,
  onOpenIntegrations,
}) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const visibilityMap = useStore($modelVisibilityStore);
  const [searchQuery, setSearchQuery] = useState('');

  // Collapse state: open first 3 providers by default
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
      <div className="w-[510px] max-w-[calc(100vw-32px)] max-h-[560px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Header with Title, Description, and + Connect Provider action */}
        <div className="flex items-start justify-between px-5 pt-4 pb-2.5 shrink-0">
          <div className="flex flex-col">
            <h2 id="manage-models-title" className="text-[14px] font-medium text-zv-primary tracking-tight">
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
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium modal-text-secondary hover:text-zv-primary border modal-border-subtle modal-row transition-colors cursor-pointer"
              >
                <IconPlus size={12} />
                <span>{t('dialog.model.connectProvider')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-lg modal-text-muted hover:opacity-100 modal-row transition-colors cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={15} />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="px-5 py-2.5 border-b modal-border-subtle flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-1 bg-black/[0.03] dark:bg-white/[0.04] border modal-border-subtle rounded-xl px-3 py-1.5 focus-within:border-zv-primary transition-colors">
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
        </div>

        {/* Studio Provider Cards List */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 flex flex-col gap-3">
          {filteredProviders.length === 0 ? (
            <div className="text-center py-10 text-[12px] modal-text-muted">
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
              const allVisible = visibleCount === provider.models.length && provider.models.length > 0;

              return (
                <div
                  key={provider.id}
                  className="shrink-0 rounded-2xl border modal-border-subtle bg-black/[0.015] dark:bg-white/[0.02] overflow-hidden transition-all shadow-sm"
                >
                  {/* Provider Header with Master Toggle */}
                  <div className="flex items-center justify-between p-3 bg-black/[0.02] dark:bg-white/[0.03]">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(provider.id)}
                      className="flex items-center gap-2.5 text-left font-medium text-[13px] cursor-pointer flex-1 min-w-0"
                    >
                      {isCollapsed ? (
                        <IconChevronRight size={14} className="modal-text-muted shrink-0" />
                      ) : (
                        <IconChevronDown size={14} className="modal-text-muted shrink-0" />
                      )}
                      <div className="size-7 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] border modal-border-subtle flex items-center justify-center shrink-0">
                        <ProviderIcon
                          providerId={provider.id}
                          providerName={provider.name}
                          size={15}
                          className="text-zv-primary"
                        />
                      </div>
                      <span className="truncate text-zv-primary font-medium">
                        {provider.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] modal-toggle-off border modal-border-subtle modal-text-secondary shrink-0 font-normal">
                        {visibleCount}/{provider.models.length}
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

                  {/* Inside Card: Models list with clean separation */}
                  {!isCollapsed && (
                    <div className="flex flex-col border-t modal-border-subtle divide-y divide-[rgba(255,255,255,0.04)] dark:divide-[rgba(255,255,255,0.04)]">
                      {provider.models.map((model) => {
                        const visible = isModelVisible(provider.id, model.id);
                        const favKey = `${provider.id}:${model.id}`;
                        const tokens = formatTokens(model.contextLength);

                        return (
                          <div
                            key={model.id}
                            onClick={() => toggleModelVisibility(favKey, !visible)}
                            className="flex items-center justify-between px-3.5 py-2.5 modal-row transition-colors cursor-pointer select-none group"
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="text-[12.5px] modal-text-secondary group-hover:text-zv-primary truncate transition-colors font-medium">
                                {model.name}
                              </span>
                              <div className="flex items-center gap-1.5 text-[10.5px] modal-text-muted mt-0.5">
                                {tokens && <span>{tokens}</span>}
                                {tokens && model.reasoning && <span>·</span>}
                                {model.reasoning && (
                                  <span className="flex items-center gap-1 text-zv-primary font-medium">
                                    <IconBrain size={11} className="opacity-70" />
                                    <span>{t('dialog.manage.reasoningBadge')}</span>
                                  </span>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={visible}
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleModelVisibility(favKey, !visible);
                              }}
                              className={`relative inline-flex h-3.5 w-6 shrink-0 cursor-pointer rounded-full transition-colors duration-150 ease-in-out focus:outline-none ml-2 ${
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
