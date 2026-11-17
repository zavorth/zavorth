import React, { useState, useMemo, useRef } from 'react';
import {
  IconSearch,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronRight,
  IconX,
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
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        (m.providerId && m.providerId.toLowerCase().includes(q))
    );
  }, [searchQuery, visibleModelPool]);

  // Recent models for top section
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
    if (searchQuery.trim()) {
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
  }, [recentModels, groupedByProvider, searchedModels, searchQuery]);

  const handleRowMouseEnter = (model: ModelOption, event: React.MouseEvent<HTMLElement>) => {
    if (flyoutCloseTimerRef.current) {
      clearTimeout(flyoutCloseTimerRef.current);
      flyoutCloseTimerRef.current = null;
    }
    if (model.reasoning) {
      const rect = event.currentTarget.getBoundingClientRect();
      setFlyoutPosition({
        top: rect.top,
        left: rect.right + 8,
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

    return (
      <button
        key={m.id}
        type="button"
        onMouseEnter={(e) => handleRowMouseEnter(m, e)}
        onMouseLeave={handleRowMouseLeave}
        onClick={() => handleSelectModel(m)}
        className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-left transition-colors cursor-pointer group ${
          isSelected
            ? 'modal-row-active font-medium'
            : 'modal-text-secondary modal-row'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="size-4 flex items-center justify-center shrink-0">
            {isSelected ? (
              <IconCheck size={13} className="text-zv-accent-solid shrink-0" />
            ) : (
              <span className="size-1 rounded-full modal-text-muted opacity-30 group-hover:opacity-75 transition-opacity" />
            )}
          </span>
          <span className="text-[12.5px] truncate">{m.name}</span>
          {showProvider && (
            <span className="text-[11px] modal-text-muted truncate ml-1">{m.provider}</span>
          )}
        </div>

        {m.reasoning && (
          <div className="flex items-center gap-1 text-[11px] modal-text-muted group-hover:modal-text-secondary transition-colors shrink-0">
            <span className="capitalize">{currentEffort}</span>
            <IconChevronRight size={11} className="opacity-50 group-hover:opacity-100 transition-opacity" />
          </div>
        )}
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
          className="relative w-[450px] max-w-[calc(100vw-32px)] max-h-[500px] modal-surface border modal-border-subtle rounded-xl shadow-2xl flex flex-col text-[12px] overflow-hidden animate-in zoom-in-95 duration-150"
        >
          {/* Top Search Bar with Clean Action Buttons */}
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b modal-border-subtle gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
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

            <div className="flex items-center gap-1 shrink-0 pl-2 border-l modal-border-subtle">
              {/* Connect Provider Button (+) */}
              <button
                type="button"
                onClick={() => setActiveModal('integrations')}
                className="p-1.5 rounded-md modal-text-muted hover:opacity-100 modal-row transition-colors cursor-pointer"
                title={t('dialog.model.connectProvider')}
                aria-label={t('dialog.model.connectProvider')}
              >
                <IconPlus size={14} />
              </button>

              {/* Manage Models Button (Sliders) */}
              <button
                type="button"
                onClick={() => setActiveModal('manage')}
                className="p-1.5 rounded-md modal-text-muted hover:opacity-100 modal-row transition-colors cursor-pointer"
                title={t('dialog.model.manage')}
                aria-label={t('dialog.model.manage')}
              >
                <IconAdjustmentsHorizontal size={14} />
              </button>
            </div>
          </div>

          {/* Model List View */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2 flex flex-col gap-2">
            {/* Recent Section (When not searching) */}
            {recentModels.length > 0 && (
              <div className="flex flex-col gap-0.5">
                <div className="px-2.5 py-1 text-[10px] font-medium modal-text-muted uppercase tracking-wider select-none">
                  {t('dialog.model.recent')}
                </div>
                {recentModels.map((m) => renderModelItem(m, true))}
              </div>
            )}

            {/* Providers Grouped Sections or Flat Searched List */}
            {groupedByProvider.length === 0 ? (
              <div className="text-center py-10 text-[11.5px] modal-text-muted">
                {t('dialog.model.empty')}
              </div>
            ) : (
              groupedByProvider.map(([providerName, models]) => (
                <div key={providerName} className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-medium modal-text-muted uppercase tracking-wider select-none">
                    <ProviderIcon
                      providerId={models[0]?.providerId || providerName}
                      providerName={providerName}
                      size={12}
                      className="opacity-70"
                    />
                    <span>{providerName}</span>
                  </div>
                  {models.map((m) => renderModelItem(m, false))}
                </div>
              ))
            )}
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
