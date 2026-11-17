import React, { useState, useMemo } from 'react';
import {
  IconSearch,
  IconX,
  IconPlus,
  IconChevronDown,
  IconChevronRight,
  IconBrain,
  IconAdjustmentsHorizontal,
  IconStar,
  IconCheck,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator, BrandIcon } from '@zavorth/ui';
import {
  $providersList,
  $modelVisibilityStore,
  $favoriteModelsStore,
  toggleModelVisibility,
  toggleFavoriteModel,
  isModelVisible,
  type ModelOption,
} from '../../../core/providers/ProvidersBus';

export interface ManageModelsModalProps {
  readonly onClose: () => void;
  readonly onOpenIntegrations?: () => void;
}

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

function formatContext(tokens?: number): string {
  if (!tokens) return '128k';
  if (tokens >= 1_000_000) {
    const mi = tokens / 1_000_000;
    return `${Number.isInteger(mi) ? mi : mi.toFixed(1)}M`;
  }
  return `${Math.round(tokens / 1_000)}k`;
}

export const ManageModelsModal: React.FC<ManageModelsModalProps> = ({ onClose, onOpenIntegrations }) => {
  const t = useTranslator();
  const providers = useStore($providersList);
  const visibilityMap = useStore($modelVisibilityStore);
  const favoriteMap = useStore($favoriteModelsStore);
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

  // Total and visible counts
  const { totalModelsCount, visibleModelsCount } = useMemo(() => {
    let total = 0;
    let visible = 0;
    for (const p of canonicalProviders) {
      for (const m of p.models) {
        total++;
        if (isModelVisible(p.id, m.id)) {
          visible++;
        }
      }
    }
    return { totalModelsCount: total, visibleModelsCount: visible };
  }, [canonicalProviders, visibilityMap]);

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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/65 backdrop-blur-xl animate-in fade-in duration-150 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[600px] max-w-[calc(100vw-32px)] max-h-[620px] bg-[#121215]/95 border border-white/[0.08] rounded-2xl shadow-[0_28px_72px_rgba(0,0,0,0.85)] flex flex-col text-[12px] overflow-hidden backdrop-blur-2xl animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-5 pb-3 border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-9 rounded-xl bg-gradient-to-br from-zv-accent/20 to-indigo-500/20 border border-zv-accent/30 flex items-center justify-center text-zv-accent shadow-sm">
              <IconAdjustmentsHorizontal size={18} />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-2">
                <h2 id="manage-models-title" className="text-[15px] font-semibold text-zv-primary tracking-tight">
                  {t('dialog.model.manage')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-zv-accent/15 text-zv-accent border border-zv-accent/25">
                  {t('dialog.manage.activeSummary', { visible: visibleModelsCount, total: totalModelsCount })}
                </span>
              </div>
              <p className="text-[11.5px] text-zv-muted mt-0.5">
                {t('dialog.model.manage.description')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenIntegrations && (
              <button
                type="button"
                onClick={onOpenIntegrations}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium text-zv-secondary hover:text-zv-primary bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors cursor-pointer"
              >
                <IconPlus size={12} />
                <span>{t('dialog.model.connectProvider')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
              aria-label={t('action.close')}
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

        {/* Search & Bulk Actions Bar */}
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

          <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
            <button
              type="button"
              onClick={() => handleSetAllVisibility(true)}
              className="px-2.5 py-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-white/[0.05] transition-colors cursor-pointer font-medium"
            >
              {t('dialog.manage.enableAll')}
            </button>
            <span className="text-white/[0.1]">•</span>
            <button
              type="button"
              onClick={() => handleSetAllVisibility(false)}
              className="px-2.5 py-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-white/[0.05] transition-colors cursor-pointer font-medium"
            >
              {t('dialog.manage.disableAll')}
            </button>
          </div>
        </div>

        {/* Content Accordion List */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-6 py-4 flex flex-col gap-3">
          {filteredProviders.length === 0 ? (
            <div className="text-center py-10 text-[12px] text-zv-muted">
              {t('dialog.model.empty')}
            </div>
          ) : (
            filteredProviders.map((provider, index) => {
              const isDefaultCollapsed = index >= 2;
              const isCollapsed =
                (collapsedProviders[provider.id] ?? isDefaultCollapsed) && !searchQuery.trim();
              const allVisible = provider.models.every((m) => isModelVisible(provider.id, m.id));
              const activeCount = provider.models.filter((m) => isModelVisible(provider.id, m.id)).length;

              return (
                <div
                  key={provider.id}
                  className="shrink-0 rounded-xl bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.09] overflow-hidden transition-all duration-150"
                >
                  {/* Provider Header with Master Toggle */}
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-white/[0.015] hover:bg-white/[0.035] transition-colors">
                    <button
                      type="button"
                      onClick={() => toggleCollapse(provider.id)}
                      className="flex items-center gap-2.5 text-left text-zv-primary font-medium text-[12.5px] cursor-pointer flex-1 min-w-0"
                    >
                      <div className="size-6 rounded-md bg-black/40 border border-white/[0.08] flex items-center justify-center shrink-0">
                        <BrandIcon name={provider.id} size={16} />
                      </div>
                      <span className="truncate">{provider.name}</span>
                      <span className="text-[10px] text-zv-muted px-1.5 py-0.5 rounded bg-white/[0.04]">
                        {activeCount}/{provider.models.length} {t('dialog.integrations.status.active').toLowerCase()}
                      </span>
                      {isCollapsed ? (
                        <IconChevronRight size={13} className="text-zv-muted ml-auto shrink-0" />
                      ) : (
                        <IconChevronDown size={13} className="text-zv-muted ml-auto shrink-0" />
                      )}
                    </button>

                    <div className="flex items-center gap-2 pl-3 border-l border-white/[0.06] ml-3 shrink-0">
                      <span className="text-[10px] text-zv-muted font-medium">{t('dialog.integrations.filter.all')}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={allVisible}
                        onClick={() => toggleAllForProvider(provider.id, allVisible)}
                        className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                          allVisible ? 'bg-zv-accent' : 'bg-white/[0.12]'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block size-3 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out mt-0.5 ml-0.5 ${
                            allVisible ? 'translate-x-3' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Models list */}
                  {!isCollapsed && (
                    <div className="flex flex-col border-t border-white/[0.04] p-1.5 gap-0.5">
                      {provider.models.map((model) => {
                        const visible = isModelVisible(provider.id, model.id);
                        const favKey = `${provider.id}:${model.id}`;
                        const isFav = Boolean(favoriteMap[favKey]);

                        return (
                          <div
                            key={model.id}
                            onClick={() => toggleModelVisibility(favKey, !visible)}
                            className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-white/[0.04] transition-colors cursor-pointer select-none group"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[12px] font-medium text-zv-secondary group-hover:text-zv-primary truncate transition-colors">
                                {model.name}
                              </span>
                              {model.reasoning && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20 shrink-0">
                                  <IconBrain size={10} />
                                  <span>{t('dialog.manage.reasoningBadge')}</span>
                                </span>
                              )}
                              <span className="px-1.5 py-0.5 rounded text-[9.5px] font-mono text-zv-muted bg-white/[0.04] shrink-0">
                                {formatContext(model.contextLength)}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {/* Favorite star */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleFavoriteModel(favKey);
                                }}
                                className={`p-1 rounded transition-colors cursor-pointer ${
                                  isFav
                                    ? 'text-zv-accent'
                                    : 'text-zv-muted/30 group-hover:text-zv-muted hover:!text-zv-accent'
                                }`}
                                title={isFav ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}
                              >
                                <IconStar size={12} fill={isFav ? 'currentColor' : 'none'} />
                              </button>

                              {/* Toggle switch */}
                              <button
                                type="button"
                                role="switch"
                                aria-checked={visible}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleModelVisibility(favKey, !visible);
                                }}
                                className={`relative inline-flex h-3.5 w-6 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
                                  visible ? 'bg-zv-accent' : 'bg-white/[0.12]'
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block size-2.5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out mt-0.5 ml-0.5 ${
                                    visible ? 'translate-x-2.5' : 'translate-x-0'
                                  }`}
                                />
                              </button>
                            </div>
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
