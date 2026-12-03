import { useCallback, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactElement, ReactNode, RefObject } from 'react';

import { Icon } from '../../icons/Icon';
import type { IconName } from '../../icons/registry';
import { useTranslator } from '../../i18n/react';
import type { MessageKey, MessageValues } from '../../i18n';
import { cx } from '../../utils/cx';
import { DEFAULT_SETTINGS_TAB, SETTINGS_TABS } from './settingsTabs';
import type { SettingsHost, SettingsTabId } from './types';
import { AboutPanel } from './panels/AboutPanel';
import type { AboutPanelProps } from './panels/AboutPanel';
import { AppearancePanel } from './panels/AppearancePanel';
import { GeneralPanel } from './panels/GeneralPanel';

export interface SettingsExtraTab {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  readonly gapBefore?: boolean | undefined;
  readonly description?: string | undefined;
  readonly keywords?: readonly string[] | undefined;
  readonly render: () => ReactElement;
}

export type SettingsTabChangeHandler = {
  bivarianceHack(tab: SettingsTabId): void;
}['bivarianceHack'];

export interface SettingsViewProps {
  /** The facts and decisions the surface renders from. */
  readonly host: SettingsHost;
  /** The tab on screen. */
  readonly activeTab?: SettingsTabId | string | undefined;
  /** Called when the operator picks another tab. */
  readonly onTabChange?: SettingsTabChangeHandler | undefined;
  /** Called when the operator asks to go back to the workspace. */
  readonly onNavigateBack?: (() => void) | undefined;
  /** Something the operator has to know before reading the surface. */
  readonly noticeKey?: MessageKey | undefined;
  readonly className?: string | undefined;
  /** Optional extra tabs provided by the host application (e.g. AI Providers). */
  readonly extraTabs?: readonly SettingsExtraTab[] | undefined;
  /** Controlled search query when owned by a parent modal or shell. */
  readonly searchQuery?: string | undefined;
  /** Called whenever the search query changes. */
  readonly onSearchQueryChange?: ((query: string) => void) | undefined;
  /** Optional ref forwarded to the search input for keyboard shortcuts. */
  readonly searchInputRef?: RefObject<HTMLInputElement | null> | undefined;
  /** Initial/controlled automatic updates toggle state for AboutPanel. */
  readonly autoUpdatesEnabled?: boolean | undefined;
  /** Real updater check callback passed through to AboutPanel. */
  readonly onCheckUpdates?: AboutPanelProps['onCheckUpdates'];
  /** Real auto-update toggle callback passed through to AboutPanel. */
  readonly onToggleAutoUpdates?: AboutPanelProps['onToggleAutoUpdates'];
  /** Optional host-specific controls rendered below the theme picker inside the appearance tab. */
  readonly appearanceExtra?: ReactNode | undefined;
}

interface SettingsSearchEntry {
  readonly id: string;
  readonly tabId: string;
  readonly tabLabel: string;
  readonly icon: IconName;
  readonly title: string;
  readonly description: string;
  readonly keywords: string;
}

interface SettingsSearchGroup {
  readonly tabId: string;
  readonly tabLabel: string;
  readonly entries: readonly SettingsSearchEntry[];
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

function matchesAllTokens(haystack: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) {
    return true;
  }
  const normalized = haystack.toLowerCase();
  return tokens.every((token) => normalized.includes(token));
}

