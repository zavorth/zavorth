import { atom } from 'nanostores';
import {
  DEFAULT_SETTINGS_TAB,
  parseSettingsTab,
  type MessageKey,
  type SettingsSystemInfoStatus,
  type SettingsTabId,
} from '@zavorth/ui';

import { desktopBridge } from '../bridge/DesktopBridge';
import { closeSurface, openSurface } from '../shell/SurfaceBus';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import type { SystemInfo } from '../../../electron/bridge/IpcContracts.js';

export type DesktopSettingsTabId =
  | SettingsTabId
  | 'providers'
  | 'instructions'
  | 'gateway'
  | 'sessions'
  | 'connections';

export const DESKTOP_SETTINGS_TABS: readonly DesktopSettingsTabId[] = [
  'general',
  'appearance',
  'providers',
  'instructions',
  'about',
];

export type CredentialSubView = 'all' | 'settings' | 'tools';

export const credentialSubViewStore = atom<CredentialSubView>('all');

export function setCredentialSubView(view: CredentialSubView): void {
  credentialSubViewStore.set(view);
}

export const activeProfileIdStore = atom<string>('default');

export function setActiveProfileId(profileId: string): void {
  const normalized = profileId.trim() || 'default';
  activeProfileIdStore.set(normalized);
}

export const settingsMcpServerSelectionStore = atom<string | null>(null);
export const settingsPluginSelectionStore = atom<string | null>(null);

/** The settings tab on screen. */
export const settingsTabStore = atom<DesktopSettingsTabId>(DEFAULT_SETTINGS_TAB);

/** What the host knows about the machine, when it has answered. */
export const systemInfoStore = atom<SystemInfo | null>(null);

/** How far the host got while reading the facts of the machine. */
export const systemInfoStatusStore = atom<SettingsSystemInfoStatus>('loading');

/** Something the operator has to know, named by a catalogue key. */
export const settingsNoticeStore = atom<MessageKey | null>(null);

export function parseDesktopSettingsTab(value: string | null | undefined): DesktopSettingsTabId | null {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'providers') return 'providers';
  if (normalized === 'instructions') return 'instructions';
  if (normalized === 'gateway') return 'gateway';
  if (normalized === 'sessions') return 'sessions';
  if (normalized === 'connections') return 'connections';
  return parseSettingsTab(value);
}

export interface SettingsLinkTarget {
  readonly requested: boolean;
  readonly tab: DesktopSettingsTabId | null;
}

export function readSettingsTargetFromLocation(): SettingsLinkTarget {
  if (typeof window === 'undefined') return { requested: false, tab: null };

  const search = new URLSearchParams(window.location.search);
  const raw = search.get('tab');
  if (raw === null || raw.trim() === '') return { requested: false, tab: null };

  return { requested: true, tab: parseDesktopSettingsTab(raw) };
}

function writeSettingsTabToLocation(tab: DesktopSettingsTabId): void {
  if (typeof window === 'undefined') return;

  const search = new URLSearchParams(window.location.search);
  search.set('tab', tab);

  replaceLocation(search.toString());
}

function clearSettingsTabFromLocation(): void {
  if (typeof window === 'undefined') return;

  const search = new URLSearchParams(window.location.search);
  if (!search.has('tab')) return;

  search.delete('tab');
  replaceLocation(search.toString());
}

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

export function setSettingsTab(tab: DesktopSettingsTabId): void {
  settingsTabStore.set(tab);
  settingsNoticeStore.set(null);
  writeSettingsTabToLocation(tab);
}

export function openSettings(tab?: DesktopSettingsTabId): void {
  const target = tab ?? readSettingsTargetFromLocation().tab ?? settingsTabStore.get();
  settingsTabStore.set(target);
  settingsNoticeStore.set(null);
  writeSettingsTabToLocation(target);
  openSurface('settings');
}

export function openSettingsFromLink(): void {
  const target = readSettingsTargetFromLocation();
  if (!target.requested) return;

  if (target.tab !== null) {
    openSettings(target.tab);
    return;
  }

  settingsTabStore.set('general');
  settingsNoticeStore.set('settings.notice.unknownTab');
  openSurface('settings');
}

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
    if (!desktopBridge.isElectron) {
      const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
      const platformName = userAgent.includes('Win')
        ? 'Windows'
        : userAgent.includes('Mac')
        ? 'macOS'
        : userAgent.includes('Linux')
        ? 'Linux'
        : 'Other';

      systemInfoStore.set({
        appVersion: '2.0.0',
        platform: platformName,
        architecture: '64-bit',
        electronVersion: 'Web Preview',
      });
      systemInfoStatusStore.set('ready');
      return;
    }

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
