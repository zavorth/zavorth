import type { ReactElement } from 'react';

import { useTranslator } from '../../../i18n/react';
import { ThemePicker } from '../../../themes/ThemePicker';

/**
 * Authentic desktop Appearance panel for Zavorth.
 * Restores the authentic Hermes-Agent theme picker with miniature product preview tiles,
 * brightness mode segmented control, and custom palette tuning.
 */
export function AppearancePanel(): ReactElement {
  const t = useTranslator();

  return (
    <div className="zv-settings__panel">
      <div className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.tab.appearance')}</h2>
      </div>
      <ThemePicker
        modeLabel={t('settings.appearance.modeLabel')}
        skinLabel={t('settings.appearance.skinLabel')}
      />
    </div>
  );
}
