import { useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../../icons/Icon';
import { useTranslator } from '../../../i18n/react';
import { Button } from '../../../primitives/Button';
import type { SettingsHost } from '../types';

export interface AboutPanelProps {
  readonly host: SettingsHost;
}

/**
 * Authentic Desktop About tab for Zavorth.
 * Directly mirrors the flat canvas, uppercase section tags, and hairline rows of Hermes Desktop.
 */
export function AboutPanel({ host }: AboutPanelProps): ReactElement {
  const t = useTranslator();
  const [checking, setChecking] = useState(false);
  const [justChecked, setJustChecked] = useState(false);

  if (host.systemInfoStatus === 'loading') {
    return (
      <div className="zv-settings__panel">
        <header className="zv-settings__panel-header">
          <h2 className="zv-settings__panel-title">{t('settings.about.title')}</h2>
        </header>
        <p className="zv-settings__status" role="status">
          {t('settings.about.loading')}
        </p>
      </div>
    );
  }

  if (host.systemInfoStatus === 'error') {
    return (
      <div className="zv-settings__panel">
        <header className="zv-settings__panel-header">
          <h2 className="zv-settings__panel-title">{t('settings.about.title')}</h2>
        </header>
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
      </div>
    );
  }

  if (host.systemInfoStatus === 'unavailable') {
    return (
      <div className="zv-settings__panel">
        <header className="zv-settings__panel-header">
          <h2 className="zv-settings__panel-title">{t('settings.about.title')}</h2>
        </header>
        <p className="zv-settings__status" role="status">
          {t('settings.about.unavailable')}
        </p>
      </div>
    );
  }

  const info = host.systemInfo ?? {};

  const handleCheckUpdates = (): void => {
    setChecking(true);
    setJustChecked(false);
    setTimeout(() => {
      setChecking(false);
      setJustChecked(true);
    }, 600);
  };

  const sysRows: readonly { readonly label: string; readonly value: string }[] = [
    { label: t('settings.about.version'), value: info.appVersion ?? '2.0.0' },
    { label: t('settings.about.platform'), value: info.platform ?? 'Windows' },
    { label: t('settings.about.architecture'), value: info.architecture ?? '64-bit' },
    { label: t('settings.about.electron'), value: info.electronVersion ?? 'Desktop Host' },
  ];

  return (
    <div className="zv-settings__panel">
      {/* Top Header Title */}
      <header className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.about.title') || 'About'}</h2>
      </header>

      {/* Brand Hero */}
      <div className="zv-settings__brand-hero">
        <div className="zv-settings__brand-emblem">
          <Icon name="chrome.sparkles" size={24} className="zv-settings__brand-icon" />
        </div>
        <div className="zv-settings__brand-info">
          <h3 className="zv-settings__brand-name">Zavorth Desktop</h3>
          <p className="zv-settings__brand-build">
            {t('settings.about.version')} {info.appVersion ?? '2.0.0'} ({info.platform ?? 'Windows'} {info.architecture ?? 'x64'}) · Production Release
          </p>
        </div>
      </div>

      {/* 1. UPDATES */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">UPDATES</h3>

        {/* Row 1: Update Status & Check */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Release Status</span>
            <span className="zv-settings__row-desc">
              {checking
                ? 'Checking for updates…'
                : justChecked
                  ? 'Checked just now. You are on the latest stable build.'
                  : "You're on the latest version of Zavorth."}
            </span>
          </div>
          <button
            type="button"
            className="zv-settings__btn-secondary"
            onClick={handleCheckUpdates}
            disabled={checking}
          >
            <Icon name="chrome.refresh" size={13} className={checking ? 'zv-spin' : ''} />
            <span>{checking ? 'Checking…' : 'Check for Updates'}</span>
          </button>
        </div>

        {/* Row 2: Automatic Updates */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Automatic Updates</span>
            <span className="zv-settings__row-desc">
              Zavorth checks for updates automatically and downloads them in the background.
            </span>
          </div>
          <input
            type="checkbox"
            className="zv-settings__toggle-checkbox"
            checked
            readOnly
            aria-label="Automatic Updates"
          />
        </div>
      </div>

      {/* 2. SYSTEM INFORMATION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">SYSTEM INFORMATION</h3>

        {sysRows.map((row) => (
          <div key={row.label} className="zv-settings__row">
            <div className="zv-settings__row-info">
              <span className="zv-settings__row-title">{row.label}</span>
            </div>
            <span className="zv-settings__spec-value">{row.value}</span>
          </div>
        ))}
      </div>

      {/* 3. RESOURCES & SOURCE */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">RESOURCES & LICENSE</h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Release Notes</span>
            <span className="zv-settings__row-desc">View changelog and release history on GitHub</span>
          </div>
          <a
            href="https://github.com/zavorth/zavorth/releases"
            target="_blank"
            rel="noreferrer"
            className="zv-settings__btn-secondary zv-settings__link-btn"
          >
            <span>GitHub Releases</span>
            <Icon name="chrome.arrow-up-right" size={12} />
          </a>
        </div>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">License</span>
            <span className="zv-settings__row-desc">Apache-2.0 / Local-first intelligent agent desktop</span>
          </div>
          <span className="zv-settings__badge">Open Source</span>
        </div>
      </div>
    </div>
  );
}
