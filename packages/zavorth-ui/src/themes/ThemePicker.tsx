import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/registry';
import { useTranslator } from '../i18n/react';
import { cx } from '../utils/cx';
import { applyThemeSkin, documentThemeTarget } from './apply';
import { parseColor, toHex } from './color';
import { deriveThemePalette } from './derive';
import { useTheme } from './provider';
import { THEME_PALETTE_ROLES, type ThemeMode, type ThemeSeed } from './types';

/**
 * The authentic Hermes-Agent theme picker.
 * Refined flat list layout matching Claude Code / modern desktop settings.
 */

const MODE_ENTRIES: readonly {
  value: ThemeMode;
  labelKey: 'display.themeSystem' | 'display.themeLight' | 'display.themeDark';
  icon: IconName;
}[] = [
  { value: 'system', labelKey: 'display.themeSystem', icon: 'chrome.device-desktop' },
  { value: 'light', labelKey: 'display.themeLight', icon: 'chrome.sun' },
  { value: 'dark', labelKey: 'display.themeDark', icon: 'chrome.moon' },
];

export interface ThemePickerProps {
  readonly className?: string;
  readonly onSkinChange?: (skinId: string) => void;
  readonly modeLabel?: string;
  readonly skinLabel?: string;
  readonly customPaletteLabel?: string;
  readonly backgroundLabel?: string;
  readonly foregroundLabel?: string;
  readonly accentLabel?: string;
  readonly onCustomPaletteChange?: (palette: { background: string; foreground: string; accent: string }) => void;
}

function toStandardHex(color: string, fallback: string): string {
  const rgb = parseColor(color);
  return rgb ? toHex(rgb) : fallback;
}

function SkinPreview({ seed }: { seed: ThemeSeed }): ReactElement {
  return (
    <span className="zv-theme-picker__preview" style={{ backgroundColor: seed.canvas, borderColor: seed.border }}>
      <span className="zv-theme-picker__preview-rail" style={{ backgroundColor: seed.raised }} />
      <span className="zv-theme-picker__preview-body">
        <span className="zv-theme-picker__preview-brand" style={{ backgroundColor: seed.stroke }} />
        <span className="zv-theme-picker__preview-line" style={{ backgroundColor: seed.foreground }} />
        <span
          className="zv-theme-picker__preview-line zv-theme-picker__preview-line--muted"
          style={{ backgroundColor: seed.mutedForeground }}
        />
      </span>
    </span>
  );
}

