import React, { useState, useMemo, useRef } from 'react';
import {
  IconSearch,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronRight,
  IconX,
  IconBrain,
  IconStar,
  IconClock,
  IconLayersSubtract,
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
  // Anthropic
  {
    id: 'claude-37-sonnet',
    name: 'Claude 3.7 Sonnet',
    provider: 'Anthropic',
    providerId: 'anthropic',
    contextLength: 200_000,
    reasoning: true,
  },
  {
    id: 'claude-opus-35',
    name: 'Opus 3.5',
    provider: 'Anthropic',
    providerId: 'anthropic',
    contextLength: 200_000,
    reasoning: true,
  },
  {
    id: 'claude-35-haiku',
    name: 'Claude 3.5 Haiku',
    provider: 'Anthropic',
    providerId: 'anthropic',
    contextLength: 200_000,
    reasoning: false,
  },
  // DeepSeek
  {
    id: 'deepseek-v4',
    name: 'DeepSeek-V4.1-Flash',
    provider: 'DeepSeek',
    providerId: 'deepseek',
    contextLength: 128_000,
    reasoning: false,
  },
  {
    id: 'deepseek-r1',
    name: 'DeepSeek-R1',
    provider: 'DeepSeek',
    providerId: 'deepseek',
    contextLength: 128_000,
    reasoning: true,
  },
  // OpenAI
  {
    id: 'openai-gpt4o',
    name: 'GPT-4o',
    provider: 'OpenAI',
    providerId: 'openai',
    contextLength: 128_000,
    reasoning: false,
  },
  {
    id: 'openai-o3-mini',
    name: 'o3-mini',
    provider: 'OpenAI',
    providerId: 'openai',
    contextLength: 200_000,
    reasoning: true,
  },
  // Local / Ollama
  {
    id: 'ollama-qwen32b',
    name: 'Qwen 2.5 Coder 32B',
    provider: 'Local (Ollama)',
    providerId: 'ollama',
    contextLength: 32_000,
    reasoning: false,
  },
  {
    id: 'ollama-llama33',
    name: 'Llama 3.3 70B',
    provider: 'Local (Ollama)',
    providerId: 'ollama',
    contextLength: 128_000,
    reasoning: false,
  },
];

export const AVAILABLE_MODELS = CATALOG_MODELS;

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

type QuickFilter = 'all' | 'reasoning' | 'favorites' | 'recent';

