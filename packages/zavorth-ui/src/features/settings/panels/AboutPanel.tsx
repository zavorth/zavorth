import { useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../../icons/Icon';
import type { IconName } from '../../../icons/registry';
import { useTranslator } from '../../../i18n/react';
import { Button } from '../../../primitives/Button';
import { SettingsSection } from '../SettingsSection';
import type { SettingsHost } from '../types';

export interface AboutPanelProps {
  readonly host: SettingsHost;
}

/**
 * Modern, sovereign About panel for Zavorth Desktop.
 * Displays runtime platform facts, local data sovereignty guarantees, and system diagnostics.
 */
export function AboutPanel({ host }: AboutPanelProps): ReactElement {
  const t = useTranslator();
  const [copiedDiagnostics, setCopiedDiagnostics] = useState(false);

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

  const handleCopyDiagnostics = async (): Promise<void> => {
    const diagnostics = {
      app: 'Zavorth Desktop',
      edition: 'Sovereign 2.0.0',
      version: info.appVersion ?? '2.0.0',
      platform: info.platform ?? (typeof navigator !== 'undefined' ? navigator.platform : 'Unknown'),
      architecture: info.architecture ?? '64-bit',
      electron: info.electronVersion ?? 'Web Preview',
      timestamp: new Date().toISOString(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown',
    };

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
        setCopiedDiagnostics(true);
        setTimeout(() => setCopiedDiagnostics(false), 2000);
      }
    } catch (error) {
      console.warn('[AboutPanel] Failed to write diagnostics to clipboard:', error);
    }
  };

  const specCards: readonly {
    readonly label: string;
    readonly value: string;
    readonly icon: IconName;
    readonly detail: string;
  }[] = [
    {
      label: t('settings.about.version'),
      value: info.appVersion ?? '2.0.0',
      icon: 'chrome.info-circle',
      detail: 'Sovereign Core Protocol',
    },
    {
      label: t('settings.about.platform'),
      value: info.platform ?? 'Windows',
      icon: 'chrome.device-desktop',
      detail: 'Native Host Kernel',
    },
    {
      label: t('settings.about.architecture'),
      value: info.architecture ?? '64-bit',
      icon: 'chrome.cpu',
      detail: 'Instruction Architecture',
    },
    {
      label: t('settings.about.electron'),
      value: info.electronVersion ?? 'Web Preview',
      icon: 'chrome.apps',
      detail: 'Application Container',
    },
  ];

  return (
    <SettingsSection
      title={t('settings.about.title')}
      description={t('settings.about.description')}
    >
      <div className="zv-settings__about">
        {/* Brand Hero Header */}
        <div className="zv-settings__about-hero">
          <div className="zv-settings__about-emblem">
            <Icon name="chrome.sparkles" size={28} className="zv-settings__about-emblem-icon" />
          </div>
          <div className="zv-settings__about-hero-text">
            <div className="zv-settings__about-title-row">
              <h2 className="zv-settings__about-brand">Zavorth Desktop</h2>
              <span className="zv-settings__about-badge">v{info.appVersion ?? '2.0.0'} Sovereign</span>
              <span className="zv-settings__about-status-pill">
                <span className="zv-settings__about-status-dot" />
                Local Engine
              </span>
            </div>
            <p className="zv-settings__about-tagline">
              Autonomous Software Engineering Studio & Multi-Agent Cognitive Directorship.
            </p>
          </div>
        </div>

        {/* Specifications Cards Grid */}
        <dl className="zv-settings__facts">
          {specCards.map((card) => (
            <div key={card.label} className="zv-settings__fact">
              <div className="zv-settings__fact-header">
                <Icon name={card.icon} size={15} className="zv-settings__fact-icon" />
                <dt className="zv-settings__fact-label">{card.label}</dt>
              </div>
              <dd className="zv-settings__fact-value">{card.value}</dd>
              <span className="zv-settings__fact-detail">{card.detail}</span>
            </div>
          ))}
        </dl>

        {/* Local Sovereignty Invariant Card */}
        <div className="zv-settings__about-sovereignty">
          <div className="zv-settings__about-sovereignty-icon-box">
            <Icon name="chrome.shield-check" size={20} className="zv-settings__about-sovereignty-icon" />
          </div>
          <div className="zv-settings__about-sovereignty-content">
            <h3 className="zv-settings__about-sovereignty-title">Data Sovereignty & Local Privacy Invariant</h3>
            <p className="zv-settings__about-sovereignty-text">
              All agent memory, conversation context, file modifications, and project indexes remain strictly on your local device. No proprietary telemetry or prompt data is transmitted to external surveillance or advertising networks.
            </p>
          </div>
        </div>

        {/* Action Utilities */}
        <div className="zv-settings__about-actions">
          <button
            type="button"
            className="zv-settings__about-action-btn"
            onClick={() => void handleCopyDiagnostics()}
            data-testid="about-copy-diagnostics"
          >
            <Icon name={copiedDiagnostics ? 'chrome.clipboard-check' : 'chrome.copy'} size={14} />
            <span>{copiedDiagnostics ? t('action.copied') : (t('action.copy') || 'Copy Diagnostics')}</span>
          </button>

          <button
            type="button"
            className="zv-settings__about-action-btn zv-settings__about-action-btn--secondary"
            onClick={host.onRetrySystemInfo}
            data-testid="about-check-updates"
          >
            <Icon name="chrome.refresh" size={14} />
            <span>{t('action.reload') || 'Check for Updates'}</span>
          </button>
        </div>
      </div>
    </SettingsSection>
  );
}
