import { useEffect, useMemo, useRef, useState, memo } from 'react';
import { Check as CheckIcon, Search as SearchIcon, Server as ServerIcon } from '../icons';
import type { ModelOption } from '../modelCatalog';
import { t } from '../i18n';
import { filterModelOptions, groupModelOptionsByFamily } from '../composer/modelPickerLogic';

interface ModelPickerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelOptions: ModelOption[];
  selectedModel: string;
  onSelectModel: (modelId: string) => void;
  onProviderSetup?: () => void;
}

/**
 * Compact model popover anchored to the composer trigger.
 * Renders exactly the models the runtime reports as connected, with search
 * across label, family, and id, so long provider lists stay navigable.
 */
export const ModelPickerDialog = memo(function ModelPickerDialog({
  isOpen,
  onClose,
  modelOptions,
  selectedModel,
  onSelectModel,
  onProviderSetup,
}: ModelPickerDialogProps) {
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const filteredModels = useMemo(
    () => filterModelOptions(modelOptions, search),
    [modelOptions, search],
  );
  const groupedModels = useMemo(
    () => groupModelOptionsByFamily(filteredModels),
    [filteredModels],
  );

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setActiveIndex(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const selectedPosition = filteredModels.findIndex((model) => model.id === selectedModel);
    setActiveIndex(selectedPosition >= 0 ? selectedPosition : 0);
  }, [isOpen, filteredModels, selectedModel]);

  useEffect(() => {
    if (!isOpen) return;
    listRef.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  if (!isOpen) return null;

  function choose(modelId: string) {
    onSelectModel(modelId);
    onClose();
  }

  function onListKeyDown(event: React.KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.key === 'Enter') {
      const current = filteredModels[activeIndex];
      if (current) choose(current.id);
      return;
    }
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    setActiveIndex((current) => {
      if (filteredModels.length === 0) return 0;
      return (current + delta + filteredModels.length) % filteredModels.length;
    });
  }

  let position = -1;

  return (
    <div className="zvd-model-popover" role="menu" aria-label={t('modelPicker.search')}>
      <div className="zvd-model-popover__search">
        <SearchIcon aria-hidden="true" size={14} stroke={1.9} />
        <input
          type="text"
          placeholder={t('modelPicker.search')}
          aria-label={t('modelPicker.search')}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={onListKeyDown}
          autoFocus
        />
        {search.trim() ? (
          <span className="zvd-model-popover__count">
            {t('modelPicker.results').replace('{count}', String(filteredModels.length))}
          </span>
        ) : null}
      </div>

      <div className="zvd-model-popover__list" ref={listRef}>
        {filteredModels.length === 0 ? (
          <div className="zvd-model-popover__empty">{t('modelPicker.empty')}</div>
        ) : (
          groupedModels.map(([family, models]) => (
            <div key={family || 'other'} className="zvd-model-popover__group">
              {groupedModels.length > 1 && family ? (
                <div className="zvd-model-popover__group-title">{family}</div>
              ) : null}
              {models.map((model) => {
                position += 1;
                const itemPosition = position;
                const isActive = itemPosition === activeIndex;
                const isSelected = model.id === selectedModel;
                return (
                  <button
                    key={model.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    data-active={isActive}
                    className={`zvd-model-popover__item ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(itemPosition)}
                    onClick={() => choose(model.id)}
                  >
                    <span className="zvd-model-popover__item-text">
                      <strong>{model.label}</strong>
                      <small>{model.family}</small>
                    </span>
                    {isSelected ? <CheckIcon aria-hidden="true" size={15} stroke={2.2} /> : null}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {onProviderSetup ? (
        <div className="zvd-model-popover__footer">
          <button
            type="button"
            className="zvd-provider-add"
            onClick={() => {
              onClose();
              onProviderSetup();
            }}
          >
            <ServerIcon aria-hidden="true" size={15} stroke={1.8} />
            <span className="zvd-provider-add-text">
              <strong>{t('modelPicker.addProvider')}</strong>
              <small>{t('modelPicker.addProviderDetail')}</small>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
});
