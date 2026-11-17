import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  IconSearch,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronRight,
  IconBrain,
  IconStar,
  IconClock,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator, BrandIcon } from '@zavorth/ui';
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

function formatContextBadge(tokens?: number): string {
  if (!tokens) return '128k';
  if (tokens >= 1_000_000) {
    const mi = tokens / 1_000_000;
    return `${Number.isInteger(mi) ? mi : mi.toFixed(1)}M`;
  }
  return `${Math.round(tokens / 1_000)}k`;
}

type ModelCategoryFilter = 'all' | 'recent' | 'reasoning' | 'favorites';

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
  const [activeFilter, setActiveFilter] = useState<ModelCategoryFilter>('all');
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

  // Filtered by category
  const categoryFilteredModels = useMemo(() => {
    if (activeFilter === 'recent') {
      return visibleModelPool.filter((m) => recentModelIds.includes(m.id));
    }
    if (activeFilter === 'reasoning') {
      return visibleModelPool.filter((m) => m.reasoning);
    }
    if (activeFilter === 'favorites') {
      return visibleModelPool.filter((m) => {
        const key = `${m.providerId || m.provider.toLowerCase()}:${m.id}`;
        return Boolean(favoriteMap[key]);
      });
    }
    return visibleModelPool;
  }, [visibleModelPool, activeFilter, recentModelIds, favoriteMap]);

  // Search filtered models
  const searchedModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categoryFilteredModels;
    return categoryFilteredModels.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        (m.providerId && m.providerId.toLowerCase().includes(q))
    );
  }, [searchQuery, categoryFilteredModels]);

  // Recent models for "All" view
  const recentModels = useMemo(() => {
    if (searchQuery.trim() || activeFilter !== 'all') return [];
    const models: ModelOption[] = [];
    for (const id of recentModelIds) {
      const match = visibleModelPool.find((m) => m.id === id);
      if (match && !models.some((m) => m.id === match.id)) {
        models.push(match);
      }
    }
    return models;
  }, [recentModelIds, visibleModelPool, searchQuery, activeFilter]);

  // Grouped by Provider for clean hierarchy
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
    if (activeFilter !== 'all' || searchQuery.trim()) {
      return searchedModels;
    }
    const list: ModelOption[] = [...recentModels];
    for (const [, models] of groupedByProvider) {
      for (const m of models) {
        if (!list.some((existing) => existing.id === m.id)) {
          list.push(m);
        }
      }
    }
    return list;
  }, [recentModels, groupedByProvider, searchedModels, activeFilter, searchQuery]);

  const handleRowMouseEnter = (model: ModelOption, event: React.MouseEvent<HTMLElement>) => {
    if (flyoutCloseTimerRef.current) {
      clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    if (model.reasoning) {
      const rect = event.currentTarget.getBoundingClientRect();
      setFlyoutPosition({
        top: rect.top,
        left: rect.right + 12,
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

  const renderModelItem = (m: ModelOption, isRecentSection = false) => {
    const isSelected = currentModelId === m.id;
    const favKey = `${m.providerId || m.provider.toLowerCase()}:${m.id}`;
    const isFav = Boolean(favoriteMap[favKey]);

    return (
      <button
        key={`${isRecentSection ? 'rec-' : ''}${m.id}`}
        type="button"
        onMouseEnter={(e) => handleRowMouseEnter(m, e)}
        onMouseLeave={handleRowMouseLeave}
        onClick={() => handleSelectModel(m)}
        className={`group relative flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer ${
          isSelected
            ? 'bg-white/[0.08] text-zv-primary border-l-2 border-zv-accent shadow-sm'
            : 'text-zv-secondary hover:bg-white/[0.04] hover:text-zv-primary'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          {/* Brand Icon Avatar */}
          <div className="size-7 rounded-lg bg-black/40 border border-white/[0.08] flex items-center justify-center shrink-0 shadow-inner group-hover:border-white/[0.16] transition-colors">
            <BrandIcon name={m.providerId || m.provider.toLowerCase()} size={16} />
          </div>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] font-medium truncate text-zv-primary group-hover:text-zv-accent transition-colors">
                {m.name}
              </span>
              {isSelected && (
                <span className="size-1.5 rounded-full bg-zv-accent shrink-0 animate-pulse" />
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-zv-muted">
              <span className="truncate">{m.provider}</span>
              <span className="text-white/[0.1]">•</span>
              <span className="font-mono text-[9.5px] px-1 rounded bg-white/[0.04]">
                {formatContextBadge(m.contextLength)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-3">
          {/* Reasoning Effort Pill */}
          {m.reasoning && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-purple-500/10 text-purple-300 border border-purple-500/20 group-hover:border-purple-500/40 transition-colors">
              <IconBrain size={11} className="text-purple-400" />
              <span className="capitalize">{currentEffort}</span>
              <IconChevronRight size={10} className="text-purple-400/70" />
            </div>
          )}

          {/* Favorite Toggle Star */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFavoriteModel(favKey);
            }}
            className={`p-1 rounded-md transition-all cursor-pointer ${
              isFav
                ? 'text-amber-400 hover:text-amber-300'
                : 'text-zv-muted/30 group-hover:text-zv-muted hover:!text-amber-300'
            }`}
            title={isFav ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}
            aria-label={isFav ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}
          >
            <IconStar size={13} fill={isFav ? 'currentColor' : 'none'} />
          </button>
        </div>
      </button>
    );
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="model-selector-title"
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xl animate-in fade-in duration-150 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-slot="dialog-container"
          className="relative w-[540px] max-w-[calc(100vw-32px)] max-h-[580px] bg-[#121316]/95 border border-white/[0.08] rounded-2xl shadow-[0_32px_80px_rgba(0,0,0,0.85)] flex flex-col text-[12px] overflow-hidden backdrop-blur-2xl animate-in zoom-in-95 duration-150"
        >
          {/* Top Bar with Integrated Search & Action Buttons */}
          <div className="flex flex-col border-b border-white/[0.06] bg-white/[0.01]">
            <div className="flex items-center justify-between px-4 py-3 gap-2">
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <IconSearch size={15} className="text-zv-muted shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setFocusedIndex(0);
                  }}
                  placeholder={t('dialog.model.search.placeholder')}
                  className="w-full bg-transparent border-none text-[13px] text-zv-primary placeholder-zv-muted/60 outline-none"
                  autoFocus
                />
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="p-1 rounded text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                  >
                    <IconX size={13} />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-white/[0.06]">
                {/* Connect Provider Button (+) */}
                <button
                  type="button"
                  onClick={() => setActiveModal('integrations')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] border border-white/[0.05] hover:border-white/[0.1] transition-all cursor-pointer text-[11px] font-medium"
                  title={t('dialog.model.connectProvider')}
                  aria-label={t('dialog.model.connectProvider')}
                >
                  <IconPlus size={13} />
                  <span>{t('dialog.model.connectProvider')}</span>
                </button>

                {/* Manage Models Button (Sliders) */}
                <button
                  type="button"
                  onClick={() => setActiveModal('manage')}
                  className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-white/[0.06] border border-white/[0.05] hover:border-white/[0.1] transition-all cursor-pointer"
                  title={t('dialog.model.manage')}
                  aria-label={t('dialog.model.manage')}
                >
                  <IconAdjustmentsHorizontal size={15} />
                </button>
              </div>
            </div>

            {/* Segmented Filter Pills */}
            <div className="flex items-center gap-1.5 px-4 pb-2.5 overflow-x-auto text-[11px] custom-scrollbar">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer font-medium shrink-0 ${
                  activeFilter === 'all'
                    ? 'bg-zv-accent/15 text-zv-accent border border-zv-accent/30 shadow-sm'
                    : 'bg-white/[0.025] text-zv-muted hover:text-zv-secondary border border-white/[0.05]'
                }`}
              >
                <IconSparkles size={12} />
                <span>{t('dialog.model.filter.all')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('recent')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer font-medium shrink-0 ${
                  activeFilter === 'recent'
                    ? 'bg-zv-accent/15 text-zv-accent border border-zv-accent/30 shadow-sm'
                    : 'bg-white/[0.025] text-zv-muted hover:text-zv-secondary border border-white/[0.05]'
                }`}
              >
                <IconClock size={12} />
                <span>{t('dialog.model.filter.recent')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('reasoning')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer font-medium shrink-0 ${
                  activeFilter === 'reasoning'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/35 shadow-sm'
                    : 'bg-white/[0.025] text-zv-muted hover:text-zv-secondary border border-white/[0.05]'
                }`}
              >
                <IconBrain size={12} />
                <span>{t('dialog.model.filter.reasoning')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('favorites')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer font-medium shrink-0 ${
                  activeFilter === 'favorites'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 shadow-sm'
                    : 'bg-white/[0.025] text-zv-muted hover:text-zv-secondary border border-white/[0.05]'
                }`}
              >
                <IconStar size={12} />
                <span>{t('dialog.model.filter.favorites')}</span>
              </button>
            </div>
          </div>

          {/* Model List View */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3 flex flex-col gap-3">
            {/* Recent Section (Only shown in 'all' filter and when not searching) */}
            {recentModels.length > 0 && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1.5 px-2 text-[10px] font-semibold text-zv-muted/70 uppercase tracking-wider">
                  <IconClock size={11} />
                  <span>{t('dialog.model.recent')}</span>
                </div>
                <div className="flex flex-col gap-1">
                  {recentModels.map((m) => renderModelItem(m, true))}
                </div>
              </div>
            )}

            {/* Providers Grouped Sections or Flat Searched List */}
            {groupedByProvider.length === 0 ? (
              <div className="text-center py-12 text-[12px] text-zv-muted flex flex-col items-center gap-2">
                <IconSearch size={22} className="text-zv-muted/40" />
                <span>{t('dialog.model.empty')}</span>
              </div>
            ) : (
              groupedByProvider.map(([providerName, models]) => (
                <div key={providerName} className="flex flex-col gap-1">
                  <div className="px-2 text-[10px] font-semibold text-zv-muted/70 uppercase tracking-wider">
                    {providerName}
                  </div>
                  <div className="flex flex-col gap-1">
                    {models.map((m) => renderModelItem(m, false))}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Bottom Keyboard Shortcuts Dock */}
          <div className="px-4 py-2 border-t border-white/[0.06] bg-black/30 flex items-center justify-between text-[10.5px] text-zv-muted/70">
            <span>{t('dialog.model.shortcuts')}</span>
            <span className="font-mono text-[9.5px]">Zavorth AI Mesh</span>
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