function formatContext(len?: number): string {
  if (!len) return '';
  if (len >= 1_000_000) return `${(len / 1_000_000).toFixed(0)}M`;
  return `${Math.round(len / 1_000)}k`;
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
  const recentModelIds = useStore($recentModelsStore);
  const visibilityMap = useStore($modelVisibilityStore);
  const favoriteMap = useStore($favoriteModelsStore);

  const activeModelPool = dynamicModels.length > 0 ? dynamicModels : CATALOG_MODELS;

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<QuickFilter>('all');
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

  // Filtered by quick filter
  const filterAppliedPool = useMemo(() => {
    switch (activeFilter) {
      case 'reasoning':
        return visibleModelPool.filter((m) => Boolean(m.reasoning));
      case 'favorites':
        return visibleModelPool.filter((m) =>
          Boolean(favoriteMap[`${m.providerId || m.provider.toLowerCase()}:${m.id}`])
        );
      case 'recent':
        return visibleModelPool.filter((m) => recentModelIds.includes(m.id));
      case 'all':
      default:
        return visibleModelPool;
    }
  }, [visibleModelPool, activeFilter, favoriteMap, recentModelIds]);

  // Search filtered models
  const searchedModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return filterAppliedPool;
    return filterAppliedPool.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        (m.providerId && m.providerId.toLowerCase().includes(q))
    );
  }, [searchQuery, filterAppliedPool]);

  // Recent models for top section (only shown when in 'all' filter and not searching)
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
    if (searchQuery.trim() || activeFilter !== 'all') {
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
  }, [recentModels, groupedByProvider, searchedModels, searchQuery, activeFilter]);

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

  const renderModelItem = (m: ModelOption, showProvider = false) => {
    const isSelected = currentModelId === m.id;
    const isFavorite = Boolean(
      favoriteMap[`${m.providerId || m.provider.toLowerCase()}:${m.id}`]
    );
    const ctx = formatContext(m.contextLength);

    return (
      <button
        key={m.id}
        type="button"
        onMouseEnter={(e) => handleRowMouseEnter(m, e)}
        onMouseLeave={handleRowMouseLeave}
        onClick={() => handleSelectModel(m)}
        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-all duration-150 cursor-pointer group ${
          isSelected
            ? 'modal-row-active font-medium border-l-2 border-zv-accent-solid pl-2.5'
            : 'modal-text-secondary modal-row'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Provider brand squircle */}
          <div className="size-7 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] border modal-border-subtle flex items-center justify-center shrink-0">
            <ProviderIcon
              providerId={m.providerId || m.provider}
              providerName={m.provider}
              size={14}
              className={isSelected ? 'text-zv-primary' : 'modal-text-secondary group-hover:text-zv-primary'}
            />
          </div>

          {/* Model info */}
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className={`text-[12.5px] truncate ${isSelected ? 'text-zv-primary font-medium' : 'text-zv-primary group-hover:text-zv-primary'}`}>
                {m.name}
              </span>
              {isFavorite && (
                <IconStar size={11} className="text-amber-400 fill-amber-400 shrink-0" />
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] modal-text-muted">
              {showProvider && <span>{m.provider}</span>}
              {showProvider && ctx && <span>·</span>}
              {ctx && <span>{ctx}</span>}
            </div>
          </div>
        </div>

        {/* Right side affordances */}
        <div className="flex items-center gap-2 shrink-0 ml-2">
          {m.reasoning && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/[0.03] dark:bg-white/[0.04] border modal-border-subtle text-[11px] font-medium text-zv-primary group-hover:border-zv-primary transition-colors">
              <IconBrain size={12} className="opacity-70" />
              <span className="capitalize">{currentEffort}</span>
              <IconChevronRight size={10} className="opacity-40" />
            </div>
          )}

          {isSelected && (
            <span className="size-4 rounded-full bg-zv-accent-solid text-white flex items-center justify-center shrink-0">
              <IconCheck size={11} strokeWidth={3} />
            </span>
          )}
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
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-150 p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-slot="dialog-container"
          className="relative w-[480px] max-w-[calc(100vw-32px)] max-h-[560px] modal-surface border modal-border-subtle rounded-2xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150"
        >
          {/* Top Bar with Integrated Search & Studio Action Buttons */}
          <div className="p-3 border-b modal-border-subtle flex flex-col gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              {/* Rounded Search Container */}
              <div className="flex items-center gap-2 flex-1 min-w-0 bg-black/[0.03] dark:bg-white/[0.04] border modal-border-subtle rounded-xl px-3 py-1.5 focus-within:border-zv-primary transition-colors">
                <IconSearch size={14} className="modal-text-muted shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setFocusedIndex(0);
                  }}
                  placeholder={t('dialog.model.search.placeholder')}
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

              {/* Action Buttons */}
              <button
                type="button"
                onClick={() => setActiveModal('integrations')}
                className="p-2 rounded-xl modal-row border modal-border-subtle modal-text-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
                title={t('dialog.model.connectProvider')}
                aria-label={t('dialog.model.connectProvider')}
              >
                <IconPlus size={15} />
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('manage')}
                className="p-2 rounded-xl modal-row border modal-border-subtle modal-text-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
                title={t('dialog.model.manage')}
                aria-label={t('dialog.model.manage')}
              >
                <IconAdjustmentsHorizontal size={15} />
              </button>
            </div>

            {/* Studio Filter Pills Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveFilter('all')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                  activeFilter === 'all'
                    ? 'bg-zv-accent-solid text-white font-medium shadow-sm'
                    : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
                }`}
              >
                <IconLayersSubtract size={12} />
                <span>{t('dialog.model.filter.all')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('reasoning')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                  activeFilter === 'reasoning'
                    ? 'bg-zv-accent-solid text-white font-medium shadow-sm'
                    : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
                }`}
              >
                <IconBrain size={12} />
                <span>{t('dialog.model.filter.reasoning')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('favorites')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                  activeFilter === 'favorites'
                    ? 'bg-zv-accent-solid text-white font-medium shadow-sm'
                    : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
                }`}
              >
                <IconStar size={12} />
                <span>{t('dialog.model.filter.favorites')}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveFilter('recent')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer ${
                  activeFilter === 'recent'
                    ? 'bg-zv-accent-solid text-white font-medium shadow-sm'
                    : 'modal-toggle-off modal-text-secondary hover:text-zv-primary border modal-border-subtle'
                }`}
              >
                <IconClock size={12} />
                <span>{t('dialog.model.filter.recent')}</span>
              </button>
            </div>
          </div>

          {/* Model List View */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2.5 flex flex-col gap-2">
            {/* Recent Section (When in 'all' filter and not searching) */}
            {recentModels.length > 0 && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 px-3 pt-1 pb-1 text-[11px] font-medium modal-text-muted select-none">
                  <IconClock size={13} className="opacity-70" />
                  <span>{t('dialog.model.recent')}</span>
                  <span className="flex-1 h-px modal-border-subtle border-t opacity-40 ml-1" />
                </div>
                {recentModels.map((m) => renderModelItem(m, true))}
              </div>
            )}

            {/* Providers Grouped Sections or Searched List */}
            {groupedByProvider.length === 0 ? (
              <div className="text-center py-12 text-[12px] modal-text-muted">
                {t('dialog.model.empty')}
              </div>
            ) : (
              groupedByProvider.map(([providerName, models]) => (
                <div key={providerName} className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 px-3 pt-2 pb-1 text-[11px] font-medium modal-text-muted select-none">
                    <ProviderIcon
                      providerId={models[0]?.providerId || providerName}
                      providerName={providerName}
                      size={13}
                      className="opacity-70"
                    />
                    <span>{providerName}</span>
                    <span className="text-[10px] opacity-60">({models.length})</span>
                    <span className="flex-1 h-px modal-border-subtle border-t opacity-40 ml-1" />
                  </div>
                  {models.map((m) => renderModelItem(m, false))}
                </div>
              ))
            )}
          </div>

          {/* Minimalist Shortcuts Status Footer */}
          <div className="px-4 py-2 border-t modal-border-subtle flex items-center justify-between text-[10.5px] modal-text-muted shrink-0 select-none">
            <span>{t('dialog.model.shortcuts')}</span>
          </div>
        </div>
      </div>

      {/* Flyout Side Card for Reasoning Effort */}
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
