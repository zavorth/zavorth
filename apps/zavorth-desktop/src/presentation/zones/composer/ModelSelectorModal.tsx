import React, { useState, useMemo, useRef } from 'react';
import {
  IconSearch,
  IconPlus,
  IconAdjustmentsHorizontal,
  IconCheck,
  IconChevronRight,
  IconX,
  IconStar,
  IconPlugConnected,
  IconFolder,
} from '@tabler/icons-react';
import { $modelFoldersStore } from '../settings/panels/ModelFoldersSection';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import {
  $availableModels,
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

const ALIAS_SUPPRESSION: Record<string, string> = {
  claude: 'anthropic',
  gemini: 'google',
};

function resolveEffortLabelKey(
  effort: string,
): 'dialog.effort.auto' | 'effort.low' | 'effort.medium' | 'effort.high' | 'effort.max' {
  const norm = effort.trim().toLowerCase();
  if (norm === 'low' || norm === 'minimal' || norm === 'none') return 'effort.low';
  if (norm === 'medium' || norm === 'standard') return 'effort.medium';
  if (norm === 'high') return 'effort.high';
  if (norm === 'max' || norm === 'xhigh' || norm === 'ultra-code') return 'effort.max';
  return 'dialog.effort.auto';
}

function formatCompactContext(length?: number): string | null {
  if (!length || length <= 0) return null;
  if (length >= 1_000_000) {
    return `${Number((length / 1_000_000).toFixed(1))}M`;
  }
  return `${Math.round(length / 1_000)}k`;
}

export const ModelSelectorModal: React.FC<ModelSelectorModalProps> = ({
  currentModelId,
  currentEffort,
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  const availableModels = useStore($availableModels);
  const recentModelIds = useStore($recentModelsStore);
  const visibilityMap = useStore($modelVisibilityStore);
  const favoriteMap = useStore($favoriteModelsStore);
  const modelFolders = useStore($modelFoldersStore);

  const [searchQuery, setSearchQuery] = useState('');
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
    return availableModels.filter((m) => {
      const pid = (m.providerId || m.provider).toLowerCase();
      if (ALIAS_SUPPRESSION[pid]) return false;
      return isModelVisible(pid, m.id);
    });
  }, [availableModels, visibilityMap]);

  const searchedModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleModelPool;
    return visibleModelPool.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q) ||
        (m.providerId && m.providerId.toLowerCase().includes(q)),
    );
  }, [searchQuery, visibleModelPool]);

  const isSearching = searchQuery.trim().length > 0;

  const favoriteModels = useMemo(() => {
    if (isSearching) return [];
    return visibleModelPool.filter((m) =>
      Boolean(favoriteMap[`${m.providerId || m.provider.toLowerCase()}:${m.id}`]),
    );
  }, [isSearching, visibleModelPool, favoriteMap]);

  const recentModels = useMemo(() => {
    if (isSearching) return [];
    const favIds = new Set(favoriteModels.map((m) => m.id));
    const list: ModelOption[] = [];
    for (const id of recentModelIds) {
      if (favIds.has(id)) continue;
      const match = visibleModelPool.find((m) => m.id === id);
      if (match && !list.some((existing) => existing.id === match.id)) {
        list.push(match);
      }
    }
    return list.slice(0, 4);
  }, [isSearching, recentModelIds, visibleModelPool, favoriteModels]);

  const folderGroups = useMemo(() => {
    if (isSearching || modelFolders.length === 0) return [];
    return modelFolders
      .map((folder) => {
        const models = folder.modelIds
          .map((id) => visibleModelPool.find((m) => m.id === id))
          .filter((m): m is ModelOption => Boolean(m));
        return { folder, models };
      })
      .filter((entry) => entry.models.length > 0);
  }, [isSearching, modelFolders, visibleModelPool]);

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
    if (isSearching) return searchedModels;
    const seen = new Set<string>();
    const ordered: ModelOption[] = [];
    const pushUnique = (m: ModelOption): void => {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      ordered.push(m);
    };
    favoriteModels.forEach(pushUnique);
    recentModels.forEach(pushUnique);
    for (const [, models] of groupedByProvider) {
      models.forEach(pushUnique);
    }
    return ordered;
  }, [isSearching, searchedModels, favoriteModels, recentModels, groupedByProvider]);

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
        (prev) => (prev - 1 + flatSelectableModels.length) % Math.max(1, flatSelectableModels.length),
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatSelectableModels[focusedIndex];
      if (target) handleSelectModel(target);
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

  const activeEffortStep = EFFORT_STEPS.find((step) => step.value === currentEffort);
  const effortLabel = activeEffortStep
    ? t(activeEffortStep.labelKey)
    : t(resolveEffortLabelKey(currentEffort));

  const renderModelRow = (m: ModelOption, keyPrefix: string, showProvider: boolean) => {
    const isSelected = currentModelId === m.id;
    const favKey = `${m.providerId || m.provider.toLowerCase()}:${m.id}`;
    const isFavorite = Boolean(favoriteMap[favKey]);
    const compactCtx = formatCompactContext(m.contextLength);

    return (
      <div
        key={`${keyPrefix}-${m.id}`}
        onMouseEnter={(e) => handleRowMouseEnter(m, e)}
        onMouseLeave={handleRowMouseLeave}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl transition-colors group ${
          isSelected ? 'bg-zv-raised/90 text-zv-primary' : 'hover:bg-zv-hover/70 text-zv-secondary'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectModel(m)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span className="size-4 flex items-center justify-center shrink-0">
            {isSelected ? (
              <IconCheck size={14} stroke={2.2} className="text-zv-accent-solid" />
            ) : (
              <ProviderIcon
                providerId={m.providerId || m.provider}
                providerName={m.provider}
                size={13}
                className="opacity-65 group-hover:opacity-95 transition-opacity"
              />
            )}
          </span>
          <span
            className={`text-[13px] truncate tracking-[-0.01em] ${
              isSelected
                ? 'text-zv-primary font-medium'
                : 'text-zv-primary/90 group-hover:text-zv-primary font-normal'
            }`}
          >
            {m.name}
          </span>
          {showProvider && (
            <span className="text-[11px] text-zv-muted truncate">{m.provider}</span>
          )}
        </button>

        <div className="flex items-center gap-2 shrink-0">
          {compactCtx && (
            <span className="text-[10.5px] font-mono tabular-nums text-zv-muted/80">
              {compactCtx}
            </span>
          )}
          {m.reasoning && (
            <span className="inline-flex items-center gap-0.5 text-[11px] text-zv-muted group-hover:text-zv-secondary transition-colors">
              <span className="sr-only">{t('effort.selector.label')}: </span>
              <span>{effortLabel}</span>
              <IconChevronRight size={12} className="opacity-50 group-hover:opacity-90" />
            </span>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFavoriteModel(favKey);
            }}
            aria-label={isFavorite ? t('dialog.model.unfavorite') : t('dialog.model.favorite')}
            className={`p-1 rounded-md transition-opacity cursor-pointer ${
              isFavorite
                ? 'text-zv-warning opacity-90'
                : 'text-zv-muted opacity-0 group-hover:opacity-70 hover:!opacity-100'
            }`}
          >
            <IconStar size={12} className={isFavorite ? 'fill-current' : ''} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('dialog.model.title')}
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          data-slot="dialog-container"
          className="zv-popover-enter relative w-[420px] max-w-[calc(100vw-32px)] max-h-[520px] bg-zv-surface/98 backdrop-blur-xl border border-zv-line/80 rounded-2xl shadow-zv-xl flex flex-col text-[12px] overflow-hidden"
        >
          {/* Minimal Search Header */}
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zv-line/70 gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <IconSearch size={14} className="text-zv-muted shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setFocusedIndex(0);
                }}
                placeholder={t('dialog.model.search.placeholder')}
                className="w-full bg-transparent border-none text-[13px] text-zv-primary placeholder:text-zv-muted outline-none"
                autoFocus
              />
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="p-1 rounded-md text-zv-muted hover:text-zv-primary transition-colors cursor-pointer"
                >
                  <IconX size={13} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveModal('integrations')}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('dialog.model.connectProvider')}
                aria-label={t('dialog.model.connectProvider')}
              >
                <IconPlus size={14} />
              </button>

              <button
                type="button"
                onClick={() => setActiveModal('manage')}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
                title={t('dialog.model.manage')}
                aria-label={t('dialog.model.manage')}
              >
                <IconAdjustmentsHorizontal size={14} />
              </button>
            </div>
          </div>

          {/* Single Unified List (No Tabs) */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2 flex flex-col gap-1">
            {visibleModelPool.length === 0 ? (
              <div
                data-testid="model-selector-empty"
                className="flex flex-col items-center justify-center gap-3 py-12 px-6 text-center"
              >
                <div className="size-10 rounded-xl bg-zv-raised border border-zv-line flex items-center justify-center text-zv-muted">
                  <IconPlugConnected size={18} stroke={1.6} />
                </div>
                <p className="text-[12.5px] text-zv-secondary max-w-[260px] leading-relaxed">
                  {t('dialog.model.empty')}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveModal('integrations')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-accent-solid text-zv-accent-contrast text-[12px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <IconPlus size={13} />
                  <span>{t('dialog.model.connectProvider')}</span>
                </button>
              </div>
            ) : groupedByProvider.length === 0 ? (
              <div className="text-center py-10 text-[12px] text-zv-muted">
                {t('dialog.model.empty')}
              </div>
            ) : (
              <>
                {favoriteModels.length > 0 && (
                  <div className="flex flex-col gap-0.5 pb-1">
                    <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-zv-muted select-none">
                      {t('dialog.model.filter.favorites')}
                    </div>
                    {favoriteModels.map((m) => renderModelRow(m, 'fav', true))}
                  </div>
                )}

                {folderGroups.map(({ folder, models }) => (
                  <div
                    key={folder.id}
                    data-testid={`model-selector-folder-${folder.id}`}
                    className="flex flex-col gap-0.5 pb-1"
                  >
                    <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-zv-accent select-none">
                      <IconFolder size={12} />
                      <span>{folder.name}</span>
                    </div>
                    {models.map((m) => renderModelRow(m, `fld-${folder.id}`, true))}
                  </div>
                ))}

                {recentModels.length > 0 && (
                  <div className="flex flex-col gap-0.5 pb-1">
                    <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-zv-muted select-none">
                      {t('dialog.model.recent')}
                    </div>
                    {recentModels.map((m) => renderModelRow(m, 'rec', true))}
                  </div>
                )}

                {groupedByProvider.map(([providerName, models], idx) => (
                  <div
                    key={providerName}
                    className={`flex flex-col gap-0.5 ${
                      idx > 0 || favoriteModels.length > 0 || recentModels.length > 0
                        ? 'pt-1.5 border-t border-zv-line/45'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5 px-2.5 pt-1 pb-0.5 text-[11px] font-medium text-zv-muted select-none">
                      <ProviderIcon
                        providerId={models[0]?.providerId || providerName}
                        providerName={providerName}
                        size={12}
                        className="opacity-70"
                      />
                      <span>{providerName}</span>
                    </div>
                    {models.map((m) => renderModelRow(m, `prov-${providerName}`, false))}
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Hover Side Flyout with Clean Effort Selection */}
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
            ],
          )}
          onToggleFavorite={() => {
            toggleFavoriteModel(
              `${hoveredModel.providerId || hoveredModel.provider.toLowerCase()}:${hoveredModel.id}`,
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
