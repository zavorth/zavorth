import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import type { MessageKey, MessageValues } from '../../../i18n';
import { useTranslator } from '../../../i18n/react';
import { Icon } from '../../../icons/Icon';
import { Button } from '../../../primitives/Button';
import { cx } from '../../../utils/cx';
import { GithubSocialIcon, XSocialIcon } from '../SocialIcons';
import type { SettingsHost } from '../types';

export type AboutUpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'unavailable'
  | 'error';

export interface AboutUpdateCheckResult {
  readonly status: 'up-to-date' | 'available' | 'unavailable' | 'error';
  readonly version?: string | undefined;
  readonly message?: string | undefined;
}

export interface AboutPanelUpdateHost {
  readonly autoUpdatesEnabled?: boolean | undefined;
  readonly onCheckUpdates?:
    | (() => AboutUpdateCheckResult | void | Promise<AboutUpdateCheckResult | void>)
    | undefined;
  readonly onToggleAutoUpdates?: ((enabled: boolean) => void | Promise<void>) | undefined;
}

export interface AboutPanelProps {
  readonly host: SettingsHost;
  readonly autoUpdatesEnabled?: boolean | undefined;
  readonly onCheckUpdates?: AboutPanelUpdateHost['onCheckUpdates'];
  readonly onToggleAutoUpdates?: AboutPanelUpdateHost['onToggleAutoUpdates'];
}

function formatFallback(template: string, values?: MessageValues): string {
  if (!values) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = values[name];
    return value === undefined ? match : String(value);
  });
}

/**
 * Authentic, clean desktop About panel for Zavorth.
 * Designed after Claude Code & modern pro desktop applications:
 * Pure flat list rows, zero nested cards, zero primitive shapes, zero technical clutter.
 */
