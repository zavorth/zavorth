import type { ReactElement } from 'react';

import { useTranslator } from '../../../i18n/react';
import { ThemePicker } from '../../../themes/ThemePicker';

/**
 * Authentic desktop Appearance panel for Zavorth.
 * Directly mirrors the legacy desktop engineering structure, design system, and clean UX.
 */
export function AppearancePanel(): ReactElement {
  const t = useTranslator();

  return (
    <div className="zv-settings__panel">
      <div className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.appearance.title') || 'Appearance'}</h2>
      </div>
      <ThemePicker />
    </div>
  );
}
