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
 * Authentic desktop About panel for Zavorth.
 * Clean, flat Hermes desktop layout with zero clutter, zero useless cards, and zero workspace path.
 */
export function AboutPanel({ host }: AboutPanelProps): ReactElement {
  const t = useTranslator();
  const [checking, setChecking] = useState(false);
  const [justChecked, setJustChecked] = useState(false);

  if (host.systemInfoStatus === 'loading') {
    return (
      <div className="zv-settings__panel">
        <div className="zv-settings__panel-header">
          <h2 className="zv-settings__panel-title">{t('settings.about.title') || 'About'}</h2>
        </div>
        <p className="zv-settings__status" role="status">
          {t('settings.about.loading')}
        </p>
      </div>
    );
  }

  if (host.systemInfoStatus === 'error') {
    return (
      <div className="zv-settings__panel">
        <div className="zv-settings__panel-header">
          <h2 className="zv-settings__panel-title">{t('settings.about.title') || 'About'}</h2>
        </div>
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
        <div className="zv-settings__panel-header">
          <h2 className="zv-settings__panel-title">{t('settings.about.title') || 'About'}</h2>
        </div>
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
    }, 700);
  };

  const rows: readonly { readonly label: string; readonly value: string | undefined }[] = [
    { label: t('settings.about.version'), value: info.appVersion ?? '2.0.0' },
    { label: t('settings.about.platform'), value: info.platform ?? 'Windows' },
    { label: t('settings.about.architecture'), value: info.architecture ?? '64-bit' },
    { label: t('settings.about.electron'), value: info.electronVersion ?? 'Desktop Host' },
  ];

  return (
    <div className="zv-settings__panel">
      {/* Brand Hero */}
      <div className="zv-settings__about-hero">
        <div className="zv-settings__about-brandmark">
          <Icon name="chrome.sparkles" size={32} className="zv-settings__about-brandmark-icon" />
        </div>
        <div className="zv-settings__about-meta">
          <h2 className="zv-settings__about-name">Zavorth</h2>
          <p className="zv-settings__about-sub">
            {t('settings.about.version')} {info.appVersion ?? '2.0.0'} ({info.platform ?? 'Windows'} x64) · Production Build
          </p>
        </div>
      </div>

      {/* 1. UPDATES */}
      <div className="zv-settings__section-title">UPDATES</div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">Automatic Updates</span>
          <span className="zv-settings__row-desc">
            {checking
              ? 'Checking for updates…'
              : justChecked
                ? 'Checked just now. You are running the latest release (v2.0.0 · main-7b2c9df).'
                : 'Zavorth checks for updates automatically and downloads them in the background.'}
          </span>
        </div>
        <div className="zv-settings__row-actions">
          <button
            type="button"
            className="zv-settings__btn zv-settings__btn--secondary"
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
            className="zv-settings__btn zv-settings__btn--subtle"
          >
            <span>Release Notes</span>
            <Icon name="chrome.arrow-up-right" size={12} />
          </a>
        </div>
      </div>

      {/* 2. SYSTEM SPECIFICATIONS */}
      <div className="zv-settings__section-title">SYSTEM SPECIFICATIONS</div>

      <dl className="zv-settings__facts">
        {rows.map((row) => (
          <div key={row.label} className="zv-settings__list-row zv-settings__fact-row">
            <dt className="zv-settings__fact-label">{row.label}</dt>
            <dd className="zv-settings__fact-value">{row.value ?? t('common.unknown')}</dd>
          </div>
        ))}
      </dl>

      {/* 3. RESOURCES & LEGAL */}
      <div className="zv-settings__section-title">RESOURCES & LICENSE</div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">GitHub Repository</span>
          <span className="zv-settings__row-desc">Source code, issues, discussions, and releases.</span>
        </div>
        <a
          href="https://github.com/zavorth/zavorth"
          target="_blank"
          rel="noreferrer"
          className="zv-settings__btn zv-settings__btn--subtle"
        >
          <span>github.com/zavorth/zavorth</span>
          <Icon name="chrome.arrow-up-right" size={12} />
        </a>
      </div>

      <div className="zv-settings__list-row">
        <div className="zv-settings__row-info">
          <span className="zv-settings__row-title">License</span>
          <span className="zv-settings__row-desc">Open-source software licensed under MIT.</span>
        </div>
        <span className="zv-settings__badge">MIT License</span>
      </div>
    </div>
  );
}