export function AboutPanel({
  host,
  autoUpdatesEnabled,
  onCheckUpdates,
  onToggleAutoUpdates,
}: AboutPanelProps): ReactElement {
  const t = useTranslator();
  const tr = (key: string, fallback: string, values?: MessageValues): string => {
    const resolved = t(key as MessageKey, values);
    return resolved === key ? formatFallback(fallback, values) : resolved;
  };

  const hostWithUpdates = host as SettingsHost & Partial<AboutPanelUpdateHost>;
  const checkUpdatesHandler = onCheckUpdates ?? hostWithUpdates.onCheckUpdates;
  const toggleAutoUpdatesHandler = onToggleAutoUpdates ?? hostWithUpdates.onToggleAutoUpdates;
  const resolvedAutoUpdatesProp = autoUpdatesEnabled ?? hostWithUpdates.autoUpdatesEnabled;

  const [updateStatus, setUpdateStatus] = useState<AboutUpdateCheckStatus>('idle');
  const [availableVersion, setAvailableVersion] = useState<string | undefined>(undefined);
  const [updateMessage, setUpdateMessage] = useState<string | undefined>(undefined);
  const [autoUpdates, setAutoUpdates] = useState<boolean>(resolvedAutoUpdatesProp ?? false);
  const [togglingAutoUpdates, setTogglingAutoUpdates] = useState<boolean>(false);

  useEffect(() => {
    if (resolvedAutoUpdatesProp !== undefined) {
      setAutoUpdates(resolvedAutoUpdatesProp);
    }
  }, [resolvedAutoUpdatesProp]);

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
  const hasUpdaterBridge = typeof checkUpdatesHandler === 'function';
  const hasAutoUpdatesBridge = typeof toggleAutoUpdatesHandler === 'function';
  const checking = updateStatus === 'checking';

  const handleCheckUpdates = async (): Promise<void> => {
    if (!checkUpdatesHandler) {
      setUpdateStatus('unavailable');
      setAvailableVersion(undefined);
      setUpdateMessage(undefined);
      return;
    }

    setUpdateStatus('checking');
    setAvailableVersion(undefined);
    setUpdateMessage(undefined);

    try {
      const result = await checkUpdatesHandler();
      if (!result) {
        setUpdateStatus('up-to-date');
        return;
      }

      setUpdateStatus(result.status);
      setAvailableVersion(result.version);
      setUpdateMessage(result.message);
    } catch (error) {
      console.error('[AboutPanel] Failed to check for application updates:', error);
      setUpdateStatus('error');
      setUpdateMessage(error instanceof Error ? error.message : undefined);
    }
  };

  const handleToggleAutoUpdates = async (next: boolean): Promise<void> => {
    if (!toggleAutoUpdatesHandler) {
      return;
    }

    const previous = autoUpdates;
    setAutoUpdates(next);
    setTogglingAutoUpdates(true);

    try {
      await toggleAutoUpdatesHandler(next);
    } catch (error) {
      console.error('[AboutPanel] Failed to update automatic updates preference:', error);
      setAutoUpdates(previous);
    } finally {
      setTogglingAutoUpdates(false);
    }
  };

  const updatesUnavailableText = tr(
    'settings.about.updatesUnavailable',
    'Update checks are unavailable because no desktop updater is connected.',
  );

  const checkDescription = !hasUpdaterBridge
    ? updatesUnavailableText
    : updateStatus === 'checking'
      ? tr('settings.about.checking', 'Checking update servers…')
      : updateStatus === 'up-to-date'
        ? updateMessage ??
          tr('settings.about.upToDate', 'You are running the latest version of Zavorth.')
        : updateStatus === 'available'
          ? updateMessage ??
            (availableVersion
              ? tr(
                  'settings.about.updateAvailable',
                  'A newer version ({version}) is available to install.',
                  { version: availableVersion },
                )
              : tr(
                  'settings.about.updateAvailableGeneric',
                  'A newer version is available to install.',
                ))
          : updateStatus === 'unavailable'
            ? updateMessage ?? updatesUnavailableText
            : updateStatus === 'error'
              ? updateMessage ??
                tr(
                  'settings.about.updateCheckError',
                  'Unable to check for updates right now. Please try again later.',
                )
              : tr(
                  'settings.about.checkUpdatesIdle',
                  'Check whether a newer version is available to install.',
                );

  const checkButtonLabel = checking
    ? tr('settings.about.checkingButton', 'Checking…')
    : updateStatus === 'up-to-date' || updateStatus === 'error'
      ? tr('settings.about.checkAgain', 'Check again')
      : tr('settings.about.checkNow', 'Check now');

  const autoUpdatesTitle = tr('settings.about.autoUpdatesTitle', 'Automatic background updates');
  const autoUpdatesDescription = hasAutoUpdatesBridge
    ? tr(
        'settings.about.autoUpdatesDescription',
        'Check for updates automatically and prepare them in the background.',
      )
    : tr(
        'settings.about.autoUpdatesUnavailable',
        'Automatic background updates require a connected desktop updater.',
      );

  const releaseNotesTitle = tr('settings.about.releaseNotesTitle', 'Release notes');
  const unknownVersion = tr('settings.about.versionUnknown', 'Unknown');

  return (
    <div className="zv-settings__panel">
      {/* Header */}
      <div className="zv-settings__panel-header">
        <h2 className="zv-settings__panel-title">{t('settings.about.title')}</h2>
      </div>

      {/* 1. UPDATES SECTION */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-title">
          {tr('settings.about.updatesTitle', 'Application updates')}
        </h3>

        {/* Row: Check for updates */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">
              {tr('settings.about.checkUpdatesTitle', 'Check for updates')}
            </span>
            <span
              className="zv-settings__row-desc"
              role={updateStatus === 'error' ? 'alert' : 'status'}
              data-testid="about-update-status"
            >
              {checkDescription}
            </span>
          </div>
          <button
            type="button"
            className="zv-settings__btn-action"
            onClick={() => void handleCheckUpdates()}
            disabled={!hasUpdaterBridge || checking}
            title={!hasUpdaterBridge ? updatesUnavailableText : undefined}
            data-testid="about-check-updates-btn"
          >
            <Icon name="chrome.refresh" size={13} className={cx(checking && 'animate-spin')} />
            <span>{checkButtonLabel}</span>
          </button>
        </div>

        {/* Row: Release notes */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{releaseNotesTitle}</span>
            <span className="zv-settings__row-desc">
              {tr(
                'settings.about.releaseNotesDescription',
                'Read what is new, improved, and fixed in this release.',
              )}
            </span>
          </div>
          <a
            href="https://github.com/zavorth/zavorth/releases"
            target="_blank"
            rel="noreferrer"
            className="zv-settings__btn-action"
          >
            <span>{releaseNotesTitle}</span>
            <Icon name="chrome.arrow-up-right" size={12} />
          </a>
        </div>

        {/* Row: Automatic updates */}
        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{autoUpdatesTitle}</span>
            <span className="zv-settings__row-desc">{autoUpdatesDescription}</span>
          </div>
          <label
            className="zv-settings__switch"
            title={!hasAutoUpdatesBridge ? autoUpdatesDescription : undefined}
          >
            <input
              type="checkbox"
              className="zv-settings__switch-input"
              checked={hasAutoUpdatesBridge ? autoUpdates : false}
              disabled={!hasAutoUpdatesBridge || togglingAutoUpdates}
              onChange={(e) => void handleToggleAutoUpdates(e.target.checked)}
              aria-label={autoUpdatesTitle}
              data-testid="about-auto-updates-toggle"
            />
            <span className="zv-settings__switch-slider" />
          </label>
        </div>
      </div>

      {/* 2. SPECIFICATIONS & COMMUNITY */}
      <div className="zv-settings__section-group">
        <h3 className="zv-settings__section-title">
          {tr('settings.about.specificationsTitle', 'System specifications')}
        </h3>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">{t('settings.about.version')}</span>
            <span className="zv-settings__row-desc">
              {info.platform
                ? `${info.platform} ${info.architecture ? `(${info.architecture})` : ''}`
                : tr('settings.about.desktopVersion', 'Desktop version')}
            </span>
          </div>
          <span className="zv-settings__row-badge">{info.appVersion ?? unknownVersion}</span>
        </div>

        <div className="zv-settings__row">
          <div className="zv-settings__row-info">
            <span className="zv-settings__row-title">
              {tr('settings.about.communityTitle', 'Community')}
            </span>
            <span className="zv-settings__row-desc">
              {tr(
                'settings.about.communityDescription',
                'Follow development updates, release announcements, and discussions.',
              )}
            </span>
          </div>
          <div className="zv-settings__social-icons">
            <a
              href="https://github.com/zavorth/zavorth"
              target="_blank"
              rel="noreferrer"
              className="zv-settings__social-icon-btn"
              aria-label={t('theme.skin.github')}
              title={t('theme.skin.github')}
            >
              <GithubSocialIcon size={20} />
            </a>
            <a
              href="https://x.com/zavorth"
              target="_blank"
              rel="noreferrer"
              className="zv-settings__social-icon-btn"
              aria-label="X"
              title="X"
            >
              <XSocialIcon size={18} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
