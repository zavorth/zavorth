import { memo, type CSSProperties } from 'react';
import { t } from '../i18n';
import { EFFORT_ORDER, effortIndexFor, type EffortValue } from './modelPickerLogic';

interface EffortSliderProps {
  open: boolean;
  effort: string;
  modelLabel: string;
  onSelect: (value: EffortValue) => void;
  onClose: () => void;
}

export const EffortSlider = memo(function EffortSlider({ open, effort, modelLabel, onSelect }: EffortSliderProps) {
  if (!open) return null;
  const index = effortIndexFor(effort);
  const current = EFFORT_ORDER[index];
  const currentLabel = t(`effort.${current}`);
  const fill = (index / (EFFORT_ORDER.length - 1)) * 100;

  return (
    <div
      className="zvd-effort-popover"
      role="dialog"
      aria-label={t('effort.aria').replace('{effort}', currentLabel)}
    >
      <div className="zvd-effort-popover__title">
        <strong>{modelLabel}</strong>
        <span>{currentLabel}</span>
      </div>
      <input
        type="range"
        className="zvd-effort-slider"
        min={0}
        max={EFFORT_ORDER.length - 1}
        step={1}
        value={index}
        aria-label={t('effort.title')}
        aria-valuetext={currentLabel}
        onChange={(event) => onSelect(EFFORT_ORDER[Number(event.target.value)] ?? current)}
        style={{ '--zvd-effort-fill': `${fill}%` } as CSSProperties}
      />
      <div className="zvd-effort-stops" role="radiogroup" aria-label={t('effort.title')}>
        {EFFORT_ORDER.map((value, position) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={position === index}
            className={`zvd-effort-stop ${position === index ? 'is-active' : ''}`}
            onClick={() => onSelect(value)}
          >
            <span className="zvd-effort-dot" aria-hidden="true" />
            {t(`effort.${value}`)}
          </button>
        ))}
      </div>
      <p className="zvd-effort-hint">{t(`effort.${current}Hint`)}</p>
    </div>
  );
});
