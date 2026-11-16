import type { ReactElement } from 'react';

import { useTranslator } from '../../../i18n/react';
import { ThemePicker } from '../../../themes/ThemePicker';

/**
 * The appearance tab.
 *
 * Provides a clean flat surface mirroring Hermes Desktop Settings:
 * Top header title, crisp uppercase section tags, and list rows with hairline dividers.
 */
export function AppearancePanel(): ReactElement {
  const t = useTranslator();

  return (
    <div className="zv-settings__panel">
      <header className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.appearance.themeTitle') || 'Appearance'}</h2>
      </header>
      <ThemePicker
        modeLabel={t('settings.appearance.modeLabel')}
        skinLabel={t('settings.appearance.skinLabel')}
      />
    </div>
  );
}
