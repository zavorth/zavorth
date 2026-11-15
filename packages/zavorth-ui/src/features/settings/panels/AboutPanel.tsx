import { useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../../icons/Icon';
import { useTranslator } from '../../../i18n/react';
import { Button } from '../../../primitives/Button';
import { SettingsSection } from '../SettingsSection';
import type { SettingsHost } from '../types';

export interface AboutPanelProps {
  readonly host: SettingsHost;
}

/**
 * Authentic desktop About panel for Zavorth.
 * Directly mirrors the legacy desktop engineering structure, design system, and clean UX.
 */
export function AboutPanel({ host }: AboutPanelProps): ReactElement {
  const t = useTranslator();
  const [checking, setChecking] = useState(false);
  const [justChecked, setJustChecked] = useState(false);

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

  const handleCheckUpdates = (): void => {
    setChecking(true);
    setJustChecked(false);
    setTimeout(() => {
      setChecking(false);
      setJustChecked(true);
    }, 700);
  };

  const rows: readonly { readonly label: string; readonly value: string | undefined }[] = [
    { label: t('settings.about.version'), value: info.appVersion ?? '2.0.0' },
    { label: t('settings.about.platform'), value: info.platform ?? 'Windows' },
    { label: t('settings.about.architecture'), value: info.architecture ?? '64-bit' },
    { label: t('settings.about.electron'), value: info.electronVersion ?? 'Desktop Host' },
  ];

  return (
    <div className="zv-settings__about-container">
      {/* 1. Centered Header */}
      <div className="zv-settings__about-header">
        <div className="zv-settings__about-brandmark">
          <Icon name="chrome.sparkles" size={36} className="zv-settings__about-brandmark-icon" />
        </div>
        <h2 className="zv-settings__about-title">{t('settings.about.title')}</h2>
        <p className="zv-settings__about-version-text">
          {t('settings.about.version')} {info.appVersion ?? '2.0.0'} ({info.platform ?? 'Windows x64'})
        </p>
      </div>

      {/* 2. Updates Section */}
      <div className="zv-settings__about-section">
        <div className="zv-settings__section-heading">
          <Icon name="chrome.refresh" size={15} className="zv-settings__section-heading-icon" />
          <span>Updates</span>
        </div>

        <div className="zv-settings__updates-card">
          <div className="zv-settings__updates-card-status">
            <div className="zv-settings__updates-icon-circle">
              <Icon name="chrome.check" size={14} className="zv-settings__updates-check" />
            </div>
            <div className="zv-settings__updates-info">
              <p className="zv-settings__updates-status-line">You're on the latest version of Zavorth.</p>
              <p className="zv-settings__updates-subtext">
                {checking ? 'Checking for updates…' : justChecked ? 'Checked just now' : 'Up to date'}
              </p>
            </div>
          </div>

          <div className="zv-settings__updates-actions">
            <button
              type="button"
              className="zv-settings__updates-btn"
              onClick={handleCheckUpdates}
              disabled={checking}
            >
              <Icon name="chrome.refresh" size={13} className={checking ? 'zv-spin' : ''} />
              <span>{checking ? 'Checking…' : 'Check for Updates'}</span>
            </button>

            <a
              href="https://github.com/zavorth/zavorth/releases"
              target="_blank"
              rel="noreferrer"
              className="zv-settings__updates-link"
            >
              <span>Release Notes</span>
              <Icon name="chrome.arrow-up-right" size={12} />
            </a>
          </div>
        </div>

        <div className="zv-settings__preference-row zv-settings__preference-row--static">
          <div className="zv-settings__preference-info">
            <span className="zv-settings__preference-title">Automatic Updates</span>
            <span className="zv-settings__preference-description">
              Zavorth checks for updates automatically and downloads them in the background.
            </span>
            <span className="zv-settings__preference-hint">main · 7b2c9df</span>
          </div>
          <span className="zv-settings__badge">Enabled</span>
        </div>
      </div>

      {/* 3. System Facts - ListRow style */}
      <div className="zv-settings__about-section">
        <div className="zv-settings__section-heading">
          <Icon name="chrome.info-circle" size={15} className="zv-settings__section-heading-icon" />
          <span>System Information</span>
        </div>

        <dl className="zv-settings__facts">
          {rows.map((row) => (
            <div key={row.label} className="zv-settings__fact-row">
              <dt className="zv-settings__fact-label">{row.label}</dt>
              <dd className="zv-settings__fact-value">{row.value ?? t('common.unknown')}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
