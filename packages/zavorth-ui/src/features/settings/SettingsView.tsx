import { useState } from 'react';
import type { ReactElement } from 'react';

import { Icon } from '../../icons/Icon';
import { useTranslator } from '../../i18n/react';
import type { MessageKey } from '../../i18n';
import { cx } from '../../utils/cx';
import { DEFAULT_SETTINGS_TAB, SETTINGS_TABS } from './settingsTabs';
import type { SettingsHost, SettingsTabId } from './types';
import { AboutPanel } from './panels/AboutPanel';
import { AppearancePanel } from './panels/AppearancePanel';
import { GeneralPanel } from './panels/GeneralPanel';

export interface SettingsViewProps {
  /** The facts and decisions the surface renders from. */
  readonly host: SettingsHost;
  /**
   * The tab on screen.
   *
   * A host that links to a tab owns it; a host that does not leaves it out
   * and the surface keeps its own.
   */
  readonly activeTab?: SettingsTabId;
  /** Called when the operator picks another tab. */
  readonly onTabChange?: (tab: SettingsTabId) => void;
  /** Called when the operator asks to go back to the workspace. */
  readonly onNavigateBack?: () => void;
  /**
   * Something the operator has to know before reading the surface.
   *
   * The key names the sentence in the catalogue, so the notice is said in the
   * language the operator is reading.
   */
  readonly noticeKey?: MessageKey;
  readonly className?: string;
}

/**
 * The settings surface.
 *
 * It is a split: a narrow rail that names the sections, and a column that
 * holds the one the operator is reading. The split is the same shape the
 * legacy used, because the shape is right — a long list of unrelated
 * preferences needs a table of contents — but the appearance is the new
 * design system's own.
 */
export function SettingsView({
  host,
  activeTab,
  onTabChange,
  onNavigateBack,
  noticeKey,
  className,
}: SettingsViewProps): ReactElement {
  const t = useTranslator();
  const [ownedTab, setOwnedTab] = useState<SettingsTabId>(activeTab ?? DEFAULT_SETTINGS_TAB);
  const currentTab = activeTab ?? ownedTab;

  const selectTab = (tab: SettingsTabId): void => {
    if (activeTab === undefined) {
      setOwnedTab(tab);
    }
    onTabChange?.(tab);
  };

  return (
    <div className={cx('zv-settings', className)}>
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
            <h1 className="zv-settings__title">{t('settings.title')}</h1>
            <p className="zv-settings__subtitle">{t('settings.subtitle')}</p>
          </div>
        </div>

        <ul className="zv-settings__tabs">
          {SETTINGS_TABS.map((tab) => (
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
      </nav>

      <main className="zv-settings__main">
        {noticeKey ? (
          <p className="zv-settings__notice" role="status">
            {t(noticeKey)}
          </p>
        ) : null}

        {currentTab === 'general' ? <GeneralPanel host={host} /> : null}
        {currentTab === 'appearance' ? <AppearancePanel /> : null}
        {currentTab === 'about' ? <AboutPanel host={host} /> : null}
      </main>
    </div>
  );
}
