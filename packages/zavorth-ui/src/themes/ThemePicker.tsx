import type { ReactElement } from 'react';

import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/registry';
import { useTranslator } from '../i18n/react';
import { cx } from '../utils/cx';
import { useTheme } from './provider';
import type { ThemeMode, ThemeSeed } from './types';

/**
 * The theme picker.
 *
 * Two controls, because there are two decisions: how bright the product is,
 * and which colours it wears. Brightness follows the operating system until
 * the operator says otherwise, and the skin is always the operator's to
 * choose.
 *
 * Hovering a skin previews it without committing, so the operator can look
 * at a palette before it becomes the product. Clicking commits it.
 */

const MODE_ENTRIES: readonly { value: ThemeMode; labelKey: 'display.themeLight' | 'display.themeDark' | 'display.themeSystem'; icon: IconName }[] = [
  { value: 'light', labelKey: 'display.themeLight', icon: 'chrome.sun' },
  { value: 'dark', labelKey: 'display.themeDark', icon: 'chrome.moon' },
  { value: 'system', labelKey: 'display.themeSystem', icon: 'chrome.device-desktop' },
];

export interface ThemePickerProps {
  readonly className?: string;
  /** Called after the operator commits a skin. */
  readonly onSkinChange?: (skinId: string) => void;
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

export function ThemePicker({ className, onSkinChange }: ThemePickerProps): ReactElement {
  const t = useTranslator();
  const theme = useTheme();

  return (
    <div className={cx('zv-theme-picker', className)}>
      <div className="zv-theme-picker__modes" role="radiogroup" aria-label={t('display.theme')}>
        {MODE_ENTRIES.map((entry) => {
          const isActive = theme.mode === entry.value;
          return (
            <button
              key={entry.value}
              type="button"
              role="radio"
              aria-checked={isActive}
              className={cx('zv-theme-picker__mode', isActive && 'is-active')}
              onClick={() => theme.setMode(entry.value)}
            >
              <Icon name={entry.icon} size={13} />
              <span>{t(entry.labelKey)}</span>
            </button>
          );
        })}
      </div>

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
                theme.setSkin(skin.id);
                onSkinChange?.(skin.id);
              }}
            >
              <SkinPreview seed={seed} />
              <span className="zv-theme-picker__skin-label">{t(skin.labelKey)}</span>
            </button>
          );
        })}
      </div>

      <p className="zv-theme-picker__description">{t(theme.skin.descriptionKey)}</p>
    </div>
  );
}
