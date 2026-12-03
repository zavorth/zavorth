import React, { useState, useMemo, useRef } from 'react';
import {
  IconSearch,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronRight,
  IconX,
  IconStar,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $allAvailableModels,
  $providersList,
  $recentModelsStore,
  $modelVisibilityStore,
  $favoriteModelsStore,
  recordRecentModel,
  toggleFavoriteModel,
  isModelVisible,
  type ModelOption,
} from '../../../core/providers/ProvidersBus';
import { ModelEffortFlyout } from './ModelEffortFlyout';
import { EFFORT_STEPS } from './EffortSlider';
import { IntegrationsModal } from './IntegrationsModal';
import { ManageModelsModal } from './ManageModelsModal';
import { ProviderIcon } from './ProviderIcons';

export type { ModelOption };

export interface ModelSelectorModalProps {
  readonly currentModelId: string;
  readonly currentEffort: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

export const CATALOG_MODELS: readonly ModelOption[] = [
  {
    id: 'claude-37-sonnet',
    name: 'Claude 3.7 Sonnet',
    provider: 'Anthropic',
    providerId: 'anthropic',
    contextLength: 200_000,
    reasoning: true,
    modalities: ['text', 'image', 'tools'],
  },
  {
    id: 'claude-opus-35',
    name: 'Opus 3.5',
    provider: 'Anthropic',
    providerId: 'anthropic',
    contextLength: 200_000,
    reasoning: true,
    modalities: ['text', 'image', 'tools'],
  },
  {
    id: 'claude-35-haiku',
    name: 'Claude 3.5 Haiku',
    provider: 'Anthropic',
    providerId: 'anthropic',
    contextLength: 200_000,
    reasoning: false,
    modalities: ['text', 'image', 'tools'],
  },
  {
    id: 'deepseek-v4',
    name: 'DeepSeek-V4.1-Flash',
    provider: 'DeepSeek',
    providerId: 'deepseek',
    contextLength: 128_000,
    reasoning: false,
    modalities: ['text', 'tools'],
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek-R1',
    provider: 'DeepSeek',
    providerId: 'deepseek',
    contextLength: 128_000,
    reasoning: true,
    modalities: ['text', 'tools'],
  },
  {
    id: 'openai-gpt4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    providerId: 'openai',
    contextLength: 128_000,
    reasoning: false,
    modalities: ['text', 'image', 'audio', 'tools'],
  },
  {
    id: 'openai-o3-mini',
    name: 'o3-mini',
    provider: 'OpenAI',
    providerId: 'openai',
    contextLength: 200_000,
    reasoning: true,
    modalities: ['text', 'tools'],
  },
  {
    id: 'ollama-qwen32b',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Local (Ollama)',
    providerId: 'ollama',
    contextLength: 32_000,
    reasoning: false,
    modalities: ['text', 'tools'],
  },
  {
    id: 'ollama-llama33',
    name: 'Llama 3.3 70B',
    provider: 'Local (Ollama)',
    providerId: 'ollama',
    contextLength: 128_000,
    reasoning: false,
    modalities: ['text', 'tools'],
  },
];

export const AVAILABLE_MODELS = CATALOG_MODELS;

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

type ModelTab = 'all' | 'favorites' | 'recent';

function resolveEffortLabelKey(
  effort: string
): 'dialog.effort.auto' | 'effort.low' | 'effort.medium' | 'effort.high' | 'effort.max' {
  const norm = effort.trim().toLowerCase();
  if (norm === 'low' || norm === 'minimal' || norm === 'none') return 'effort.low';
  if (norm === 'medium' || norm === 'standard') return 'effort.medium';
  if (norm === 'high') return 'effort.high';
  if (norm === 'max' || norm === 'xhigh' || norm === 'ultra-code') return 'effort.max';
  return 'dialog.effort.auto';
}

export const ModelSelectorModal: React.FC<ModelSelectorModalProps> = ({
  currentModelId,
  currentEffort,
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  const dynamicModels = useStore($allAvailableModels);
  const providersList = useStore($providersList);
  const recentModelIds = useStore($recentModelsStore);
  const visibilityMap = useStore($modelVisibilityStore);
  const favoriteMap = useStore($favoriteModelsStore);

  const activeModelPool = dynamicModels.length > 0 ? dynamicModels : CATALOG_MODELS;

  const configuredProviderIds = useMemo(() => {
    const ids = new Set<string>();
    for (const p of providersList) {
      if ((p.apiKey && p.apiKey.trim()) || p.isCustom) {
        ids.add(p.id.toLowerCase());
      }
    }
    return ids;
  }, [providersList]);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<ModelTab>('all');
  const [activeModal, setActiveModal] = useState<'none' | 'integrations' | 'manage'>('none');
  const [hoveredModel, setHoveredModel] = useState<ModelOption | null>(null);
  const [flyoutPosition, setFlyoutPosition] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const [isMouseOverFlyout, setIsMouseOverFlyout] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const flyoutCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visibleModelPool = useMemo(() => {
    return activeModelPool.filter((m) => {
      const pid = (m.providerId || m.provider).toLowerCase();
      if (ALIAS_SUPPRESSION[pid]) return false;
      if (m.id.endsWith('-default') && !configuredProviderIds.has(pid)) return false;
      return isModelVisible(pid, m.id);
    });
  }, [activeModelPool, visibilityMap, configuredProviderIds]);

  const tabFilteredPool = useMemo(() => {
    if (activeTab === 'favorites') {
      return visibleModelPool.filter((m) =>
        Boolean(favoriteMap[`${m.providerId || m.provider.toLowerCase()}:${m.id}`])
      );
    }
    if (activeTab === 'recent') {
      const ordered: ModelOption[] = [];
      for (const id of recentModelIds) {
        const match = visibleModelPool.find((m) => m.id === id);
        if (match && !ordered.some((existing) => existing.id === match.id)) {
          ordered.push(match);
        }
      }
      return ordered;
    }
    return visibleModelPool;
  }, [activeTab, visibleModelPool, favoriteMap, recentModelIds]);

  const searchedModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tabFilteredPool;
    return tabFilteredPool.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        (m.providerId && m.providerId.toLowerCase().includes(q))
    );
  }, [searchQuery, tabFilteredPool]);

  const recentInlineModels = useMemo(() => {
    if (searchQuery.trim() || activeTab !== 'all') return [];
    const models: ModelOption[] = [];
    for (const id of recentModelIds) {
      const match = visibleModelPool.find((m) => m.id === id);
      if (match && !models.some((m) => m.id === match.id)) {
        models.push(match);
      }
    }
    return models;
  }, [recentModelIds, visibleModelPool, searchQuery, activeTab]);

  const groupedByProvider = useMemo(() => {
    const map = new Map<string, ModelOption[]>();
    for (const model of searchedModels) {
      const list = map.get(model.provider) ?? [];
      list.push(model);
      map.set(model.provider, list);
    }
    return Array.from(map.entries());
  }, [searchedModels]);

  const flatSelectableModels = useMemo(() => {
    if (searchQuery.trim() || activeTab !== 'all') {
      return searchedModels;
    }
    const list: ModelOption[] = [...recentInlineModels];
    for (const [, models] of groupedByProvider) {
      for (const m of models) {
        if (!list.some((existing) => existing.id === m.id)) {
          list.push(m);
        }
      }
    }
    return list;
  }, [recentInlineModels, groupedByProvider, searchedModels, searchQuery, activeTab]);

  const handleRowMouseEnter = (model: ModelOption, event: React.MouseEvent<HTMLElement>) => {
    if (flyoutCloseTimerRef.current) {
      clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setFlyoutPosition({
      top: rect.top,
      left: rect.right + 10,
    });
    setHoveredModel(model);
  };

  const handleRowMouseLeave = () => {
    flyoutCloseTimerRef.current = setTimeout(() => {
      if (!isMouseOverFlyout) {
        setHoveredModel(null);
      }
    }, 150);
  };

  const handleFlyoutMouseEnter = () => {
    setIsMouseOverFlyout(true);
    if (flyoutCloseTimerRef.current) {
      clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
  };

  const handleFlyoutMouseLeave = () => {
    setIsMouseOverFlyout(false);
    flyoutCloseTimerRef.current = setTimeout(() => {
      setHoveredModel(null);
    }, 150);
  };

  const handleSelectModel = (model: ModelOption) => {
    recordRecentModel(model.id);
    onSelectModel(model);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedIndex((prev) => (prev + 1) % Math.max(1, flatSelectableModels.length));
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedIndex(
        (prev) => (prev - 1 + flatSelectableModels.length) % Math.max(1, flatSelectableModels.length)
      );
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatSelectableModels[focusedIndex];
      if (target) {
        handleSelectModel(target);
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      const target = hoveredModel ?? flatSelectableModels[focusedIndex];
      if (target) {
        toggleFavoriteModel(`${target.providerId || target.provider.toLowerCase()}:${target.id}`);
      }
    }
  };

  const activeEffort = EFFORT_STEPS.find((step) => step.value === currentEffort);
  const effortLabel = activeEffort
    ? t(activeEffort.labelKey)
    : t(resolveEffortLabelKey(currentEffort));

  const renderModelItem = (m: ModelOption, showProvider = false) => {
    const isSelected = currentModelId === m.id;
    const isFavorite = Boolean(
      favoriteMap[`${m.providerId || m.provider.toLowerCase()}:${m.id}`]
    );

    return (
      <button
        key={m.id}
        type="button"
        onMouseEnter={(e) => handleRowMouseEnter(m, e)}
        onMouseLeave={handleRowMouseLeave}
        onClick={() => handleSelectModel(m)}
        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors cursor-pointer group ${
          isSelected ? 'modal-row-active' : 'modal-row'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="size-4 flex items-center justify-center shrink-0">
            {isSelected && <IconCheck size={14} strokeWidth={2} className="modal-text-primary" />}
          </span>
          <span
            className={`text-[13px] truncate ${
              isSelected
                ? 'modal-text-primary font-medium'
                : 'modal-text-secondary group-hover:modal-text-primary font-normal'
            }`}
          >
            {m.name}
          </span>
          {showProvider && (
            <span className="text-[11.5px] modal-text-muted truncate font-normal">
              {m.provider}
            </span>
          )}
          {isFavorite && activeTab !== 'favorites' && (
            <IconStar size={11} className="modal-text-muted fill-current opacity-60 shrink-0" />
          )}
        </div>

        {m.reasoning && (
          <div className="flex items-center gap-1 text-[11.5px] modal-text-muted group-hover:modal-text-secondary transition-colors shrink-0 ml-3">
            <span>{effortLabel}</span>
            <IconChevronRight size={13} className="opacity-40 group-hover:opacity-80" />
          </div>
        )}
      </button>
    );
  };

  const tabs: readonly { readonly id: ModelTab; readonly label: string }[] = [
    { id: 'all', label: t('dialog.model.filter.all') },
    { id: 'favorites', label: t('dialog.model.filter.favorites') },
    { id: 'recent', label: t('dialog.model.filter.recent') },
  ];

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('dialog.model.title')}
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-slot="dialog-container"
          className="relative w-[440px] max-w-[calc(100vw-32px)] max-h-[500px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150"
        >
          {/* Open Minimal Search Bar */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2.5 gap-2 shrink-0">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <IconSearch size={15} className="modal-text-muted shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setFocusedIndex(0);
                }}
                placeholder={t('dialog.model.search.placeholder')}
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

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setActiveModal('integrations')}
                className="p-1.5 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                title={t('dialog.model.connectProvider')}
                aria-label={t('dialog.model.connectProvider')}
              >
                <IconPlus size={15} />
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('manage')}
                className="p-1.5 rounded-lg modal-text-muted hover:modal-text-primary modal-row transition-colors cursor-pointer"
                title={t('dialog.model.manage')}
                aria-label={t('dialog.model.manage')}
              >
                <IconAdjustmentsHorizontal size={15} />
              </button>
            </div>
          </div>

          {/* Google / Anthropic Clean Underline Tab Bar */}
          <div
            role="tablist"
            className="px-4 border-b modal-border-subtle flex items-center gap-5 shrink-0"
          >
            {tabs.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setFocusedIndex(0);
                  }}
                  className={`relative py-2 text-[12px] transition-colors cursor-pointer select-none ${
                    isSelected
                      ? 'modal-text-primary font-medium'
                      : 'modal-text-muted hover:modal-text-secondary font-normal'
                  }`}
                >
                  {tab.label}
                  {isSelected && (
                    <span className="absolute inset-x-0 bottom-0 h-[1.5px] modal-tab-indicator rounded-full" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Featherlight Model List */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2 flex flex-col">
            {activeTab === 'all' ? (
              <>
                {recentInlineModels.length > 0 && (
                  <div className="flex flex-col mb-1">
                    <div className="px-3 pt-1.5 pb-1 text-[11px] font-medium modal-text-muted select-none">
                      {t('dialog.model.recent')}
                    </div>
                    {recentInlineModels.map((m) => renderModelItem(m, true))}
                  </div>
                )}

                {groupedByProvider.length === 0 ? (
                  <div className="text-center py-12 text-[12px] modal-text-muted">
                    {t('dialog.model.empty')}
                  </div>
                ) : (
                  groupedByProvider.map(([providerName, models]) => (
                    <div key={providerName} className="flex flex-col">
                      <div className="flex items-center gap-1.5 px-3 pt-3 pb-1 text-[11px] font-medium modal-text-muted select-none">
                        <ProviderIcon
                          providerId={models[0]?.providerId || providerName}
                          providerName={providerName}
                          size={12}
                          className="opacity-65"
                        />
                        <span>{providerName}</span>
                      </div>
                      {models.map((m) => renderModelItem(m, false))}
                    </div>
                  ))
                )}
              </>
            ) : searchedModels.length === 0 ? (
              <div className="text-center py-12 text-[12px] modal-text-muted">
                {activeTab === 'favorites' && !searchQuery.trim()
                  ? t('dialog.model.emptyFavorites')
                  : t('dialog.model.empty')}
              </div>
            ) : (
              <div className="flex flex-col pt-1">
                {searchedModels.map((m) => renderModelItem(m, true))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-t modal-border-subtle shrink-0">
            <span className="text-[11.5px] modal-text-muted">
              {t('effort.selector.label')}
            </span>
            <span className="text-[11.5px] font-medium modal-text-primary">
              {effortLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Hover Side Flyout with Segmented Effort Control + Real Capabilities */}
      {hoveredModel && (
        <ModelEffortFlyout
          model={hoveredModel}
          currentEffort={currentEffort}
          onSelectEffort={(eff) => {
            onSelectEffort(eff);
            setHoveredModel(null);
          }}
          isFavorite={Boolean(
            favoriteMap[
              `${hoveredModel.providerId || hoveredModel.provider.toLowerCase()}:${hoveredModel.id}`
            ]
          )}
          onToggleFavorite={() => {
            toggleFavoriteModel(
              `${hoveredModel.providerId || hoveredModel.provider.toLowerCase()}:${hoveredModel.id}`
            );
          }}
          top={flyoutPosition.top}
          left={flyoutPosition.left}
          onMouseEnter={handleFlyoutMouseEnter}
          onMouseLeave={handleFlyoutMouseLeave}
        />
      )}

      {activeModal === 'integrations' && (
        <IntegrationsModal
          onClose={() => setActiveModal('none')}
          onOpenManageModels={() => setActiveModal('manage')}
        />
      )}

      {activeModal === 'manage' && (
        <ManageModelsModal
          onClose={() => setActiveModal('none')}
          onOpenIntegrations={() => setActiveModal('integrations')}
        />
      )}
    </>
  );
};
