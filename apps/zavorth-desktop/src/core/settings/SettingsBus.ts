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

export * from './ScopedSettingsStore';

export type DesktopSettingsTabId =
  | SettingsTabId
  | 'providers'
  | 'shortcuts'
  | 'haptics';

export const DESKTOP_SETTINGS_TABS: readonly DesktopSettingsTabId[] = [
  'general',
  'appearance',
  'providers',
  'shortcuts',
  'haptics',
  'about',
];

export interface SettingsPanelSearchMeta {
  readonly id: DesktopSettingsTabId;
  readonly title: string;
  readonly description: string;
  readonly keywords: readonly string[];
}

export const SETTINGS_PANELS_METADATA: readonly SettingsPanelSearchMeta[] = [
  {
    id: 'general',
    title: 'General',
    description: 'Language, localization, startup session recovery, and editor behavior.',
    keywords: [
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
      'edit',
    ],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    description: 'Visual theme, color palettes, dark and light mode, contrast, and typography.',
    keywords: [
      'theme',
      'appearance',
      'palette',
      'dark',
      'light',
      'mode',
      'color',
      'skin',
      'brightness',
      'contrast',
    ],
  },
  {
    id: 'providers',
    title: 'AI Providers',
    description: 'Manage endpoints, API keys, and models for reasoning (Anthropic, OpenAI, Ollama, DeepSeek).',
    keywords: [
      'providers',
      'ai',
      'model',
      'models',
      'llm',
      'api',
      'key',
      'secret',
      'endpoint',
      'openai',
      'anthropic',
      'ollama',
      'deepseek',
      'gemini',
      'groq',
      'custom',
    ],
  },
  {
    id: 'shortcuts',
    title: 'Shortcuts',
    description: 'Keyboard shortcuts, command bindings, hotkey customization, and conflict resolution.',
    keywords: [
      'shortcuts',
      'keyboard',
      'keybinds',
      'hotkeys',
      'combos',
      'actions',
      'commands',
      'rebind',
      'record',
    ],
  },
  {
    id: 'haptics',
    title: 'Haptics & Audio',
    description: 'Sensory feedback, audio micro-ticks, physical vibration, and tactile feedback.',
    keywords: [
      'haptics',
      'sound',
      'audio',
      'vibrate',
      'vibration',
      'tick',
      'feedback',
      'sensory',
      'mute',
      'volume',
      'pulse',
    ],
  },
  {
    id: 'about',
    title: 'About',
    description: 'Application version, host platform, system architecture, and updates.',
    keywords: [
      'about',
      'version',
      'system',
      'platform',
      'architecture',
      'electron',
      'license',
      'updates',
      'github',
    ],
  },
];

/** Search query for filtering settings panels */
export const settingsSearchQueryStore = atom<string>('');

export function setSettingsSearchQuery(query: string): void {
  settingsSearchQueryStore.set(query);
}

/** Filters desktop settings panels by search query across title, description, and keywords */
export function searchDesktopSettingsPanels(query: string): readonly SettingsPanelSearchMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return SETTINGS_PANELS_METADATA;
  }
  return SETTINGS_PANELS_METADATA.filter(
    (panel) =>
      panel.id.toLowerCase().includes(q) ||
      panel.title.toLowerCase().includes(q) ||
      panel.description.toLowerCase().includes(q) ||
      panel.keywords.some((k) => k.toLowerCase().includes(q)),
  );
}

/** The settings tab on screen. */
export const settingsTabStore = atom<DesktopSettingsTabId>(DEFAULT_SETTINGS_TAB);

/** What the host knows about the machine, when it has answered. */
export const systemInfoStore = atom<SystemInfo | null>(null);

/** How far the host got while reading the facts of the machine. */
export const systemInfoStatusStore = atom<SettingsSystemInfoStatus>('loading');

/** Something the operator has to know, named by a catalogue key. */
export const settingsNoticeStore = atom<MessageKey | null>(null);

export function parseDesktopSettingsTab(
  value: string | null | undefined,
): DesktopSettingsTabId | null {
  if (value === 'providers') return 'providers';
  if (value === 'shortcuts') return 'shortcuts';
  if (value === 'haptics') return 'haptics';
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