function highlightMatches(text: string, tokens: readonly string[]): ReactNode {
  if (!text || tokens.length === 0) {
    return text;
  }

  const lower = text.toLowerCase();
  const ranges: Array<{ start: number; end: number }> = [];

  for (const token of tokens) {
    if (!token) continue;
    let searchFrom = 0;
    while (searchFrom < lower.length) {
      const idx = lower.indexOf(token, searchFrom);
      if (idx === -1) break;
      ranges.push({ start: idx, end: idx + token.length });
      searchFrom = idx + token.length;
    }
  }

  if (ranges.length === 0) {
    return text;
  }

  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const range of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && range.start <= prev.end) {
      prev.end = Math.max(prev.end, range.end);
    } else {
      merged.push({ ...range });
    }
  }

  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (let i = 0; i < merged.length; i += 1) {
    const range = merged[i]!;
    if (range.start > cursor) {
      nodes.push(text.slice(cursor, range.start));
    }
    nodes.push(
      <mark key={`${range.start}-${range.end}-${i}`} className="zv-settings__search-highlight">
        {text.slice(range.start, range.end)}
      </mark>,
    );
    cursor = range.end;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

const EXTRA_TAB_KEYWORDS: Readonly<Record<string, string>> = {
  customize: 'plugins skills mcp connectors extensions marketplace tools',
  providers: 'ai providers api key model endpoint anthropic openai google ollama local',
  instructions: 'instructions system prompt memory rules agents context',
};

/**
 * Authentic desktop Settings surface for Zavorth.
 * Clean, flat layout inspired by Claude Code, macOS System Settings, and Hermes Desktop.
 */
export function SettingsView({
  host,
  activeTab,
  onTabChange,
  onNavigateBack,
  noticeKey,
  className,
  extraTabs,
  searchQuery: controlledSearchQuery,
  onSearchQueryChange,
  searchInputRef,
  autoUpdatesEnabled,
  onCheckUpdates,
  onToggleAutoUpdates,
  appearanceExtra,
}: SettingsViewProps): ReactElement {
  const t = useTranslator();
  const tr = useCallback(
    (key: string, fallback: string, values?: MessageValues): string => {
      const resolved = t(key as MessageKey, values);
      return resolved === key ? formatFallback(fallback, values) : resolved;
    },
    [t],
  );

  const [ownedTab, setOwnedTab] = useState<string>(activeTab ?? DEFAULT_SETTINGS_TAB);
  const [ownedSearchQuery, setOwnedSearchQuery] = useState<string>('');
  const localSearchInputRef = useRef<HTMLInputElement | null>(null);

  const currentTab = activeTab ?? ownedTab;
  const searchQuery = controlledSearchQuery ?? ownedSearchQuery;
  const trimmedQuery = searchQuery.trim();
  const queryTokens = useMemo(
    () =>
      trimmedQuery
        .toLowerCase()
        .split(/\s+/)
        .filter((token) => token.length > 0),
    [trimmedQuery],
  );
  const isSearching = queryTokens.length > 0;

  const setSearchInputNode = useCallback(
    (node: HTMLInputElement | null): void => {
      localSearchInputRef.current = node;
      if (searchInputRef) {
        searchInputRef.current = node;
      }
    },
    [searchInputRef],
  );

  const setSearchQuery = useCallback(
    (next: string): void => {
      if (controlledSearchQuery === undefined) {
        setOwnedSearchQuery(next);
      }
      onSearchQueryChange?.(next);
    },
    [controlledSearchQuery, onSearchQueryChange],
  );

  const clearSearch = useCallback((): void => {
    setSearchQuery('');
    localSearchInputRef.current?.focus();
  }, [setSearchQuery]);

  const selectTab = useCallback(
    (tab: string): void => {
      if (activeTab === undefined) {
        setOwnedTab(tab);
      }
      onTabChange?.(tab as SettingsTabId);
    },
    [activeTab, onTabChange],
  );

  const handleSelectSearchResult = useCallback(
    (tabId: string): void => {
      selectTab(tabId);
      setSearchQuery('');
    },
    [selectTab, setSearchQuery],
  );

  const handleRailTabClick = useCallback(
    (tabId: string): void => {
      selectTab(tabId);
      if (isSearching) {
        setSearchQuery('');
      }
    },
    [isSearching, selectTab, setSearchQuery],
  );

  const searchCatalog = useMemo<readonly SettingsSearchEntry[]>(() => {
    const generalLabel = t('settings.tab.general');
    const appearanceLabel = t('settings.tab.appearance');
    const aboutLabel = t('settings.tab.about');

    const entries: SettingsSearchEntry[] = [
      {
        id: 'general-language',
        tabId: 'general',
        tabLabel: generalLabel,
        icon: 'chrome.world',
        title: t('settings.general.languageTitle'),
        description: t('settings.general.languageDescription'),
        keywords: 'language locale region system translation',
      },
      {
        id: 'general-resume-session',
        tabId: 'general',
        tabLabel: generalLabel,
        icon: 'chrome.settings',
        title: t('settings.general.resumeSessionTitle'),
        description: t('settings.general.resumeSessionDescription'),
        keywords: 'startup behavior restore resume session workspaces tabs',
      },
      {
        id: 'general-inline-autocomplete',
        tabId: 'general',
        tabLabel: generalLabel,
        icon: 'chrome.settings',
        title: t('settings.general.inlineAutocompleteTitle'),
        description: t('settings.general.inlineAutocompleteDescription'),
        keywords: 'autocomplete suggestions composer inline code text editor',
      },
      {
        id: 'general-double-click-edit',
        tabId: 'general',
        tabLabel: generalLabel,
        icon: 'chrome.settings',
        title: t('settings.general.doubleClickEditTitle'),
        description: t('settings.general.doubleClickEditDescription'),
        keywords: 'double click double-click edit canvas headers paragraphs',
      },
      {
        id: 'appearance-mode',
        tabId: 'appearance',
        tabLabel: appearanceLabel,
        icon: 'chrome.palette',
        title: `${t('settings.appearance.themeTitle')} · ${t('settings.appearance.modeLabel')}`,
        description: t('settings.appearance.modeDescription'),
        keywords: 'theme mode dark light system brightness contrast color appearance',
      },
      {
        id: 'appearance-skin',
        tabId: 'appearance',
        tabLabel: appearanceLabel,
        icon: 'chrome.palette',
        title: t('settings.appearance.skinLabel'),
        description: t('settings.appearance.skinDescription'),
        keywords: 'palette skin colors theme appearance',
      },
      {
        id: 'appearance-custom-palette',
        tabId: 'appearance',
        tabLabel: appearanceLabel,
        icon: 'chrome.palette',
        title: t('settings.appearance.customPalette'),
        description: t('settings.appearance.customPaletteDescription'),
        keywords: 'custom palette background foreground accent colors',
      },
      ...(extraTabs ?? []).map<SettingsSearchEntry>((extra) => ({
        id: `extra-${extra.id}`,
        tabId: extra.id,
        tabLabel: extra.label,
        icon: extra.icon,
        title: extra.label,
        description: extra.description ?? extra.label,
        keywords: [extra.id, ...(extra.keywords ?? []), EXTRA_TAB_KEYWORDS[extra.id] ?? '']
          .filter(Boolean)
          .join(' '),
      })),
      {
        id: 'about-updates',
        tabId: 'about',
        tabLabel: aboutLabel,
        icon: 'chrome.info-circle',
        title: tr('settings.about.checkUpdatesTitle', 'Check for updates'),
        description: tr(
          'settings.about.checkUpdatesIdle',
          'Check whether a newer version is available to install.',
        ),
        keywords: 'application updates check version release notes',
      },
      {
        id: 'about-auto-updates',
        tabId: 'about',
        tabLabel: aboutLabel,
        icon: 'chrome.info-circle',
        title: tr('settings.about.autoUpdatesTitle', 'Automatic background updates'),
        description: tr(
          'settings.about.autoUpdatesDescription',
          'Check for updates automatically and prepare them in the background.',
        ),
        keywords: 'automatic background updates download',
      },
      {
        id: 'about-specifications',
        tabId: 'about',
        tabLabel: aboutLabel,
        icon: 'chrome.info-circle',
        title: tr('settings.about.specificationsTitle', 'System specifications'),
        description: `${t('settings.about.version')} · ${t('settings.about.platform')} · ${t('settings.about.architecture')}`,
        keywords: 'about version platform architecture electron license community github',
      },
    ];

    return entries;
  }, [extraTabs, t, tr]);

  const matchingEntries = useMemo(() => {
    if (!isSearching) {
      return [];
    }
    return searchCatalog.filter((entry) =>
      matchesAllTokens(
        `${entry.tabLabel} ${entry.title} ${entry.description} ${entry.keywords}`,
        queryTokens,
      ),
    );
  }, [isSearching, queryTokens, searchCatalog]);

  const groupedMatchingEntries = useMemo<readonly SettingsSearchGroup[]>(() => {
    if (matchingEntries.length === 0) {
      return [];
    }
    const groupsByTab = new Map<string, { tabLabel: string; entries: SettingsSearchEntry[] }>();
    for (const entry of matchingEntries) {
      const existing = groupsByTab.get(entry.tabId);
      if (existing) {
        existing.entries.push(entry);
      } else {
        groupsByTab.set(entry.tabId, {
          tabLabel: entry.tabLabel,
          entries: [entry],
        });
      }
    }
    return Array.from(groupsByTab.entries()).map(([tabId, group]) => ({
      tabId,
      tabLabel: group.tabLabel,
      entries: group.entries,
    }));
  }, [matchingEntries]);

  const matchingTabIds = useMemo(() => {
    const ids = new Set<string>();
    if (!isSearching) {
      for (const tab of SETTINGS_TABS) ids.add(tab.id);
      if (extraTabs) {
        for (const extra of extraTabs) ids.add(extra.id);
      }
      return ids;
    }

    for (const entry of matchingEntries) {
      ids.add(entry.tabId);
    }
    for (const tab of SETTINGS_TABS) {
      if (matchesAllTokens(`${t(tab.labelKey)} ${tab.id}`, queryTokens)) {
        ids.add(tab.id);
      }
    }
    if (extraTabs) {
      for (const extra of extraTabs) {
        if (matchesAllTokens(`${extra.label} ${extra.id}`, queryTokens)) {
          ids.add(extra.id);
        }
      }
    }
    return ids;
  }, [extraTabs, isSearching, matchingEntries, queryTokens, t]);

  const handleContainerKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      event.stopPropagation();
      localSearchInputRef.current?.focus();
      localSearchInputRef.current?.select();
    }
  };

  const primaryTabs = SETTINGS_TABS.filter(
    (tab) => tab.id !== 'about' && matchingTabIds.has(tab.id),
  );
  const visibleExtraTabs = extraTabs?.filter((extra) => matchingTabIds.has(extra.id)) ?? [];
  const aboutTabs = SETTINGS_TABS.filter(
    (tab) => tab.id === 'about' && matchingTabIds.has(tab.id),
  );
  const hasVisibleTabs =
    primaryTabs.length > 0 || visibleExtraTabs.length > 0 || aboutTabs.length > 0;

  const handleSearchInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter' && isSearching) {
      const firstTab =
        matchingEntries[0]?.tabId ??
        primaryTabs[0]?.id ??
        visibleExtraTabs[0]?.id ??
        aboutTabs[0]?.id;
      if (firstTab) {
        event.preventDefault();
        event.stopPropagation();
        handleSelectSearchResult(firstTab);
      }
      return;
    }
    if (event.key === 'Escape' && searchQuery.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      setSearchQuery('');
    }
  };

  return (
    <div className={cx('zv-settings', className)} onKeyDown={handleContainerKeyDown}>
      {/* Left Navigation Rail */}
      <nav className="zv-settings__nav" aria-label={t('settings.title')}>
        <div className="zv-settings__nav-header">
          <div className="zv-settings__nav-heading">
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
            <h1 className="zv-settings__title">{t('settings.title') || 'Settings'}</h1>
          </div>

          <div className="zv-settings__search-wrap">
            <Icon name="chrome.search" size={13} className="zv-settings__search-icon" />
            <input
              ref={setSearchInputNode}
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={handleSearchInputKeyDown}
              placeholder={t('settings.search.placeholder')}
              className="zv-settings__search-input"
              spellCheck={false}
              aria-label={t('settings.search.placeholder')}
              data-testid="settings-search-input"
            />
            {searchQuery.length > 0 ? (
              <button
                type="button"
                className="zv-settings__search-clear"
                onClick={clearSearch}
                aria-label={t('action.clearSearch')}
                title={t('action.clearSearch')}
                data-testid="settings-search-clear"
              >
                <Icon name="chrome.x" size={12} />
              </button>
            ) : null}
          </div>
        </div>

        <ul className="zv-settings__tabs">
          {primaryTabs.map((tab) => (
            <li
              key={tab.id}
              className={cx('zv-settings__tab-entry', tab.gapBefore && 'is-separated')}
            >
              <button
                type="button"
                className={cx('zv-settings__tab', !isSearching && currentTab === tab.id && 'is-active')}
                aria-current={!isSearching && currentTab === tab.id ? 'page' : undefined}
                onClick={() => handleRailTabClick(tab.id)}
                data-testid={`settings-tab-${tab.id}`}
              >
                <Icon name={tab.icon} size={15} className="zv-settings__tab-icon" />
                <span className="zv-settings__tab-label">
                  {isSearching ? highlightMatches(t(tab.labelKey), queryTokens) : t(tab.labelKey)}
                </span>
              </button>
            </li>
          ))}

          {visibleExtraTabs.map((extra) => (
            <li
              key={extra.id}
              className={cx('zv-settings__tab-entry', extra.gapBefore && 'is-separated')}
            >
              <button
                type="button"
                className={cx('zv-settings__tab', !isSearching && currentTab === extra.id && 'is-active')}
                aria-current={!isSearching && currentTab === extra.id ? 'page' : undefined}
                onClick={() => handleRailTabClick(extra.id)}
                data-testid={`settings-tab-${extra.id}`}
              >
                <Icon name={extra.icon} size={15} className="zv-settings__tab-icon" />
                <span className="zv-settings__tab-label">
                  {isSearching ? highlightMatches(extra.label, queryTokens) : extra.label}
                </span>
              </button>
            </li>
          ))}

          {aboutTabs.map((tab) => (
            <li
              key={tab.id}
              className={cx('zv-settings__tab-entry', tab.gapBefore && 'is-separated')}
            >
              <button
                type="button"
                className={cx('zv-settings__tab', !isSearching && currentTab === tab.id && 'is-active')}
                aria-current={!isSearching && currentTab === tab.id ? 'page' : undefined}
                onClick={() => handleRailTabClick(tab.id)}
                data-testid={`settings-tab-${tab.id}`}
              >
                <Icon name={tab.icon} size={15} className="zv-settings__tab-icon" />
                <span className="zv-settings__tab-label">
                  {isSearching ? highlightMatches(t(tab.labelKey), queryTokens) : t(tab.labelKey)}
                </span>
              </button>
            </li>
          ))}

          {isSearching && !hasVisibleTabs ? (
            <li
              className="zv-settings__empty zv-settings__empty-search"
              role="status"
              data-testid="settings-empty-search"
            >
              {tr('settings.search.emptyTabs', 'No matching sections')}
            </li>
          ) : null}
        </ul>

        {/* Connection and version status */}
        <div className="zv-settings__nav-footer">
          <div className="zv-settings__gateway-status">
            <span className="zv-settings__gateway-dot" />
            <span className="zv-settings__gateway-label">
              {host.gateway
                ? t(host.gateway.connected ? 'settings.gateway.connected' : 'settings.gateway.disconnected')
                : t('settings.gateway.unavailable')}
            </span>
            {host.gateway?.url ? (
              <span className="zv-settings__gateway-port"> · {host.gateway.url}</span>
            ) : null}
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

        {isSearching ? (
          <section
            className="zv-settings__search-results"
            aria-label={tr('settings.search.resultsLabel', 'Matching settings')}
            data-testid="settings-search-results"
          >
            <div className="zv-settings__panel-header zv-settings__search-results-header">
              <div className="zv-settings__search-results-heading">
                <h2 className="zv-settings__panel-title">
                  {tr('settings.search.resultsLabel', 'Matching settings')}
                </h2>
                <span className="zv-settings__search-results-count">
                  {tr('settings.search.resultsCount', '{count} matching settings', {
                    count: matchingEntries.length,
                  })}
                </span>
              </div>
              <button
                type="button"
                className="zv-settings__search-reset-link"
                onClick={clearSearch}
              >
                {t('action.clearSearch')}
              </button>
            </div>

            {groupedMatchingEntries.length > 0 ? (
              <div className="zv-settings__search-groups">
                {groupedMatchingEntries.map((group) => (
                  <div
                    key={group.tabId}
                    className="zv-settings__search-group"
                    data-testid={`settings-search-group-${group.tabId}`}
                  >
                    <div className="zv-settings__search-group-header">
                      <span className="zv-settings__search-group-title">{group.tabLabel}</span>
                      <span className="zv-settings__search-group-section">{group.tabLabel}</span>
                    </div>

                    <div className="zv-settings__search-results-list" role="list">
                      {group.entries.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          role="listitem"
                          className={cx(
                            'zv-settings__search-result-btn',
                            currentTab === entry.tabId && 'is-current-tab',
                          )}
                          onClick={() => handleSelectSearchResult(entry.tabId)}
                          data-testid={`settings-search-result-${entry.id}`}
                        >
                          <Icon name={entry.icon} size={14} className="zv-settings__search-result-icon" />
                          <span className="zv-settings__search-result-text">
                            <span className="zv-settings__search-result-title">
                              {highlightMatches(entry.title, queryTokens)}
                            </span>
                            <span className="zv-settings__search-result-desc">
                              {highlightMatches(entry.description, queryTokens)}
                            </span>
                          </span>
                          <span className="zv-settings__search-result-badge">{entry.tabLabel}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="zv-settings__search-empty" role="status">
                <p className="zv-settings__search-empty-text">
                  {tr('settings.search.empty', 'No settings match "{query}".', {
                    query: trimmedQuery,
                  })}
                </p>
              </div>
            )}
          </section>
        ) : (
          <div className="zv-settings__panel-host">
            {currentTab === 'general' ? <GeneralPanel host={host} /> : null}
            {currentTab === 'appearance' ? (
              <>
                <AppearancePanel />
                {appearanceExtra ? (
                  <div className="zv-settings__panel mt-8 pt-8 border-t border-zv-line-subtle">
                    {appearanceExtra}
                  </div>
                ) : null}
              </>
            ) : null}
            {currentTab === 'about' ? (
              <AboutPanel
                host={host}
                autoUpdatesEnabled={autoUpdatesEnabled}
                onCheckUpdates={onCheckUpdates}
                onToggleAutoUpdates={onToggleAutoUpdates}
              />
            ) : null}
            {extraTabs?.find((extra) => extra.id === currentTab)?.render()}
          </div>
        )}
      </main>
    </div>
  );
}