export function ThemePicker({
  className,
  onSkinChange,
  modeLabel,
  skinLabel,
  customPaletteLabel,
  backgroundLabel = 'Background',
  foregroundLabel = 'Foreground',
  accentLabel = 'Accent',
  onCustomPaletteChange,
}: ThemePickerProps): ReactElement {
  const t = useTranslator();
  const theme = useTheme();

  const activeSeed = theme.resolvedMode === 'dark' ? theme.skin.dark : theme.skin.light;

  const defaultBg = toStandardHex(activeSeed.canvas, '#141416');
  const defaultFg = toStandardHex(activeSeed.foreground, '#f4f4f5');
  const defaultAccent = toStandardHex(activeSeed.stroke ?? activeSeed.accent, '#3b82f6');

  const [bgHex, setBgHex] = useState(defaultBg);
  const [fgHex, setFgHex] = useState(defaultFg);
  const [accentHex, setAccentHex] = useState(defaultAccent);

  const [bgInput, setBgInput] = useState(defaultBg);
  const [fgInput, setFgInput] = useState(defaultFg);
  const [accentInput, setAccentInput] = useState(defaultAccent);

  const [hasCustomPalette, setHasCustomPalette] = useState(false);

  useEffect(() => {
    if (!hasCustomPalette) {
      setBgHex(defaultBg);
      setFgHex(defaultFg);
      setAccentHex(defaultAccent);
      setBgInput(defaultBg);
      setFgInput(defaultFg);
      setAccentInput(defaultAccent);
    }
  }, [theme.skin.id, theme.resolvedMode, defaultBg, defaultFg, defaultAccent, hasCustomPalette]);

  const applyCustomColor = useCallback(
    (nextBg: string, nextFg: string, nextAccent: string) => {
      setHasCustomPalette(true);
      const target = documentThemeTarget();
      if (target) {
        const seed: ThemeSeed = {
          ...activeSeed,
          canvas: parseColor(nextBg) ? toStandardHex(nextBg, activeSeed.canvas) : activeSeed.canvas,
          foreground: parseColor(nextFg) ? toStandardHex(nextFg, activeSeed.foreground) : activeSeed.foreground,
          accent: parseColor(nextAccent) ? toStandardHex(nextAccent, activeSeed.accent) : activeSeed.accent,
          stroke: parseColor(nextAccent) ? toStandardHex(nextAccent, activeSeed.stroke) : activeSeed.stroke,
        };
        const derived = deriveThemePalette(seed, theme.resolvedMode);
        for (const role of THEME_PALETTE_ROLES) {
          target.style.setProperty(`--zv-skin-${role}`, derived[role]);
        }
      }
      onCustomPaletteChange?.({ background: nextBg, foreground: nextFg, accent: nextAccent });
    },
    [activeSeed, theme.resolvedMode, onCustomPaletteChange],
  );

  const handleBgPickerChange = (val: string): void => {
    setBgHex(val);
    setBgInput(val.toUpperCase());
    applyCustomColor(val, fgHex, accentHex);
  };

  const handleBgInputChange = (val: string): void => {
    setBgInput(val);
    const parsed = parseColor(val);
    if (parsed) {
      const hex = toHex(parsed);
      setBgHex(hex);
      applyCustomColor(hex, fgHex, accentHex);
    }
  };

  const handleFgPickerChange = (val: string): void => {
    setFgHex(val);
    setFgInput(val.toUpperCase());
    applyCustomColor(bgHex, val, accentHex);
  };

  const handleFgInputChange = (val: string): void => {
    setFgInput(val);
    const parsed = parseColor(val);
    if (parsed) {
      const hex = toHex(parsed);
      setFgHex(hex);
      applyCustomColor(bgHex, hex, accentHex);
    }
  };

  const handleAccentPickerChange = (val: string): void => {
    setAccentHex(val);
    setAccentInput(val.toUpperCase());
    applyCustomColor(bgHex, fgHex, val);
  };

  const handleAccentInputChange = (val: string): void => {
    setAccentInput(val);
    const parsed = parseColor(val);
    if (parsed) {
      const hex = toHex(parsed);
      setAccentHex(hex);
      applyCustomColor(bgHex, fgHex, hex);
    }
  };

  const handleResetToSkin = (): void => {
    setHasCustomPalette(false);
    setBgHex(defaultBg);
    setFgHex(defaultFg);
    setAccentHex(defaultAccent);
    setBgInput(defaultBg);
    setFgInput(defaultFg);
    setAccentInput(defaultAccent);
    const target = documentThemeTarget();
    if (target) {
      applyThemeSkin(theme.skin, theme.resolvedMode, target);
    }
  };

  return (
    <div className={cx('zv-theme-picker', className)}>
      {/* 1. Brightness Mode */}
      <div className="zv-settings__row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">{modeLabel ?? t('settings.appearance.modeLabel')}</span>
          <span className="zv-settings__row-desc">{t('settings.appearance.modeDescription')}</span>
        </div>
        <div className="zv-theme-picker__modes" role="radiogroup" aria-label={modeLabel ?? t('display.theme')}>
          {MODE_ENTRIES.map((entry) => {
            const isActive = theme.mode === entry.value;
            return (
              <label
                key={entry.value}
                className={cx('zv-theme-picker__mode', isActive && 'is-active')}
              >
                <input
                  type="radio"
                  name="zavorth-theme-mode"
                  value={entry.value}
                  className="zv-theme-picker__mode-input"
                  checked={isActive}
                  onChange={() => theme.setMode(entry.value)}
                />
                <Icon name={entry.icon} size={13} />
                <span>{t(entry.labelKey)}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* 2. Color Themes Grid */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-title">{skinLabel ?? t('settings.appearance.skinLabel')}</h3>
        <p className="zv-settings__section-desc">{t('settings.appearance.skinDescription')}</p>

        <div className="zv-theme-picker__grid">
          {theme.skins.map((skin) => {
            const isSelected = theme.committedSkin.id === skin.id;
            const isPreviewing = theme.isPreviewing && theme.skin.id === skin.id;
            const seed = theme.resolvedMode === 'dark' ? skin.dark : skin.light;

            return (
              <button
                key={skin.id}
                type="button"
                aria-pressed={isSelected}
                className={cx(
                  'zv-theme-picker__skin',
                  isPreviewing && 'is-previewing',
                  isSelected && 'is-active',
                )}
                onMouseEnter={() => theme.previewSkin(skin.id)}
                onMouseLeave={() => theme.clearPreview()}
                onFocus={() => theme.previewSkin(skin.id)}
                onBlur={() => theme.clearPreview()}
                onClick={() => {
                  setHasCustomPalette(false);
                  theme.setSkin(skin.id);
                  onSkinChange?.(skin.id);
                }}
              >
                <SkinPreview seed={seed} />
                <span className="zv-theme-picker__skin-label">{t(skin.labelKey)}</span>
                {isSelected ? (
                  <span className="zv-theme-picker__skin-check" aria-hidden="true">
                    <Icon name="chrome.check" size={12} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="zv-theme-picker__description">{t(theme.skin.descriptionKey)}</p>
      </div>

      {/* 3. Custom Palette Controls */}
      <div className="zv-settings__section-group">
        <div className="zv-settings__section-header-row">
          <div>
            <h3 className="zv-settings__section-title">{customPaletteLabel ?? t('settings.appearance.customPalette')}</h3>
            <p className="zv-settings__section-desc">{t('settings.appearance.customPaletteDescription')}</p>
          </div>
          {hasCustomPalette ? (
            <button
              type="button"
              className="zv-theme-picker__custom-reset"
              onClick={handleResetToSkin}
              title={t('action.reset')}
            >
              <Icon name="chrome.refresh" size={12} />
              <span>{t('action.reset')}</span>
            </button>
          ) : null}
        </div>

        <div className="zv-theme-picker__custom">
          {/* Row: Background */}
          <div className="zv-settings__row zv-theme-picker__custom-row">
            <div className="zv-settings__row-info">
              <span className="zv-settings__row-title zv-theme-picker__custom-label">{backgroundLabel}</span>
              <span className="zv-settings__row-desc">Main canvas and surface background tone.</span>
            </div>
            <div className="zv-theme-picker__custom-controls">
              <label
                className="zv-theme-picker__swatch-btn"
                style={{ backgroundColor: bgHex }}
                title={`${backgroundLabel} color swatch`}
              >
                <input
                  type="color"
                  className="zv-theme-picker__color-input"
                  value={bgHex}
                  onChange={(e) => handleBgPickerChange(e.target.value)}
                  aria-label={`${backgroundLabel} color picker`}
                />
              </label>
              <input
                type="text"
                className="zv-theme-picker__hex-input"
                value={bgInput}
                onChange={(e) => handleBgInputChange(e.target.value)}
                aria-label={`${backgroundLabel} hex value`}
                spellCheck={false}
              />
            </div>
          </div>

          {/* Row: Foreground */}
          <div className="zv-settings__row zv-theme-picker__custom-row">
            <div className="zv-settings__row-info">
              <span className="zv-settings__row-title zv-theme-picker__custom-label">{foregroundLabel}</span>
              <span className="zv-settings__row-desc">Primary typography and icon foreground tone.</span>
            </div>
            <div className="zv-theme-picker__custom-controls">
              <label
                className="zv-theme-picker__swatch-btn"
                style={{ backgroundColor: fgHex }}
                title={`${foregroundLabel} color swatch`}
              >
                <input
                  type="color"
                  className="zv-theme-picker__color-input"
                  value={fgHex}
                  onChange={(e) => handleFgPickerChange(e.target.value)}
                  aria-label={`${foregroundLabel} color picker`}
                />
              </label>
              <input
                type="text"
                className="zv-theme-picker__hex-input"
                value={fgInput}
                onChange={(e) => handleFgInputChange(e.target.value)}
                aria-label={`${foregroundLabel} hex value`}
                spellCheck={false}
              />
            </div>
          </div>

          {/* Row: Accent */}
          <div className="zv-settings__row zv-theme-picker__custom-row">
            <div className="zv-settings__row-info">
              <span className="zv-settings__row-title zv-theme-picker__custom-label">{accentLabel}</span>
              <span className="zv-settings__row-desc">Interactive highlights, brand accents, and active buttons.</span>
            </div>
            <div className="zv-theme-picker__custom-controls">
              <label
                className="zv-theme-picker__swatch-btn"
                style={{ backgroundColor: accentHex }}
                title={`${accentLabel} color swatch`}
              >
                <input
                  type="color"
                  className="zv-theme-picker__color-input"
                  value={accentHex}
                  onChange={(e) => handleAccentPickerChange(e.target.value)}
                  aria-label={`${accentLabel} color picker`}
                />
              </label>
              <input
                type="text"
                className="zv-theme-picker__hex-input"
                value={accentInput}
                onChange={(e) => handleAccentInputChange(e.target.value)}
                aria-label={`${accentLabel} hex value`}
                spellCheck={false}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
