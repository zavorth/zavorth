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

const MODE_ENTRIES: readonly {
  value: ThemeMode;
  labelKey: 'display.themeSystem' | 'display.themeLight' | 'display.themeDark';
  icon: IconName;
}[] = [
  { value: 'system', labelKey: 'display.themeSystem', icon: 'chrome.device-desktop' },
  { value: 'light', labelKey: 'display.themeLight', icon: 'chrome.sun' },
  { value: 'dark', labelKey: 'display.themeDark', icon: 'chrome.moon' },
];

function toStandardHex(color: string, fallback: string): string {
  const rgb = parseColor(color);
  return rgb ? toHex(rgb) : fallback;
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
  const [contrastMode, setContrastMode] = useState<'default' | 'strong'>('default');
  const [fontFamily, setFontFamily] = useState('Google Sans');
  const [fontSize, setFontSize] = useState('14px');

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
      {/* 1. SECTION: THEME & PALETTE */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {t('settings.appearance.themeTitle')}
        </h3>

        {/* Row 1: Theme Mode */}
        <div className="zv-settings__list-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{t('display.theme')}</span>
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
                  <Icon name={entry.icon} size={14} className="zv-theme-picker__mode-icon" />
                  <span className="zv-theme-picker__mode-label">{t(entry.labelKey)}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Row 2: Preset Selection Dropdown */}
        <div className="zv-settings__list-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{skinLabel ?? t('settings.appearance.skinLabel')}</span>
            <span className="zv-settings__row-desc">{t(theme.skin.descriptionKey)}</span>
          </div>
          <select
            className="zv-settings__select zv-theme-picker__skin-select"
            value={theme.committedSkin.id}
            onChange={(e) => {
              setHasCustomPalette(false);
              theme.setSkin(e.target.value);
              onSkinChange?.(e.target.value);
            }}
            aria-label="Theme Preset"
          >
            {theme.skins.map((skin) => (
              <option key={skin.id} value={skin.id}>
                {t(skin.labelKey)}
              </option>
            ))}
          </select>
        </div>

        {/* Quick Swatch Chips Tray (Compact horizontal wrapping strip of all 23 skins) */}
        <div className="zv-theme-picker__skins-strip-container" aria-label="Quick Palettes">
          <div className="zv-theme-picker__skins-strip">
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
                  title={t(skin.labelKey)}
                >
                  <span
                    className="zv-theme-picker__skin-dot"
                    style={{
                      backgroundColor: seed.accent || seed.stroke,
                      borderColor: seed.border || 'transparent',
                    }}
                  />
                  <span className="zv-theme-picker__skin-label">{t(skin.labelKey)}</span>
                  {isSelected ? (
                    <Icon name="chrome.check" size={11} className="zv-theme-picker__skin-check" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 3: Background Color */}
        <div className="zv-settings__list-row zv-theme-picker__custom-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title zv-theme-picker__custom-label">{backgroundLabel}</span>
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

        {/* Row 4: Foreground Color */}
        <div className="zv-settings__list-row zv-theme-picker__custom-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title zv-theme-picker__custom-label">{foregroundLabel}</span>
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

        {/* Row 5: Accent Color */}
        <div className="zv-settings__list-row zv-theme-picker__custom-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title zv-theme-picker__custom-label">{accentLabel}</span>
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

        {/* Row 6: Reset Custom Overrides (only visible when modified) */}
        {hasCustomPalette ? (
          <div className="zv-settings__list-row zv-theme-picker__custom-reset-row">
            <div className="zv-settings__row-info">
              <span className="zv-settings__row-title">{customPaletteLabel ?? t('settings.appearance.customPalette')}</span>
              <span className="zv-settings__row-desc">{t('settings.appearance.customPaletteDescription')}</span>
            </div>
            <button
              type="button"
              className="zv-theme-picker__custom-reset"
              onClick={handleResetToSkin}
              title={t('action.reset')}
            >
              <Icon name="chrome.refresh" size={13} />
              <span>{t('action.reset')}</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* 2. SECTION: DISPLAY & TYPOGRAPHY */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">DISPLAY & TYPOGRAPHY</h3>

        {/* Row 7: Contrast */}
        <div className="zv-settings__list-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Contrast</span>
            <span className="zv-settings__row-desc">Adjust boundary borders and line contrast</span>
          </div>
          <div className="zv-settings__segmented">
            <button
              type="button"
              className={cx('zv-settings__segmented-btn', contrastMode === 'default' && 'is-active')}
              onClick={() => setContrastMode('default')}
            >
              {t('common.default')}
            </button>
            <button
              type="button"
              className={cx('zv-settings__segmented-btn', contrastMode === 'strong' && 'is-active')}
              onClick={() => setContrastMode('strong')}
            >
              Strong
            </button>
          </div>
        </div>

        {/* Row 8: Font */}
        <div className="zv-settings__list-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Interface Font</span>
            <span className="zv-settings__row-desc">Typeface family used across workspace</span>
          </div>
          <select
            className="zv-settings__select"
            value={fontFamily}
            onChange={(e) => setFontFamily(e.target.value)}
            aria-label="Font Family"
          >
            <option value="Google Sans">Google Sans</option>
            <option value="Inter">Inter</option>
            <option value="JetBrains Mono">JetBrains Mono</option>
            <option value="System">System Default</option>
          </select>
        </div>

        {/* Row 9: Font Size */}
        <div className="zv-settings__list-row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Font Size</span>
            <span className="zv-settings__row-desc">Base scale for UI text and controls</span>
          </div>
          <select
            className="zv-settings__select"
            value={fontSize}
            onChange={(e) => setFontSize(e.target.value)}
            aria-label="Font Size"
          >
            <option value="12px">12px (Compact)</option>
            <option value="13px">13px</option>
            <option value="14px">14px (Default)</option>
            <option value="15px">15px</option>
            <option value="16px">16px (Large)</option>
          </select>
        </div>
      </div>
    </div>
  );
}
