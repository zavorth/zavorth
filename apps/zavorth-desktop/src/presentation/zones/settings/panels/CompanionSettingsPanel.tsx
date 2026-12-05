import React from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator, type MessageKey } from '@zavorth/ui';
import {
  companionPresetStore,
  companionScaleStore,
} from '@/core/settings/DomainRuntimeConsumers';
import {
  companionSurfaceStateStore,
  hideFloatingSurface,
  showFloatingSurface,
} from '@/core/surfaces/FloatingSurfaceBus';
import { CompanionShortcutControl } from './CompanionShortcutControl';
import './companion-settings.css';

const PRESETS = ['sentinel', 'spark', 'monolith', 'orbital'] as const;
const MOOD_OPTIONS = ['idle', 'working', 'thinking', 'searching', 'finished'] as const;

export interface CompanionSettingsPanelProps {
  readonly visibleValue: boolean;
  readonly moodValue: string;
  readonly greetingValue: string;
  readonly scope: 'global' | 'profile';
  readonly activeProfileLabel: string;
  readonly onChangeVisible: (value: boolean) => void;
  readonly onChangeMood: (value: string) => void;
  readonly onChangeGreeting: (value: string) => void;
  readonly onChangeScope: (scope: 'global' | 'profile') => void;
}

export const CompanionSettingsPanel: React.FC<CompanionSettingsPanelProps> = ({
  visibleValue,
  moodValue,
  greetingValue,
  scope,
  activeProfileLabel,
  onChangeVisible,
  onChangeMood,
  onChangeGreeting,
  onChangeScope,
}) => {
  const t = useTranslator();
  const preset = useStore(companionPresetStore);
  const scale = useStore(companionScaleStore);
  const surfaceState = useStore(companionSurfaceStateStore);

  const scaleClass =
    scale <= 0.85 ? 'is-scale-sm' : scale >= 1.2 ? 'is-scale-lg' : 'is-scale-md';

  return (
    <div data-testid="widget-pet-gallery" className="zv-cmp-settings">
      {/* Live Interactive Companion Preview Stage */}
      <div className="zv-cmp-stage">
        <div className={`zv-cmp-preview-pill ${scaleClass}`}>
          <span className="zv-cmp-preview-bars" aria-hidden="true">
            <span className="zv-cmp-preview-bar" />
            <span className="zv-cmp-preview-bar" />
            <span className="zv-cmp-preview-bar" />
            <span className="zv-cmp-preview-bar" />
          </span>
          <span className="zv-cmp-preview-text">
            {greetingValue.trim() || t('companion.defaultMessage')}
          </span>
        </div>

        <span className="zv-cmp-stage-badge">
          {`${preset} · ${scale.toFixed(1)}×`}
        </span>

        <button
          type="button"
          data-testid="pet-toggle-surface"
          onClick={() =>
            surfaceState === 'visible'
              ? hideFloatingSurface('companion', 'settings')
              : showFloatingSurface('companion')
          }
          className="zv-cmp-stage-action"
        >
          {surfaceState === 'visible' ? t('action.hide') : t('action.show')}
        </button>
      </div>

      {/* Activation & Global Shortcut */}
      <div className="zv-cmp-rows">
        <CompanionShortcutControl />

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <div className="zv-settings__row-title">
              {t('settings.field.pet.visible.label' as MessageKey)}
            </div>
            <div className="zv-settings__row-desc">
              {t('settings.field.pet.visible.description' as MessageKey)}
            </div>
          </div>
          <label className="zv-settings__switch">
            <input
              type="checkbox"
              data-testid="setting-input-pet.visible"
              checked={visibleValue}
              onChange={(e) => onChangeVisible(e.target.checked)}
              className="zv-settings__switch-input"
            />
            <span className="zv-settings__switch-slider" />
          </label>
        </div>

        <div className="zv-cmp-divider" />

        {/* Style & Scale */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <div className="zv-settings__row-title">{t('companion.title')}</div>
            <div className="zv-settings__row-desc">
              {t('settings.panel.pet.description' as MessageKey)}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="zv-cmp-segmented">
              {PRESETS.map((item) => (
                <button
                  key={item}
                  type="button"
                  data-testid={`pet-preset-${item}`}
                  onClick={() => companionPresetStore.set(item)}
                  className={`zv-cmp-seg-btn ${preset === item ? 'is-active' : ''}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <input
              type="range"
              min="0.6"
              max="1.6"
              step="0.1"
              value={scale}
              aria-label={t('companion.title')}
              onChange={(e) => companionScaleStore.set(Number(e.target.value))}
              className="zv-cmp-range"
            />
          </div>
        </div>

        {/* Default Mood */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <div className="zv-settings__row-title">
              {t('settings.field.pet.mood.label' as MessageKey)}
            </div>
            <div className="zv-settings__row-desc">
              {t('settings.field.pet.mood.description' as MessageKey)}
            </div>
          </div>
          <select
            data-testid="setting-input-pet.mood"
            value={moodValue}
            onChange={(e) => onChangeMood(e.target.value)}
            className="zv-settings__select"
          >
            {MOOD_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        {/* Greeting (full-width clean input so text is never clipped) */}
        <div className="zv-settings__row zv-settings__row--stacked">
          <div className="zv-settings__row-info mb-2">
            <div className="zv-settings__row-title">
              {t('settings.field.pet.greeting.label' as MessageKey)}
            </div>
            <div className="zv-settings__row-desc">
              {t('settings.field.pet.greeting.description' as MessageKey)}
            </div>
          </div>
          <input
            type="text"
            data-testid="setting-input-pet.greeting"
            value={greetingValue}
            onChange={(e) => onChangeGreeting(e.target.value)}
            className="zv-settings__input w-full"
          />
        </div>
      </div>

      {/* Quiet Scope Footer */}
      <div className="zv-cmp-scope-footer">
        <span>
          {`${t('approval.scope')} ${
            scope === 'profile'
              ? t('settings.domain.profileScope', { profile: activeProfileLabel })
              : t('settings.domain.globalScope')
          }`}
        </span>
        <div className="zv-cmp-segmented">
          <button
            type="button"
            data-testid="scope-global-pet"
            onClick={() => onChangeScope('global')}
            className={`zv-cmp-seg-btn ${scope === 'global' ? 'is-active' : ''}`}
          >
            {t('settings.domain.globalScope')}
          </button>
          <button
            type="button"
            data-testid="scope-profile-pet"
            onClick={() => onChangeScope('profile')}
            className={`zv-cmp-seg-btn ${scope === 'profile' ? 'is-active' : ''}`}
          >
            {t('settings.domain.profileScope', { profile: activeProfileLabel })}
          </button>
        </div>
      </div>
    </div>
  );
};
