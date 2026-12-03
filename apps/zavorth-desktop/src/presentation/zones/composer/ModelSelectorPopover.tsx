import React, { useState, useMemo } from 'react';
import { IconCheck, IconSearch, IconChevronRight, IconChevronDown } from '@tabler/icons-react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { EFFORT_STEPS, EffortSlider } from './EffortSlider';
import {
  ModelSelectorModal,
  type ModelSelectorModalProps,
  CATALOG_MODELS,
  AVAILABLE_MODELS,
} from './ModelSelectorModal';
import { $allAvailableModels, type ModelOption } from '../../../core/providers/ProvidersBus';

export type { ModelOption };
export type ModelSelectorPopoverProps = ModelSelectorModalProps;
export { CATALOG_MODELS, AVAILABLE_MODELS, ModelSelectorModal };

/** Backwards-compatible export routing to the centered modal with backdrop blur. */
export const ModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = (props) => {
  return <ModelSelectorModal {...props} />;
};

/** Compact inline selector retained for hosts that use the original popover surface. */
export const LegacyModelSelectorPopover: React.FC<ModelSelectorPopoverProps> = ({
  currentModelId,
  currentEffort,
  onSelectModel,
  onSelectEffort,
  onClose,
}) => {
  const t = useTranslator();
  const dynamicModels = useStore($allAvailableModels);
  const activeModelPool = dynamicModels.length > 0 ? dynamicModels : CATALOG_MODELS;

  const [searchQuery, setSearchQuery] = useState('');
  const [isEffortExpanded, setIsEffortExpanded] = useState(false);
  const activeEffort = EFFORT_STEPS.find((step) => step.value === currentEffort);
  const effortLabel = activeEffort ? t(activeEffort.labelKey) : currentEffort;

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeModelPool;
    return activeModelPool.filter(
      (model) =>
        model.name.toLowerCase().includes(q) || model.provider.toLowerCase().includes(q),
    );
  }, [searchQuery, activeModelPool]);

  const groupedByProvider = useMemo(() => {
    const map = new Map<string, ModelOption[]>();
    for (const model of filteredModels) {
      const list = map.get(model.provider) ?? [];
      list.push(model);
      map.set(model.provider, list);
    }
    return Array.from(map.entries());
  }, [filteredModels]);

  return (
    <div
      role="dialog"
      aria-label={t('composer.model.title')}
      className="absolute bottom-full right-0 mb-2 w-[260px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1 z-50 flex flex-col gap-0.5 text-[11.5px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="relative px-1 pt-0.5 pb-1">
        <IconSearch size={12} className="absolute left-3 top-2.5 text-zv-muted" />
        <input
          type="text"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={t('composer.model.search')}
          className="w-full bg-zv-canvas border border-zv-line focus:border-zv-line-accent rounded-lg pl-7 pr-2 py-1 text-[11px] text-zv-primary placeholder-zv-muted outline-none transition-colors"
          autoFocus
        />
      </div>

      <div className="flex flex-col gap-1.5 max-h-[190px] overflow-y-auto custom-scrollbar px-1 py-0.5">
        {groupedByProvider.length === 0 ? (
          <div className="text-center py-4 text-[11px] text-zv-muted">
            {t('composer.model.empty')}
          </div>
        ) : (
          groupedByProvider.map(([providerName, models]) => (
            <div key={providerName} className="flex flex-col gap-0.5">
              <div className="px-2 pt-0.5 pb-0.5 text-[9px] font-semibold text-zv-muted uppercase tracking-wider">
                {providerName}
              </div>
              {models.map((model) => {
                const isSelected = currentModelId === model.id;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => {
                      onSelectModel(model);
                      onClose();
                    }}
                    className={`flex items-center justify-between px-2 py-1 rounded-md text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-zv-raised text-zv-primary font-medium'
                        : 'text-zv-secondary hover:bg-zv-hover hover:text-zv-primary'
                    }`}
                  >
                    <span className="text-[11.5px] tracking-tight">{model.name}</span>
                    {isSelected && <IconCheck size={12} className="text-zv-accent shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      <div className="border-t border-zv-line pt-1 mt-0.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => setIsEffortExpanded((expanded) => !expanded)}
          className="flex items-center justify-between px-2 py-1 rounded-md text-left text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="font-medium text-[11.5px] text-zv-primary">
            {t('effort.selector.label')}
          </span>
          <div className="flex items-center gap-1 text-[11px] text-zv-muted">
            <span>{effortLabel}</span>
            {isEffortExpanded ? (
              <IconChevronDown size={11} className="text-zv-disabled" />
            ) : (
              <IconChevronRight size={11} className="text-zv-disabled" />
            )}
          </div>
        </button>

        {isEffortExpanded && (
          <div className="px-1 pb-1 pt-0.5">
            <EffortSlider
              currentEffort={currentEffort}
              onChangeEffort={onSelectEffort}
              onReset={() => onSelectEffort('high')}
            />
          </div>
        )}
      </div>
    </div>
  );
};
