import { atom } from 'nanostores';
import {
  DEFAULT_SETTINGS_TAB,
  parseSettingsTab,
  type MessageKey,
  type SettingsSystemInfoStatus,
  type SettingsTabId,
} from '@zavorth/ui';

import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { closeSurface, openSurface } from '@/core/shell/SurfaceBus';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import type { SystemInfo } from '../../../electron/bridge/IpcContracts.js';

/**
 * The settings of the desktop.
 *
 * The surface itself belongs to the design system; this bus owns the two
 * things the design system cannot know: which tab the operator is on, and
 * what the machine is. The tab travels in the address bar, so a link to the
 * settings opens the settings on the same tab the sender meant.
 */

/** The settings tab on screen. */
export const settingsTabStore = atom<SettingsTabId>(DEFAULT_SETTINGS_TAB);

/** What the host knows about the machine, when it has answered. */
export const systemInfoStore = atom<SystemInfo | null>(null);

/** How far the host got while reading the facts of the machine. */
export const systemInfoStatusStore = atom<SettingsSystemInfoStatus>('loading');

/** Something the operator has to know, named by a catalogue key. */
export const settingsNoticeStore = atom<MessageKey | null>(null);

/**
 * What the address bar asks the settings to open.
 *
 * A link that names no tab is not a request for the settings; a link that
 * names a tab that does not exist is a request the product cannot honour, and
 * the two are not the same thing.
 */
export interface SettingsLinkTarget {
  /** Whether the link names a settings tab at all. */
  readonly requested: boolean;
  /** The tab the link names, when it names one that exists. */
  readonly tab: SettingsTabId | null;
}

/**
 * Reads what the address bar asks for.
 *
 * A blank parameter names no tab, so it is not a request at all: the operator
 * who lands on `?tab=` expects the settings, not an alarm about a section
 * that was never named.
 *
 * @returns The target the link names.
 */
export function readSettingsTargetFromLocation(): SettingsLinkTarget {
  if (typeof window === 'undefined') return { requested: false, tab: null };

  const search = new URLSearchParams(window.location.search);
  const raw = search.get('tab');
  if (raw === null || raw.trim() === '') return { requested: false, tab: null };

  return { requested: true, tab: parseSettingsTab(raw) };
}

/**
 * Writes the tab into the address bar.
 *
 * The history entry is replaced rather than pushed: the tab is part of where
 * the operator is, not a step they can walk back through.
 */
function writeSettingsTabToLocation(tab: SettingsTabId): void {
  if (typeof window === 'undefined') return;

  const search = new URLSearchParams(window.location.search);
  search.set('tab', tab);

  replaceLocation(search.toString());
}

/**
 * Forgets the tab in the address bar.
 *
 * The link describes where the operator is. When the settings is closed, the
 * link stops naming it, so a reload lands on the workspace.
 */
function clearSettingsTabFromLocation(): void {
  if (typeof window === 'undefined') return;

  const search = new URLSearchParams(window.location.search);
  if (!search.has('tab')) return;

  search.delete('tab');
  replaceLocation(search.toString());
}

/**
 * Replaces the query of the current document.
 *
 * A relative query keeps the path and the origin untouched, which is what
 * makes this work in a window served from a file as well as in one served
 * from a dev server.
 */
function replaceLocation(query: string): void {
  try {
    window.history.replaceState(
      null,
      '',
      query ? `?${query}` : `${window.location.pathname}${window.location.hash}`,
    );
  } catch (error) {
    console.warn('[SettingsBus] The settings tab could not be written to the address bar:', error);
  }
}

/**
 * Changes the tab on screen and keeps the link in step.
 *
 * @param tab - The tab to show.
 */
export function setSettingsTab(tab: SettingsTabId): void {
  settingsTabStore.set(tab);
  settingsNoticeStore.set(null);
  writeSettingsTabToLocation(tab);
}

/**
 * Opens the settings.
 *
 * A link that names a tab wins over the tab that was open before, because the
 * link is the more specific statement of what the operator asked for.
 *
 * @param tab - The tab to open on, when the caller knows it.
 */
export function openSettings(tab?: SettingsTabId): void {
  const target = tab ?? readSettingsTargetFromLocation().tab ?? settingsTabStore.get();
  settingsTabStore.set(target);
  settingsNoticeStore.set(null);
  writeSettingsTabToLocation(target);
  openSurface('settings');
}

/**
 * Opens the settings when the link names a tab.
 *
 * A link that names no tab leaves the operator where they were. A link that
 * names a tab that does not exist still opens the settings, on the default
 * tab, and says that the section asked for is not there: a broken link must
 * not look like a broken product.
 *
 * The broken link is left in the address bar. Rewriting it would erase the
 * very fact the notice is about — and the notice would disappear on the
 * second reading of the same link.
 */
export function openSettingsFromLink(): void {
  const target = readSettingsTargetFromLocation();
  if (!target.requested) return;

  if (target.tab !== null) {
    openSettings(target.tab);
    return;
  }

  settingsTabStore.set(DEFAULT_SETTINGS_TAB);
  settingsNoticeStore.set('settings.notice.unknownTab');
  openSurface('settings');
}

/**
 * Closes the settings and forgets the tab.
 *
 * The link stops naming the settings, so a reload lands on the workspace
 * instead of on the surface the operator already left.
 */
export function closeSettings(): void {
  clearSettingsTabFromLocation();
  settingsNoticeStore.set(null);
  closeSurface();
}

/**
 * Reads what the host knows about the machine.
 *
 * The four states are kept apart: a bridge that answers, a bridge that
 * cannot answer because there is none, and a bridge that failed are three
 * different facts, and the surface says each of them in its own words.
 */
export async function loadSystemInfo(): Promise<void> {
  systemInfoStatusStore.set('loading');

  try {
    const info = await desktopBridge.sendIpc<SystemInfo | null>(IPC_CHANNELS.SYSTEM_GET_INFO);
    if (!info) {
      systemInfoStore.set(null);
      systemInfoStatusStore.set('unavailable');
      return;
    }

    systemInfoStore.set(info);
    systemInfoStatusStore.set('ready');
  } catch (error) {
    console.error('[SettingsBus] Failed to read the system information:', error);
    systemInfoStore.set(null);
    systemInfoStatusStore.set('error');
  }
}
