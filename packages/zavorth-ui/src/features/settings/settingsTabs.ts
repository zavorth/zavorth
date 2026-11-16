import type { SettingsTabDefinition, SettingsTabId } from './types';

/**
 * The settings tabs the new desktop can honestly offer.
 *
 * The registry is the single list of what exists. A tab is here because the
 * product can act on it, not because the legacy had it: the sections of the
 * legacy settings that depend on a capability the new desktop does not have
 * yet are not announced and then left empty. They arrive with their
 * capability.
 */
export const SETTINGS_TABS: readonly SettingsTabDefinition[] = [
  { id: 'general', labelKey: 'settings.tab.general', icon: 'chrome.settings' },
  { id: 'appearance', labelKey: 'settings.tab.appearance', icon: 'chrome.palette' },
  { id: 'about', labelKey: 'settings.tab.about', icon: 'chrome.info-circle', gapBefore: true },
];

/** The tab the surface opens on when nothing asks for another one. */
export const DEFAULT_SETTINGS_TAB: SettingsTabId = 'general';

/** Reports whether a string names a tab that exists. */
export function isSettingsTabId(value: unknown, extraTabIds?: readonly string[]): value is SettingsTabId {
  if (typeof value !== 'string') return false;
  return (
    SETTINGS_TABS.some((tab) => tab.id === value) ||
    value === 'providers' ||
    (extraTabIds ? extraTabIds.includes(value) : false)
  );
}

/**
 * Reads a tab out of a link.
 *
 * The parser is forgiving about the case and the surrounding blanks, and
 * strict about the name: an unknown tab is not a tab, it is a broken link,
 * and the caller falls back to the default instead of rendering nothing.
 */
export function parseSettingsTab(
  value: string | null | undefined,
  extraTabIds?: readonly string[],
): SettingsTabId | null {
  if (typeof value !== 'string') return null;

  const normalized = value.trim().toLowerCase();
  return isSettingsTabId(normalized, extraTabIds) ? normalized : null;
}
