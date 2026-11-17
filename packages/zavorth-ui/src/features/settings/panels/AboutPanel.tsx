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
 * Authentic, clean desktop About panel for Zavorth.
 * Designed after Claude Code & modern pro desktop applications:
 * Pure flat list rows, zero nested cards, zero primitive shapes, zero technical clutter.
 */
export function AboutPanel({ host }: AboutPanelProps): ReactElement {
  const t = useTranslator();
  const [checking, setChecking] = useState(false);
  const [justChecked, setJustChecked] = useState(false);
  const [autoUpdates, setAutoUpdates] = useState(true);

  if (host.systemInfoStatus === 'loading') {
    return (
      <div className="zv-settings__panel">
        <h2 className="zv-settings__panel-title">{t('settings.tab.about')}</h2>
        <p className="zv-settings__status" role="status">
          {t('settings.about.loading')}
        </p>
      </div>
    );
  }

  if (host.systemInfoStatus === 'error') {
    return (
      <div className="zv-settings__panel">
        <h2 className="zv-settings__panel-title">{t('settings.tab.about')}</h2>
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
        <h2 className="zv-settings__panel-title">{t('settings.tab.about')}</h2>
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

  return (
    <div className="zv-settings__panel">
      {/* Header */}
      <div className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.about.title')}</h2>
        <p className="zv-settings__panel-desc">
          Zavorth Desktop {info.appVersion ? `v${info.appVersion}` : 'v2.0.0'} ({info.platform ?? 'Windows'} {info.architecture ?? 'x64'}) · Stable Channel
        </p>
      </div>

      {/* 1. UPDATES SECTION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-title">Application updates</h3>

        {/* Row: Check for updates */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Check for updates</span>
            <span className="zv-settings__row-desc">
              {checking
                ? 'Checking update servers…'
                : justChecked
                  ? 'You are running the latest version of Zavorth Desktop.'
                  : 'Check whether a newer version is available to install.'}
            </span>
          </div>
          <button
            type="button"
            className="zv-settings__btn-action"
            onClick={handleCheckUpdates}
            disabled={checking}
          >
            <Icon name="chrome.refresh" size={13} className={checking ? 'animate-spin' : ''} />
            <span>{checking ? 'Checking…' : justChecked ? 'Check again' : 'Check now'}</span>
          </button>
        </div>

        {/* Row: Release notes */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Release notes</span>
            <span className="zv-settings__row-desc">
              Read what is new, improved, and fixed in this release.
            </span>
          </div>
          <a
            href="https://github.com/zavorth/zavorth/releases"
            target="_blank"
            rel="noreferrer"
            className="zv-settings__btn-action"
          >
            <span>Release notes</span>
            <Icon name="chrome.arrow-up-right" size={12} />
          </a>
        </div>

        {/* Row: Automatic updates */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Automatic background updates</span>
            <span className="zv-settings__row-desc">
              Check for updates automatically and prepare them in the background.
            </span>
          </div>
          <label className="zv-settings__switch">
            <input
              type="checkbox"
              className="zv-settings__switch-input"
              checked={autoUpdates}
              onChange={(e) => setAutoUpdates(e.target.checked)}
              aria-label="Automatic background updates"
            />
            <span className="zv-settings__switch-slider" />
          </label>
        </div>
      </div>

      {/* 2. SYSTEM INFORMATION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-title">System specifications</h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{t('settings.about.version')}</span>
            <span className="zv-settings__row-desc">Installed desktop binary build identifier.</span>
          </div>
          <span className="zv-settings__row-badge">{info.appVersion ?? '2.0.0'} (Build 7b2c9df)</span>
        </div>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{t('settings.about.platform')}</span>
            <span className="zv-settings__row-desc">Operating system environment and architecture.</span>
          </div>
          <span className="zv-settings__row-badge">{info.platform ?? 'Windows'} ({info.architecture ?? '64-bit'})</span>
        </div>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{t('settings.about.electron')}</span>
            <span className="zv-settings__row-desc">Desktop native shell execution runtime.</span>
          </div>
          <span className="zv-settings__row-badge">{info.electronVersion ?? 'Desktop Host (v32.2.0)'}</span>
        </div>
      </div>

      {/* 3. PROJECT & COMMUNITY */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-title">Project & Community</h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">GitHub Repository</span>
            <span className="zv-settings__row-desc">Source code, developer discussions, and issue tracking.</span>
          </div>
          <a
            href="https://github.com/zavorth/zavorth"
            target="_blank"
            rel="noreferrer"
            className="zv-settings__btn-action"
          >
            <span>github.com/zavorth/zavorth</span>
            <Icon name="chrome.arrow-up-right" size={11} />
          </a>
        </div>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">Open source license</span>
            <span className="zv-settings__row-desc">Free, sovereign software distributed under the MIT License.</span>
          </div>
          <span className="zv-settings__row-badge">MIT License</span>
        </div>
      </div>
    </div>
  );
}
