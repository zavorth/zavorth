import { useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../icons/Icon';
import type { IconName } from '../../icons/registry';
import { useTranslator } from '../../i18n/react';
import type { MessageKey } from '../../i18n';
import { cx } from '../../utils/cx';
import { DEFAULT_SETTINGS_TAB, SETTINGS_TABS } from './settingsTabs';
import type { SettingsHost, SettingsTabId } from './types';
import { AboutPanel } from './panels/AboutPanel';
import { AppearancePanel } from './panels/AppearancePanel';
import { GeneralPanel } from './panels/GeneralPanel';

export interface SettingsExtraTab {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly gapBefore?: boolean;
  readonly render: () => ReactElement;
}

export interface SettingsViewProps {
  /** The facts and decisions the surface renders from. */
  readonly host: SettingsHost;
  /** The tab on screen. */
  readonly activeTab?: SettingsTabId | string;
  /** Called when the operator picks another tab. */
  readonly onTabChange?: (tab: string) => void;
  /** Called when the operator asks to go back to the workspace. */
  readonly onNavigateBack?: () => void;
  /** Something the operator has to know before reading the surface. */
  readonly noticeKey?: MessageKey;
  readonly className?: string;
  /** Optional extra tabs provided by the host application (e.g. AI Providers). */
  readonly extraTabs?: readonly SettingsExtraTab[];
}

/**
 * Authentic desktop Settings surface for Zavorth.
 * Directly mirrors the legacy desktop engineering structure, design system, and clean UX.
 */
export function SettingsView({
  host,
  activeTab,
  onTabChange,
  onNavigateBack,
  noticeKey,
  className,
  extraTabs,
}: SettingsViewProps): ReactElement {
  const t = useTranslator();
  const [ownedTab, setOwnedTab] = useState<string>(activeTab ?? DEFAULT_SETTINGS_TAB);
  const currentTab = activeTab ?? ownedTab;

  const selectTab = (tab: string): void => {
    if (activeTab === undefined) {
      setOwnedTab(tab);
    }
    onTabChange?.(tab);
  };

  return (
    <div className={cx('zv-settings', className)}>
      {/* Left Navigation Rail */}
      <nav className="zv-settings__nav" aria-label={t('settings.title')}>
        <div className="zv-settings__nav-header">
          {onNavigateBack ? (
            <button
              type="button"
              className="zv-settings__back"
              onClick={onNavigateBack}
              aria-label={t('action.back')}
              title={t('action.back')}
            >
              <Icon name="chrome.arrow-left" size={15} />
            </button>
          ) : null}

          <div className="zv-settings__nav-heading">
            <h1 className="zv-settings__title">{t('settings.title') || 'Settings'}</h1>
          </div>
        </div>

        <ul className="zv-settings__tabs">
          {SETTINGS_TABS.filter((tab) => tab.id !== 'about').map((tab) => (
            <li
              key={tab.id}
              className={cx('zv-settings__tab-entry', tab.gapBefore && 'is-separated')}
            >
              <button
                type="button"
                className={cx('zv-settings__tab', currentTab === tab.id && 'is-active')}
                aria-current={currentTab === tab.id ? 'page' : undefined}
                onClick={() => selectTab(tab.id)}
                data-testid={`settings-tab-${tab.id}`}
              >
                <Icon name={tab.icon} size={15} className="zv-settings__tab-icon" />
                <span className="zv-settings__tab-label">{t(tab.labelKey)}</span>
              </button>
            </li>
          ))}

          {extraTabs?.map((extra) => (
            <li
              key={extra.id}
              className={cx('zv-settings__tab-entry', extra.gapBefore && 'is-separated')}
            >
              <button
                type="button"
                className={cx('zv-settings__tab', currentTab === extra.id && 'is-active')}
                aria-current={currentTab === extra.id ? 'page' : undefined}
                onClick={() => selectTab(extra.id)}
                data-testid={`settings-tab-${extra.id}`}
              >
                <Icon name={extra.icon} size={15} className="zv-settings__tab-icon" />
                <span className="zv-settings__tab-label">{extra.label}</span>
              </button>
            </li>
          ))}

          {SETTINGS_TABS.filter((tab) => tab.id === 'about').map((tab) => (
            <li
              key={tab.id}
              className={cx('zv-settings__tab-entry', tab.gapBefore && 'is-separated')}
            >
              <button
                type="button"
                className={cx('zv-settings__tab', currentTab === tab.id && 'is-active')}
                aria-current={currentTab === tab.id ? 'page' : undefined}
                onClick={() => selectTab(tab.id)}
                data-testid={`settings-tab-${tab.id}`}
              >
                <Icon name={tab.icon} size={15} className="zv-settings__tab-icon" />
                <span className="zv-settings__tab-label">{t(tab.labelKey)}</span>
              </button>
            </li>
          ))}
        </ul>

        {/* Status indicator at the bottom of the navigation rail */}
        <div className="zv-settings__nav-footer">
          <div className="zv-settings__gateway-status">
            <span className="zv-settings__gateway-dot" />
            <span className="zv-settings__gateway-label">Gateway Active</span>
            <span className="zv-settings__gateway-port">:18789</span>
          </div>
          <span className="zv-settings__nav-version">Zavorth Desktop v2.0.0</span>
        </div>
      </nav>

      {/* Main Settings Panel */}
      <main className="zv-settings__main">
        {onNavigateBack ? (
          <button
            type="button"
            className="zv-settings__close-btn"
            onClick={onNavigateBack}
            aria-label={t('action.close') || 'Close'}
            title="Close (Esc)"
          >
            <Icon name="chrome.x" size={16} />
          </button>
        ) : null}

        {noticeKey ? (
          <p className="zv-settings__notice" role="status">
            {t(noticeKey)}
          </p>
        ) : null}

        {currentTab === 'general' ? <GeneralPanel host={host} /> : null}
        {currentTab === 'appearance' ? <AppearancePanel /> : null}
        {currentTab === 'about' ? <AboutPanel host={host} /> : null}
        {extraTabs?.find((extra) => extra.id === currentTab)?.render()}
      </main>
    </div>
  );
}
