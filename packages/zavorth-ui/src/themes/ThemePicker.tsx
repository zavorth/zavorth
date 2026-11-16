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
 * Authentic Desktop Theme Picker for Zavorth.
 * Directly mirrors the layout, flat canvas, and compact row controls of Hermes Desktop.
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
  /** Called after the operator commits a skin. */
  readonly onSkinChange?: (skinId: string) => void;
  /** Names the group that decides how bright the product is. */
  readonly modeLabel?: string;
  /** Names the group that decides which colours the product wears. */
  readonly skinLabel?: string;
  /** Names the custom palette group. */
  readonly customPaletteLabel?: string;
  /** Row label for Background. */
  readonly backgroundLabel?: string;
  /** Row label for Foreground. */
  readonly foregroundLabel?: string;
  /** Row label for Accent. */
  readonly accentLabel?: string;
  /** Called when custom palette colors change. */
  readonly onCustomPaletteChange?: (palette: { background: string; foreground: string; accent: string }) => void;
}

function toStandardHex(color: string, fallback: string): string {
  const rgb = parseColor(color);
  return rgb ? toHex(rgb) : fallback;
}

/** A miniature of the product, painted in the skin's own colours. */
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

  const defaultBg = toStandardHex(activeSeed.canvas, '#181818');
  const defaultFg = toStandardHex(activeSeed.foreground, '#ffffff');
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
      {/* 1. APPEARANCE SECTION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {t('settings.appearance.themeTitle') || 'APPEARANCE'}
        </h3>

        {/* Row 1: Mode (Theme) */}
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
                  title={t(entry.labelKey)}
                >
                  <input
                    type="radio"
                    name="zavorth-theme-mode"
                    className="zv-theme-picker__mode-input"
                    checked={isActive}
                    onChange={() => theme.setMode(entry.value)}
                  />
                  <Icon name={entry.icon} size={14} className="zv-theme-picker__mode-icon" />
                  <span className="zv-theme-picker__mode-label">{t(entry.labelKey)}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Row 2: Contrast */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Contrast</span>
            <span className="zv-settings__row-desc">Adjust UI contrast level</span>
          </div>
          <div className="zv-theme-picker__segmented-control">
            <button type="button" className="zv-theme-picker__segment is-active">Default</button>
            <button type="button" className="zv-theme-picker__segment">Strong</button>
          </div>
        </div>

        {/* Row 3: Font */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Font</span>
            <span className="zv-settings__row-desc">Primary application typography</span>
          </div>
          <div className="zv-settings__select-wrapper">
            <select className="zv-settings__select" defaultValue="Google Sans">
              <option value="Google Sans">Google Sans</option>
              <option value="Inter">Inter</option>
              <option value="System">System Default</option>
            </select>
            <Icon name="chrome.chevron-down" size={12} className="zv-settings__select-chevron" />
          </div>
        </div>

        {/* Row 4: Font Size */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Font Size</span>
            <span className="zv-settings__row-desc">Base scale for chat and editor typography</span>
          </div>
          <div className="zv-settings__select-wrapper">
            <select className="zv-settings__select" defaultValue="14px">
              <option value="12px">12px</option>
              <option value="13px">13px</option>
              <option value="14px">14px</option>
              <option value="15px">15px</option>
              <option value="16px">16px</option>
            </select>
            <Icon name="chrome.chevron-down" size={12} className="zv-settings__select-chevron" />
          </div>
        </div>
      </div>

      {/* 2. DARK THEME (CUSTOM ENGINE) SECTION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {customPaletteLabel ?? (theme.resolvedMode === 'dark' ? 'DARK THEME (CUSTOM ENGINE)' : 'COLOR THEME (CUSTOM ENGINE)')}
        </h3>

        {/* Row 1: Preset Dropdown */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{skinLabel ?? t('settings.appearance.skinLabel')}</span>
            <span className="zv-settings__row-desc">{t(theme.skin.descriptionKey)}</span>
          </div>

          <div className="zv-settings__select-wrapper">
            <select
              className="zv-settings__select"
              value={theme.skin.id}
              onChange={(e) => {
                setHasCustomPalette(false);
                theme.setSkin(e.target.value);
                onSkinChange?.(e.target.value);
              }}
              aria-label={skinLabel ?? 'Theme preset'}
            >
              {theme.skins.map((skin) => (
                <option key={skin.id} value={skin.id}>
                  {t(skin.labelKey)}
                </option>
              ))}
            </select>
            <Icon name="chrome.chevron-down" size={12} className="zv-settings__select-chevron" />
          </div>
        </div>

        {/* Compact Palette Swatch Quick-Picker Strip (Height ~26px chips) */}
        <div className="zv-theme-picker__skins-strip-container">
          <div className="zv-theme-picker__grid" role="listbox" aria-label={skinLabel ?? 'Palettes'}>
            {theme.skins.map((skin) => {
              const isSelected = theme.committedSkin.id === skin.id;
              const isPreviewing = theme.isPreviewing && theme.skin.id === skin.id;
              const seed = theme.resolvedMode === 'dark' ? skin.dark : skin.light;

              return (
                <button
                  key={skin.id}
                  type="button"
                  role="option"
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
                  title={t(skin.labelKey)}
                >
                  <span className="zv-theme-picker__skin-dot" style={{ backgroundColor: seed.accent ?? seed.stroke }} />
                  <SkinPreview seed={seed} />
                  <span className="zv-theme-picker__skin-label">{t(skin.labelKey)}</span>
                  {isSelected ? (
                    <span className="zv-theme-picker__skin-check" aria-hidden="true">
                      <Icon name="chrome.check" size={10} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Background Swatch + Hex Pill */}
        <div className="zv-theme-picker__custom-row zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-theme-picker__custom-label zv-settings__row-title">{backgroundLabel}</span>
            <span className="zv-settings__row-desc">
              {theme.resolvedMode === 'dark' ? 'Window background canvas color' : 'Light background canvas color'}
            </span>
          </div>
          <div className="zv-theme-picker__color-pill">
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

        {/* Row 3: Foreground Swatch + Hex Pill */}
        <div className="zv-theme-picker__custom-row zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-theme-picker__custom-label zv-settings__row-title">{foregroundLabel}</span>
            <span className="zv-settings__row-desc">Primary typography and labels</span>
          </div>
          <div className="zv-theme-picker__color-pill">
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

        {/* Row 4: Accent Swatch + Hex Pill */}
        <div className="zv-theme-picker__custom-row zv-settings__row">
          <div className="zv-theme-picker__custom-label-wrapper zv-settings__row-info">
            <span className="zv-theme-picker__custom-label zv-settings__row-title">{accentLabel}</span>
            <span className="zv-settings__row-desc">Brand highlights and active states</span>
          </div>
          <div className="zv-theme-picker__color-pill">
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

        {/* Reset Row if custom overrides exist */}
        {hasCustomPalette ? (
          <div className="zv-settings__row">
            <div className="zv-settings__row-info">
              <span className="zv-settings__row-title">{t('action.reset') || 'Reset Colors'}</span>
              <span className="zv-settings__row-desc">Discard custom overrides and restore preset defaults</span>
            </div>
            <button
              type="button"
              className="zv-theme-picker__custom-reset zv-settings__btn-secondary"
              onClick={handleResetToSkin}
            >
              <Icon name="chrome.refresh" size={13} />
              <span>{t('action.reset') || 'Reset to Preset'}</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
