import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  IconSearch,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronRight,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $allAvailableModels,
  $recentModelsStore,
  $modelVisibilityStore,
  $favoriteModelsStore,
  recordRecentModel,
  toggleFavoriteModel,
  isModelVisible,
  type ModelOption,
} from '../../../core/providers/ProvidersBus';
import { ModelEffortFlyout } from './ModelEffortFlyout';
import { IntegrationsModal } from './IntegrationsModal';
import { ManageModelsModal } from './ManageModelsModal';

export type { ModelOption };

export interface ModelSelectorModalProps {
  readonly currentModelId: string;
  readonly currentEffort: string;
  readonly onSelectModel: (model: ModelOption) => void;
  readonly onSelectEffort: (effort: string) => void;
  readonly onClose: () => void;
}

export const CATALOG_MODELS: readonly ModelOption[] = [
  // Anthropic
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
  // DeepSeek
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
  // OpenAI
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
  // Local / Ollama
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

export const ModelSelectorModal: React.FC<ModelSelectorModalProps> = ({
  currentModelId,
  currentEffort,
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  const dynamicModels = useStore($allAvailableModels);
  const recentModelIds = useStore($recentModelsStore);
  const visibilityMap = useStore($modelVisibilityStore);
  const favoriteMap = useStore($favoriteModelsStore);

  const activeModelPool = dynamicModels.length > 0 ? dynamicModels : CATALOG_MODELS;

  const [searchQuery, setSearchQuery] = useState('');
  const [activeModal, setActiveModal] = useState<'none' | 'integrations' | 'manage'>('none');
  const [hoveredModel, setHoveredModel] = useState<ModelOption | null>(null);
  const [flyoutPosition, setFlyoutPosition] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [isMouseOverFlyout, setIsMouseOverFlyout] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const flyoutCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Visible models (filtered by visibility map & deduplicating provider aliases)
  const visibleModelPool = useMemo(() => {
    return activeModelPool.filter((m) => {
      const pid = (m.providerId || m.provider).toLowerCase();
      if (ALIAS_SUPPRESSION[pid]) return false;
      return isModelVisible(pid, m.id);
    });
  }, [activeModelPool, visibilityMap]);

  // Search filtered models
  const searchedModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleModelPool;
    return visibleModelPool.filter(
      (m) => m.name.toLowerCase().includes(q) || m.provider.toLowerCase().includes(q)
    );
  }, [searchQuery, visibleModelPool]);

  // Recent models
  const recentModels = useMemo(() => {
    if (searchQuery.trim()) return [];
    const models: ModelOption[] = [];
    for (const id of recentModelIds) {
      const match = visibleModelPool.find((m) => m.id === id);
      if (match && !models.some((m) => m.id === match.id)) {
        models.push(match);
      }
    }
    return models;
  }, [recentModelIds, visibleModelPool, searchQuery]);

  // Providers grouped models
  const groupedByProvider = useMemo(() => {
    const map = new Map<string, ModelOption[]>();
    for (const model of searchedModels) {
      const list = map.get(model.provider) ?? [];
      list.push(model);
      map.set(model.provider, list);
    }
    return Array.from(map.entries());
  }, [searchedModels]);

  // Flat list for keyboard navigation
  const flatSelectableModels = useMemo(() => {
    const list: ModelOption[] = [...recentModels];
    for (const [, models] of groupedByProvider) {
      for (const m of models) {
        if (!list.some((existing) => existing.id === m.id)) {
          list.push(m);
        }
      }
    }
    return list;
  }, [recentModels, groupedByProvider]);

  const handleRowMouseEnter = (model: ModelOption, event: React.MouseEvent<HTMLElement>) => {
    if (flyoutCloseTimerRef.current) {
      clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    if (model.reasoning) {
      const rect = event.currentTarget.getBoundingClientRect();
      setFlyoutPosition({
        top: rect.top,
        left: rect.right + 10,
      });
      setHoveredModel(model);
    } else {
      setHoveredModel(null);
    }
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

  // Keyboard navigation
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
      setFocusedIndex((prev) => (prev - 1 + flatSelectableModels.length) % Math.max(1, flatSelectableModels.length));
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
      const target = flatSelectableModels[focusedIndex];
      if (target) {
        toggleFavoriteModel(`${target.providerId || target.provider.toLowerCase()}:${target.id}`);
      }
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-selector-title"
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md animate-in fade-in duration-150 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-slot="dialog-container"
          className="relative w-[500px] max-w-[calc(100vw-32px)] max-h-[520px] bg-[#141416] border border-white/[0.08] rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150"
        >
          {/* Top Search Bar with Direct Action Buttons */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06] gap-2">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <IconSearch size={14} className="text-zv-muted shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setFocusedIndex(0);
                }}
                placeholder={t('dialog.model.search.placeholder')}
                className="w-full bg-transparent border-none text-[12px] text-zv-primary placeholder-zv-muted/70 outline-none"
                autoFocus
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Connect Provider Button (+) */}
              <button
                type="button"
                onClick={() => setActiveModal('integrations')}
                className="p-1.5 rounded-md text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
                title={t('dialog.model.connectProvider')}
                aria-label={t('dialog.model.connectProvider')}
              >
                <IconPlus size={15} />
              </button>

              {/* Manage Models Button (Sliders) */}
              <button
                type="button"
                onClick={() => setActiveModal('manage')}
                className="p-1.5 rounded-md text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] transition-colors cursor-pointer"
                title={t('dialog.model.manage')}
                aria-label={t('dialog.model.manage')}
              >
                <IconAdjustmentsHorizontal size={15} />
              </button>
            </div>
          </div>

          {/* Model List View */}
          <div className="flex-1 overflow-y-auto custom-scrollbar px-2 py-2 flex flex-col gap-2">
            {/* Recent Section */}
            {recentModels.length > 0 && (
              <div className="flex flex-col gap-0.5">
                <div className="px-2.5 py-1 text-[10px] font-semibold text-zv-muted/70 uppercase tracking-wider">
                  {t('dialog.model.recent')}
                </div>
                {recentModels.map((m) => {
                  const isSelected = currentModelId === m.id;
                  const isFav = Boolean(
                    favoriteMap[`${m.providerId || m.provider.toLowerCase()}:${m.id}`]
                  );
                  return (
                    <button
                      key={`recent-${m.id}`}
                      type="button"
                      onMouseEnter={(e) => handleRowMouseEnter(m, e)}
                      onMouseLeave={handleRowMouseLeave}
                      onClick={() => handleSelectModel(m)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer group ${
                        isSelected
                          ? 'bg-white/[0.06] text-zv-primary font-medium'
                          : 'text-zv-secondary hover:bg-white/[0.04] hover:text-zv-primary'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="size-4 flex items-center justify-center shrink-0">
                          {isSelected && <IconCheck size={13} className="text-zv-accent" />}
                        </span>
                        <span className="text-[12px] truncate">{m.name}</span>
                        <span className="text-[11px] text-zv-muted/70 truncate">{m.provider}</span>
                      </div>

                      {m.reasoning && (
                        <div className="flex items-center gap-1 text-[10.5px] text-zv-muted group-hover:text-zv-primary transition-colors shrink-0">
                          <span className="capitalize">{currentEffort}</span>
                          <IconChevronRight size={11} className="text-zv-muted" />
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Grouped by Provider */}
            {groupedByProvider.length === 0 ? (
              <div className="text-center py-8 text-[11.5px] text-zv-muted">
                {t('dialog.model.empty')}
              </div>
            ) : (
              groupedByProvider.map(([providerName, models]) => (
                <div key={providerName} className="flex flex-col gap-0.5">
                  <div className="px-2.5 py-1 text-[10px] font-semibold text-zv-muted/70 uppercase tracking-wider">
                    {providerName}
                  </div>
                  {models.map((m) => {
                    const isSelected = currentModelId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onMouseEnter={(e) => handleRowMouseEnter(m, e)}
                        onMouseLeave={handleRowMouseLeave}
                        onClick={() => handleSelectModel(m)}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer group ${
                          isSelected
                            ? 'bg-white/[0.06] text-zv-primary font-medium'
                            : 'text-zv-secondary hover:bg-white/[0.04] hover:text-zv-primary'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="size-4 flex items-center justify-center shrink-0">
                            {isSelected && <IconCheck size={13} className="text-zv-accent" />}
                          </span>
                          <span className="text-[12px] truncate">{m.name}</span>
                        </div>

                        {m.reasoning && (
                          <div className="flex items-center gap-1 text-[10.5px] text-zv-muted group-hover:text-zv-primary transition-colors shrink-0">
                            <span className="capitalize">{currentEffort}</span>
                            <IconChevronRight size={11} className="text-zv-muted" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Flyout Side Card for Reasoning Effort & Model Details */}
      {hoveredModel && (
        <ModelEffortFlyout
          model={hoveredModel}
          currentEffort={currentEffort}
          onSelectEffort={(eff) => {
            onSelectEffort(eff);
            setHoveredModel(null);
          }}
          isFavorite={Boolean(
            favoriteMap[`${hoveredModel.providerId || hoveredModel.provider.toLowerCase()}:${hoveredModel.id}`]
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

      {/* Sub-modals */}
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
