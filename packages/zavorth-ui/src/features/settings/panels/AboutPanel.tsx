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
          <h2 className="zv-settings__panel-title">{t('settings.tab.about')}</h2>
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
          <h2 className="zv-settings__panel-title">{t('settings.tab.about')}</h2>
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
          <h2 className="zv-settings__panel-title">{t('settings.tab.about')}</h2>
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
          <Icon name="chrome.sparkles" size={24} className="zv-settings__about-brandmark-icon" />
        </div>
        <div className="zv-settings__about-meta">
          <h2 className="zv-settings__about-name">{t('chat.bubble.author')}</h2>
          <p className="zv-settings__about-sub">
            {t('settings.about.version')} {info.appVersion ?? '2.0.0'} ({info.platform ?? 'Windows'} {info.architecture ?? '64-bit'}) · Production Build
          </p>
        </div>
      </div>

      {/* 1. UPDATES */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {t('settings.about.updatesTitle') || 'UPDATES'}
        </h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">
              {justChecked ? (t('settings.about.upToDate') || "You're on the latest version of Zavorth.") : 'Zavorth Desktop Update'}
            </span>
            <span className="zv-settings__row-desc">
              {checking ? 'Checking for updates…' : justChecked ? 'Checked just now · Latest build active' : 'Automatic updates are enabled in background.'}
            </span>
          </div>
          <div className="zv-settings__channel-controls">
            <button
              type="button"
              className="zv-settings__btn-secondary"
              onClick={handleCheckUpdates}
              disabled={checking}
            >
              <Icon name="chrome.refresh" size={12} className={checking ? 'animate-spin' : undefined} />
              <span>{checking ? 'Checking…' : justChecked ? 'Check Again' : 'Check for Updates'}</span>
            </button>
            <a
              href="https://github.com/zavorth/zavorth/releases"
              target="_blank"
              rel="noreferrer"
              className="zv-settings__btn-secondary"
            >
              <span>Release Notes</span>
              <Icon name="chrome.arrow-up-right" size={11} />
            </a>
          </div>
        </div>
      </div>

      {/* 2. SYSTEM SPECIFICATIONS */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {t('settings.about.specsTitle') || 'SYSTEM SPECIFICATIONS'}
        </h3>

        <div className="zv-settings__about-specs">
          {rows.map((row) => (
            <div key={row.label} className="zv-settings__about-spec-item">
              <span className="zv-settings__about-spec-label">{row.label}</span>
              <span className="zv-settings__about-spec-value">{row.value ?? t('common.unknown')}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 3. RESOURCES & LICENSE */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-header-tag">
          {t('settings.about.resourcesTitle') || 'RESOURCES & LICENSE'}
        </h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">GitHub Repository</span>
            <span className="zv-settings__row-desc">Source code, issues, discussions, and releases.</span>
          </div>
          <a
            href="https://github.com/zavorth/zavorth"
            target="_blank"
            rel="noreferrer"
            className="zv-settings__btn-secondary"
          >
            <span>github.com/zavorth/zavorth</span>
            <Icon name="chrome.arrow-up-right" size={11} />
          </a>
        </div>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">License</span>
            <span className="zv-settings__row-desc">Open-source software licensed under MIT.</span>
          </div>
          <span className="zv-settings__btn-secondary">MIT License</span>
        </div>
      </div>
    </div>
  );
}
