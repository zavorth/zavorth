import { useMemo, useState } from 'react';
import type { KeyboardEvent, ReactElement } from 'react';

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
  readonly keywords?: readonly string[];
  readonly render: () => ReactElement;
}

export interface SettingsViewProps {
  /** The facts and decisions the surface renders from. */
  readonly host: SettingsHost;
  /** The tab on screen. */
  readonly activeTab?: SettingsTabId | string;
  /** Called when the operator picks another tab. */
  readonly onTabChange?: (tab: any) => void;
  /** Called when the operator asks to go back to the workspace. */
  readonly onNavigateBack?: () => void;
  /** Something the operator has to know before reading the surface. */
  readonly noticeKey?: MessageKey;
  readonly className?: string;
  /** Optional extra tabs provided by the host application (e.g. AI Providers). */
  readonly extraTabs?: readonly SettingsExtraTab[];
  /** Search query for filtering settings panels. */
  readonly searchQuery?: string;
  /** Called when the search query changes. */
  readonly onSearchQueryChange?: (query: string) => void;
}

const TAB_KEYWORDS: Record<SettingsTabId, readonly string[]> = {
  general: [
    'general',
    'language',
    'region',
    'locale',
    'system',
    'startup',
    'session',
    'resume',
    'autocomplete',
    'editor',
    'double-click',
  ],
  appearance: [
    'appearance',
    'theme',
    'palette',
    'dark',
    'light',
    'mode',
    'color',
    'skin',
    'brightness',
    'contrast',
  ],
  about: [
    'about',
    'version',
    'system',
    'platform',
    'architecture',
    'electron',
    'license',
    'updates',
  ],
};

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
  searchQuery,
  onSearchQueryChange,
}: SettingsViewProps): ReactElement {
  const t = useTranslator();
  const [ownedTab, setOwnedTab] = useState<string>(activeTab ?? DEFAULT_SETTINGS_TAB);
  const [internalQuery, setInternalQuery] = useState('');
  const currentTab = activeTab ?? ownedTab;
  const activeSearch = (searchQuery !== undefined ? searchQuery : internalQuery).trim().toLowerCase();

  const handleSearchChange = (val: string): void => {
    if (searchQuery === undefined) {
      setInternalQuery(val);
    }
    onSearchQueryChange?.(val);
  };

  const selectTab = (tab: string): void => {
    if (activeTab === undefined) {
      setOwnedTab(tab);
    }
    onTabChange?.(tab);
  };

  const matchesTab = (id: string, label: string, keywords?: readonly string[]): boolean => {
    if (!activeSearch) return true;
    if (id.toLowerCase().includes(activeSearch)) return true;
    if (label.toLowerCase().includes(activeSearch)) return true;
    if (keywords?.some((k) => k.toLowerCase().includes(activeSearch))) return true;
    return false;
  };

  const filteredStandardTabs = useMemo(
    () =>
      SETTINGS_TABS.filter((tab) =>
        matchesTab(tab.id, t(tab.labelKey), TAB_KEYWORDS[tab.id]),
      ),
    [activeSearch, t],
  );

  const filteredExtraTabs = useMemo(
    () =>
      extraTabs?.filter((extra) =>
        matchesTab(extra.id, extra.label, extra.keywords),
      ) ?? [],
    [activeSearch, extraTabs],
  );

  const totalMatches = filteredStandardTabs.length + filteredExtraTabs.length;

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      const first = filteredStandardTabs[0]?.id ?? filteredExtraTabs[0]?.id;
      if (first) {
        selectTab(first);
      }
    }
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

        {/* Search over panels */}
        <div className="zv-settings__search">
          <Icon name="chrome.search" size={13} className="zv-settings__search-icon" />
          <input
            type="search"
            value={searchQuery !== undefined ? searchQuery : internalQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder={t('settings.search.placeholder')}
            className="zv-settings__search-input"
            data-testid="settings-search-input"
            aria-label={t('settings.search.placeholder')}
          />
        </div>

        <ul className="zv-settings__tabs">
          {totalMatches === 0 && activeSearch !== '' ? (
            <li className="zv-settings__empty-search" data-testid="settings-empty-search">
              {t('settings.search.empty')}
            </li>
          ) : null}

          {filteredStandardTabs
            .filter((tab) => tab.id !== 'about')
            .map((tab) => (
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

          {filteredExtraTabs.map((extra) => (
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

          {filteredStandardTabs
            .filter((tab) => tab.id === 'about')
            .map((tab) => (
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
            <span className="zv-settings__gateway-label">
              {host.gateway
                ? t(host.gateway.connected ? 'settings.gateway.connected' : 'settings.gateway.disconnected')
                : t('settings.gateway.unavailable')}
            </span>
            {host.gateway?.url ? <span className="zv-settings__gateway-port"> · {host.gateway.url}</span> : null}
          </div>
          <span className="zv-settings__nav-version">
            {host.systemInfo?.appVersion
              ? t('settings.version', { version: host.systemInfo.appVersion })
              : t('settings.version.unavailable')}
          </span>
        </div>
      </nav>

      {/* Main Settings Panel */}
      <main className="zv-settings__main">
        {onNavigateBack ? (
          <button
            type="button"
            className="zv-settings__close-btn"
            onClick={onNavigateBack}
            aria-label={t('action.close')}
            title={t('settings.closeWithShortcut')}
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
