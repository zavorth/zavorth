import { useEffect, useMemo, useRef, useState, memo } from 'react';
import {
  Check as CheckIcon,
  ChevronRight as ChevronRightIcon,
  Search as SearchIcon,
  Server as ServerIcon,
} from '../icons';
import type { ModelOption } from '../modelCatalog';
import { t } from '../i18n';
import {
  effortOptionsForLocale,
  filterModelOptions,
  groupModelOptionsByFamily,
} from '../composer/modelPickerLogic';

export interface ModelPickerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  modelOptions: ModelOption[];
  selectedModel?: string;
  onSelectModel: (modelId: string) => void;
  onProviderSetup?: () => void;
  effort?: string;
  onEffort?: (effort: string) => void;
}

/**
 * Modern model catalog popover matching Hermes Agent and big-tech dropdown architecture.
 * Features seamless search, micro-headers for provider groups, inline effort status,
 * and a floating flyout submenu (ModelEditSubmenu) for configuring reasoning effort.
 */
export const ModelPickerDialog = memo(function ModelPickerDialog({
  isOpen,
  onClose,
  modelOptions,
  selectedModel,
  onSelectModel,
  onProviderSetup,
  effort,
  onEffort,
}: ModelPickerDialogProps) {
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [submenuModelId, setSubmenuModelId] = useState<string | null>(null);
  const [submenuTop, setSubmenuTop] = useState(0);

  const popoverRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const hoverDebounceRef = useRef<number | null>(null);
  const closeDebounceRef = useRef<number | null>(null);

  const effortOptions = useMemo(() => effortOptionsForLocale(), []);
  const activeEffortOption = effortOptions.find((opt) => opt.value === (effort || 'medium')) || effortOptions[1];

  const filteredModels = useMemo(
    () => filterModelOptions(modelOptions, search),
    [modelOptions, search],
  );
  const groupedModels = useMemo(
    () => groupModelOptionsByFamily(filteredModels),
    [filteredModels],
  );

  function clearAllTimers() {
    if (hoverDebounceRef.current) clearTimeout(hoverDebounceRef.current);
    if (closeDebounceRef.current) clearTimeout(closeDebounceRef.current);
  }

  useEffect(() => {
    if (!isOpen) return;
    setSearch('');
    setActiveIndex(0);
    setSubmenuModelId(null);
    clearAllTimers();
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

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, []);

  if (!isOpen) return null;

  function choose(modelId: string) {
    clearAllTimers();
    onSelectModel(modelId);
    onClose();
  }

  function computeSubmenuTop(rowEl: HTMLElement) {
    const popoverEl = popoverRef.current;
    if (popoverEl && rowEl) {
      const rowRect = rowEl.getBoundingClientRect();
      const popoverRect = popoverEl.getBoundingClientRect();
      const top = rowRect.top - popoverRect.top;
      setSubmenuTop(Math.max(4, Math.min(top, popoverRect.height - 145)));
    }
  }

  function openSubmenuNow(modelId: string, rowEl: HTMLElement) {
    clearAllTimers();
    computeSubmenuTop(rowEl);
    setSubmenuModelId(modelId);
  }

  function handleRowMouseEnter(modelId: string, index: number, event: React.MouseEvent<HTMLButtonElement>) {
    clearAllTimers();
    setActiveIndex(index);
    const rowEl = event.currentTarget;

    if (submenuModelId === modelId) {
      return;
    }

    if (submenuModelId !== null) {
      hoverDebounceRef.current = window.setTimeout(() => {
        computeSubmenuTop(rowEl);
        setSubmenuModelId(modelId);
      }, 140);
    } else {
      hoverDebounceRef.current = window.setTimeout(() => {
        computeSubmenuTop(rowEl);
        setSubmenuModelId(modelId);
      }, 120);
    }
  }

  function handlePopoverMouseLeave() {
    clearAllTimers();
    closeDebounceRef.current = window.setTimeout(() => {
      setSubmenuModelId(null);
    }, 220);
  }

  function handleFlyoutMouseEnter() {
    clearAllTimers();
  }

  function handleFlyoutMouseLeave() {
    clearAllTimers();
    closeDebounceRef.current = window.setTimeout(() => {
      setSubmenuModelId(null);
    }, 200);
  }

  function handleChevronClick(modelId: string, index: number, event: React.MouseEvent) {
    event.stopPropagation();
    setActiveIndex(index);
    const target = event.currentTarget as HTMLElement;
    const rowEl = (target.closest('button.zvd-model-popover__item') as HTMLElement) || target;
    if (submenuModelId === modelId) {
      setSubmenuModelId(null);
    } else {
      openSubmenuNow(modelId, rowEl);
    }
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (submenuModelId) {
        setSubmenuModelId(null);
      } else {
        onClose();
      }
      return;
    }

    if (event.key === 'ArrowRight' && onEffort && filteredModels[activeIndex]) {
      event.preventDefault();
      setSubmenuModelId(filteredModels[activeIndex].id);
      return;
    }

    if (event.key === 'ArrowLeft' && submenuModelId) {
      event.preventDefault();
      setSubmenuModelId(null);
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((current) => {
        if (filteredModels.length === 0) return 0;
        return (current + delta + filteredModels.length) % filteredModels.length;
      });
      setSubmenuModelId(null);
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const current = filteredModels[activeIndex];
      if (current) choose(current.id);
    }
  }

  let position = -1;

  return (
    <div
      className="zvd-model-popover"
      ref={popoverRef}
      role="menu"
      aria-label={t('modelPicker.search')}
      onMouseLeave={handlePopoverMouseLeave}
    >
      <div className="zvd-model-popover__search">
        <SearchIcon aria-hidden="true" size={13} stroke={2} />
        <input
          ref={searchInputRef}
          type="text"
          placeholder={t('modelPicker.search')}
          aria-label={t('modelPicker.search')}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setActiveIndex(0);
            setSubmenuModelId(null);
          }}
          onKeyDown={onInputKeyDown}
          autoFocus
          autoComplete="off"
          spellCheck={false}
        />
        {search.trim() ? (
          <span className="zvd-model-popover__count">
            {t('modelPicker.results').replace('{count}', String(filteredModels.length))}
          </span>
        ) : (
          <span className="zvd-model-popover__esc-hint">ESC</span>
        )}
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
                const hasSubmenuOpen = submenuModelId === model.id;

                return (
                  <button
                    key={model.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    data-active={isActive}
                    className={`zvd-model-popover__item ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''} ${hasSubmenuOpen ? 'has-submenu-open' : ''}`}
                    onMouseEnter={(e) => handleRowMouseEnter(model.id, itemPosition, e)}
                    onClick={() => choose(model.id)}
                  >
                    <span className="zvd-model-popover__item-name">
                      {model.label}
                    </span>
                    <div className="zvd-model-popover__item-meta">
                      {isSelected && (
                        <span className="zvd-model-popover__effort-tag">{activeEffortOption.label}</span>
                      )}
                      {isSelected && (
                        <CheckIcon aria-hidden="true" size={13} stroke={2.4} className="zvd-model-popover__check" />
                      )}
                      {onEffort && (
                        <span
                          role="button"
                          tabIndex={-1}
                          className="zvd-model-popover__chevron-wrap"
                          title={t('effort.title')}
                          aria-label={t('effort.title')}
                          onClick={(e) => handleChevronClick(model.id, itemPosition, e)}
                        >
                          <ChevronRightIcon
                            size={11}
                            stroke={2}
                            className="zvd-model-popover__chevron"
                            aria-hidden="true"
                          />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {onEffort && submenuModelId && (
        <div
          className="zvd-model-effort-flyout"
          style={{ top: `${submenuTop}px` }}
          onMouseEnter={handleFlyoutMouseEnter}
          onMouseLeave={handleFlyoutMouseLeave}
          role="menu"
          aria-label={t('effort.title')}
        >
          <div className="zvd-model-effort-flyout__title">{t('effort.title')}</div>
          {effortOptions.map((opt) => {
            const isEffortActive = (effort || 'medium') === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={isEffortActive}
                className={`zvd-model-effort-flyout__item ${isEffortActive ? 'is-selected' : ''}`}
                onClick={() => {
                  onEffort(opt.value);
                  choose(submenuModelId);
                }}
              >
                <span>{opt.label}</span>
                {isEffortActive && (
                  <CheckIcon aria-hidden="true" size={12} stroke={2.4} />
                )}
              </button>
            );
          })}
        </div>
      )}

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
            <ServerIcon aria-hidden="true" size={13} stroke={1.8} />
            <div className="zvd-provider-add-text">
              <strong>{t('modelPicker.addProvider')}</strong>
              <small>{t('modelPicker.addProviderDetail')}</small>
            </div>
          </button>
        </div>
      ) : null}
    </div>
  );
});
