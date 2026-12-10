import React from 'react';
import { useStore } from '@nanostores/react';
import { SettingsSection, useTranslator } from '@zavorth/ui';
import { closeSettings } from '@/core/settings/SettingsBus';
import {
  $spentTipCount,
  $tipsEnabled,
  resetTips,
  setTipsEnabled,
} from '@/core/shell/tipsStore';
import {
  $toursEnabled,
  restartGuidedTour,
  setToursEnabled,
} from '@/core/shell/guidedTourStore';
import { SwitchControl } from '@/presentation/components/SwitchControl';

/**
 * The two guidance switches.
 *
 * Both features are ON by default and both retire themselves after the first
 * month; the panel is where an operator turns them back on, resets the tip
 * lap, or replays the tour. The tour is renderer-owned, so replaying it is the
 * only way back to a tour that was skipped.
 */
export const GuidanceSettingsSection: React.FC = () => {
  const t = useTranslator();
  const tipsEnabled = useStore($tipsEnabled);
  const toursEnabled = useStore($toursEnabled);
  const spentTips = useStore($spentTipCount);

  return (
    <>
      <SettingsSection
        title={t('settings.appearance.tipsTitle')}
        description={t('settings.appearance.tipsDesc')}
      >
        <div className="flex flex-col items-end gap-2 py-2">
          <SwitchControl
            checked={tipsEnabled}
            onToggle={() => setTipsEnabled(!tipsEnabled)}
            ariaLabel={t('settings.appearance.tipsTitle')}
            testId="appearance-tips-toggle"
          />
          {spentTips > 0 ? (
            <button
              type="button"
              data-testid="appearance-tips-reset"
              onClick={resetTips}
              className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer transition-colors"
            >
              {spentTips === 1
                ? t('settings.appearance.tipsResetOne')
                : t('settings.appearance.tipsReset', { count: spentTips })}
            </button>
          ) : null}
        </div>
      </SettingsSection>

      <SettingsSection
        title={t('settings.appearance.toursTitle')}
        description={t('settings.appearance.toursDesc')}
      >
        <div className="flex items-center justify-end gap-3 py-2">
          <button
            type="button"
            data-testid="appearance-tour-replay"
            onClick={() => {
              closeSettings();
              restartGuidedTour();
            }}
            className="rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors"
          >
            {t('settings.appearance.tourReplay')}
          </button>
          <SwitchControl
            checked={toursEnabled}
            onToggle={() => setToursEnabled(!toursEnabled)}
            ariaLabel={t('settings.appearance.toursTitle')}
            testId="appearance-tours-toggle"
          />
        </div>
      </SettingsSection>
    </>
  );
};
