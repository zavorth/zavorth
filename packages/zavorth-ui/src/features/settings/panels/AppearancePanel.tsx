import type { ReactElement } from 'react';

import { useTranslator } from '../../../i18n/react';
import { ThemePicker } from '../../../themes/ThemePicker';
import { SettingsSection } from '../SettingsSection';

/**
 * The appearance tab.
 *
 * It owns the two decisions that make the product look like itself: how
 * bright it is and which colours it wears. Both live in the design system,
 * and the picker previews a skin without committing to it, so the operator
 * looks before deciding.
 */
export function AppearancePanel(): ReactElement {
  const t = useTranslator();

  return (
    <SettingsSection
      title={t('settings.appearance.themeTitle')}
      description={t('settings.appearance.themeDescription')}
    >
      <ThemePicker
        modeLabel={t('settings.appearance.modeLabel')}
        skinLabel={t('settings.appearance.skinLabel')}
      />
    </SettingsSection>
  );
}
