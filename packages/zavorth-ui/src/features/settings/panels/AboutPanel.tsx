import type { ReactElement } from 'react';

import { useTranslator } from '../../../i18n/react';
import { Button } from '../../../primitives/Button';
import { SettingsSection } from '../SettingsSection';
import type { SettingsHost } from '../types';

export interface AboutPanelProps {
  readonly host: SettingsHost;
}

/**
 * The about tab.
 *
 * It states what the operator is running and where the desktop keeps its
 * workspace. The four states of the host are four different facts, and each
 * one is said in its own words: a screen that is still loading says so, a
 * screen that failed says so and offers another attempt, and a fact the host
 * genuinely does not have is shown as unknown.
 */
export function AboutPanel({ host }: AboutPanelProps): ReactElement {
  const t = useTranslator();

  if (host.systemInfoStatus === 'loading') {
    return (
      <SettingsSection
        title={t('settings.about.title')}
        description={t('settings.about.description')}
      >
        <p className="zv-settings__status" role="status">
          {t('settings.about.loading')}
        </p>
      </SettingsSection>
    );
  }

  if (host.systemInfoStatus === 'error') {
    return (
      <SettingsSection
        title={t('settings.about.title')}
        description={t('settings.about.description')}
      >
        <div className="zv-settings__status-block" role="alert">
          <p className="zv-settings__status">{t('settings.about.error')}</p>
          {host.onRetrySystemInfo ? (
            <Button
              variant="secondary"
              size="sm"
              iconStart="chrome.refresh"
              onClick={host.onRetrySystemInfo}
            >
              {t('action.retry')}
            </Button>
          ) : null}
        </div>
      </SettingsSection>
    );
  }

  if (host.systemInfoStatus === 'unavailable') {
    return (
      <SettingsSection
        title={t('settings.about.title')}
        description={t('settings.about.description')}
      >
        <p className="zv-settings__status" role="status">
          {t('settings.about.unavailable')}
        </p>
      </SettingsSection>
    );
  }

  const info = host.systemInfo ?? {};
  const rows: readonly { readonly label: string; readonly value: string | undefined }[] = [
    { label: t('settings.about.version'), value: info.appVersion },
    { label: t('settings.about.platform'), value: info.platform },
    { label: t('settings.about.architecture'), value: info.architecture },
    { label: t('settings.about.electron'), value: info.electronVersion },
    { label: t('settings.about.workspace'), value: info.workspacePath },
  ];

  return (
    <SettingsSection
      title={t('settings.about.title')}
      description={t('settings.about.description')}
    >
      <dl className="zv-settings__facts">
        {rows.map((row) => (
          <div key={row.label} className="zv-settings__fact">
            <dt className="zv-settings__fact-label">{row.label}</dt>
            <dd className="zv-settings__fact-value">{row.value ?? t('common.unknown')}</dd>
          </div>
        ))}
      </dl>
    </SettingsSection>
  );
}
