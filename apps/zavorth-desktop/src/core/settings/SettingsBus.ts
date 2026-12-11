import { atom } from 'nanostores';
import {
  createDefaultTranslator,
  DEFAULT_SETTINGS_TAB,
  parseSettingsTab,
  type MessageKey,
  type SettingsSystemInfoStatus,
  type SettingsTabId,
  type Translator,
} from '@zavorth/ui';

import { desktopBridge } from '../bridge/DesktopBridge';
import { rendererLogger } from '../logging/rendererLogger.js';
import { activeSurfaceStore, closeSurface, openSurface } from '../shell/SurfaceBus';
import { IPC_CHANNELS } from '../../../electron/bridge/IpcContracts.js';
import type { SystemInfo } from '../../../electron/bridge/IpcContracts.js';

export * from './ScopedSettingsStore';

export type DesktopSettingsTabId =
  | SettingsTabId
  | 'providers'
  | 'instructions'
  | 'shortcuts'
  | 'haptics'
  | 'model'
  | 'chat'
  | 'workspace'
  | 'safety'
  | 'browser'
  | 'memory'
  | 'voice'
  | 'notifications'
  | 'sessions'
  | 'grants'
  | 'vault'
  | 'value-hub'
  | 'gateway'
  | 'endpoints'
  | 'local-models'
  | 'execution'
  | 'usage'
  | 'artifacts'
  | 'toolset'
  | 'connections'
  | 'machines'
  | 'pet'
  | 'plugins'
  | 'computer-use'
  | 'terminal-backend'
  /** The Models & Providers group. */
  | 'models'
  /** The Connections group. */
  | 'connections-group'
  /** The Privacy & Security group. */
  | 'privacy'
  /** The Advanced group. */
  | 'advanced';

export const DESKTOP_SETTINGS_TABS: readonly DesktopSettingsTabId[] = [
  'general',
  'appearance',
  'model',
  'chat',
  'workspace',
  'safety',
  'browser',
  'memory',
  'voice',
  'notifications',
  'sessions',
  'providers',
  'instructions',
  'grants',
  'vault',
  'value-hub',
  'shortcuts',
  'haptics',
  'gateway',
  'endpoints',
  'local-models',
  'execution',
  'usage',
  'artifacts',
  'toolset',
  'connections',
  'machines',
  'pet',
  'plugins',
  'computer-use',
  'terminal-backend',
  'models',
  'connections-group',
  'privacy',
  'advanced',
  'about',
];

export interface SettingsPanelSearchMeta {
  readonly id: DesktopSettingsTabId;
  readonly titleKey: MessageKey;
  readonly searchText: string;
  readonly keywords: readonly string[];
}

export const SETTINGS_PANELS_METADATA: readonly SettingsPanelSearchMeta[] = [
  {
    id: 'general',
    titleKey: 'settings.tab.general',
    searchText: 'Language, localization, startup session recovery, and editor behavior.',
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
    titleKey: 'settings.tab.appearance',
    searchText: 'Visual theme, color palettes, dark and light mode, contrast, and typography.',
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
    titleKey: 'settings.tab.providers',
    searchText: 'Manage endpoints, API keys, and models for reasoning (Anthropic, OpenAI, Ollama, DeepSeek).',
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
    id: 'instructions',
    titleKey: 'instructions.tabTitle',
    searchText: 'System instructions, custom prompts, and compiled workspace rules.',
    keywords: ['instructions', 'prompt', 'system', 'rules', 'guidelines'],
  },
  {
    id: 'shortcuts',
    titleKey: 'settings.tab.shortcuts',
    searchText: 'Keyboard shortcuts, command bindings, hotkey customization, and conflict resolution.',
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
    titleKey: 'settings.haptics.title',
    searchText: 'Sensory feedback, audio micro-ticks, physical vibration, and tactile feedback.',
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
    titleKey: 'settings.tab.about',
    searchText: 'Application version, host platform, system architecture, and updates.',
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
  { id: 'model', titleKey: 'settings.panel.model.title', searchText: 'Active model selection, context length, and fallbacks.', keywords: ['model', 'context', 'fallback'] },
  { id: 'chat', titleKey: 'settings.panel.chat.title', searchText: 'Reasoning display and default effort level.', keywords: ['chat', 'reasoning', 'effort'] },
  { id: 'workspace', titleKey: 'settings.panel.workspace.title', searchText: 'Repository scanning and file read limits.', keywords: ['workspace', 'repo', 'files'] },
  { id: 'safety', titleKey: 'settings.panel.safety.title', searchText: 'Command approval mode, redaction, and checkpoints.', keywords: ['safety', 'approval', 'security', 'checkpoints'] },
  { id: 'browser', titleKey: 'settings.panel.browser.title', searchText: 'Browser profile and private URL rules.', keywords: ['browser', 'localhost', 'private'] },
  { id: 'memory', titleKey: 'settings.panel.memory.title', searchText: 'Long-term memory and context compaction.', keywords: ['memory', 'compaction', 'compression'] },
  { id: 'voice', titleKey: 'settings.panel.voice.title', searchText: 'Speech-to-text and auto TTS.', keywords: ['voice', 'stt', 'tts', 'wake'] },
  { id: 'notifications', titleKey: 'settings.panel.notifications.title', searchText: 'Turn completion and approval alerts.', keywords: ['notifications', 'alerts'] },
  { id: 'sessions', titleKey: 'settings.panel.sessions.title', searchText: 'Transcript auto-save and retention days.', keywords: ['sessions', 'history', 'retention'] },
  { id: 'vault', titleKey: 'vault.tabTitle', searchText: 'Encrypted OS credential storage via safeStorage.', keywords: ['vault', 'secrets', 'credentials', 'keys'] },
  { id: 'value-hub', titleKey: 'settings.valueHub.tabTitle', searchText: 'Spending limits, payment methods and virtual cards.', keywords: ['value-hub', 'pix', 'card', 'payments', 'spending', 'limits'] },
  { id: 'gateway', titleKey: 'settings.panel.gateway.title', searchText: 'Control WebSocket URL and reconnect policy.', keywords: ['gateway', 'websocket', 'connection'] },
  { id: 'endpoints', titleKey: 'settings.panel.endpoints.title', searchText: 'Custom API base URLs and proxy settings.', keywords: ['endpoints', 'base url', 'proxy'] },
  { id: 'local-models', titleKey: 'settings.panel.local-models.title', searchText: 'Local inference runtime endpoints.', keywords: ['local', 'ollama', 'llama'] },
  { id: 'execution', titleKey: 'settings.panel.execution.title', searchText: 'Isolation mode and persistent shell.', keywords: ['execution', 'sandbox', 'docker', 'shell'] },
  { id: 'usage', titleKey: 'settings.panel.usage.title', searchText: 'Session token telemetry and cost alert threshold.', keywords: ['usage', 'tokens', 'cost', 'activity'] },
  { id: 'artifacts', titleKey: 'blocoC.artifacts.title', searchText: 'Artifacts library, generated files, images, and session deliverables.', keywords: ['artifacts', 'library', 'files', 'images', 'links'] },
  { id: 'toolset', titleKey: 'settings.panel.toolset.title', searchText: 'Tool execution policies, auto-approval, and schema limits.', keywords: ['toolset', 'tools', 'mcp', 'permissions'] },
  { id: 'connections', titleKey: 'settings.panel.connections.title', searchText: 'External webhooks, channels, and registered gateway endpoints.', keywords: ['connections', 'webhooks', 'registry', 'channels'] },
  { id: 'pet', titleKey: 'settings.panel.pet.title', searchText: 'Sentinel companion visibility, mood, and greeting.', keywords: ['pet', 'companion', 'mascot', 'sentinel'] },
  { id: 'plugins', titleKey: 'settings.panel.plugins.title', searchText: 'Installed plugins, trust status, and extension runtime.', keywords: ['plugins', 'extensions', 'install', 'marketplace'] },
  { id: 'computer-use', titleKey: 'settings.panel.computer-use.title', searchText: 'Desktop GUI automation and screen control permissions.', keywords: ['computer use', 'gui', 'automation', 'screen'] },
  { id: 'terminal-backend', titleKey: 'settings.panel.terminal-backend.title', searchText: 'Interactive PTY shell backend and encoding.', keywords: ['terminal', 'pty', 'shell', 'backend'] },
  {
    id: 'models',
    titleKey: 'settings.tab.providers',
    searchText: 'Models, providers, endpoints, local runtimes, usage and cost.',
    keywords: ['models', 'providers', 'usage', 'cost', 'endpoints', 'local', 'ollama'],
  },
  {
    id: 'connections-group',
    titleKey: 'settings.panel.connections.title',
    searchText: 'Channels, gateway, voice, browser, notifications and companion.',
    keywords: ['connections', 'channels', 'gateway', 'voice', 'browser', 'notifications'],
  },
  {
    id: 'privacy',
    titleKey: 'settings.panel.safety.title',
    searchText: 'Safety, vault, memory, retention, permissions and computer use.',
    keywords: ['privacy', 'security', 'safety', 'vault', 'memory', 'permissions'],
  },
  {
    id: 'grants',
    titleKey: 'settings.panel.safety.title',
    searchText: 'Standing grants, scoped permissions, autonomous approvals and revocations.',
    keywords: ['grants', 'permissions', 'standing', 'approval', 'autonomous'],
  },
  {
    id: 'machines',
    titleKey: 'settings.machines.tabTitle',
    searchText: 'Remote machines, VPS gateways, SSH nodes, and cloud sandbox worker pools.',
    keywords: ['machines', 'nodes', 'vps', 'ssh', 'remote', 'workers'],
  },
  {
    id: 'advanced',
    titleKey: 'settings.panel.advanced.title',
    searchText: 'Advanced panels, instructions, workspace, artifacts, shortcuts and logs.',
    keywords: ['advanced', 'instructions', 'logs', 'terminal', 'plugins', 'experimental'],
  },
];

/** Search query for filtering settings panels */
export const settingsSearchQueryStore = atom<string>('');

export function setSettingsSearchQuery(query: string): void {
  settingsSearchQueryStore.set(query);
}

/** Filters panel IDs, localized titles, and the English search index. */
export function searchDesktopSettingsPanels(
  query: string,
  translate: Translator = createDefaultTranslator(),
): readonly SettingsPanelSearchMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return SETTINGS_PANELS_METADATA;
  }
  return SETTINGS_PANELS_METADATA.filter(
    (panel) =>
      panel.id.toLowerCase().includes(q) ||
      translate(panel.titleKey).toLowerCase().includes(q) ||
      panel.searchText.toLowerCase().includes(q) ||
      panel.keywords.some((keyword) => keyword.toLowerCase().includes(q)),
  );
}

/** The settings tab on screen. */
export const settingsTabStore = atom<DesktopSettingsTabId>(DEFAULT_SETTINGS_TAB);

export type ProviderSubView = 'accounts' | 'keys' | 'custom-endpoints' | 'local' | 'radar' | 'folders';
export type CredentialSubView = 'tools' | 'settings';

export const providerSubViewStore = atom<ProviderSubView>('accounts');
export const credentialSubViewStore = atom<'all' | CredentialSubView>('all');
export const settingsMcpServerSelectionStore = atom<string | null>(null);
export const settingsPluginSelectionStore = atom<string | null>(null);

/** What the host knows about the machine, when it has answered. */
export const systemInfoStore = atom<SystemInfo | null>(null);

/** How far the host got while reading the facts of the machine. */
export const systemInfoStatusStore = atom<SettingsSystemInfoStatus>('loading');

/** Something the operator has to know, named by a catalogue key. */
export const settingsNoticeStore = atom<MessageKey | null>(null);

const LEGACY_TAB_ALIASES: Readonly<Record<string, DesktopSettingsTabId>> = {
  billing: 'usage',
  keybinds: 'shortcuts',
  'config:model': 'model',
  'config:chat': 'chat',
  'config:appearance': 'appearance',
  'config:workspace': 'workspace',
  'config:safety': 'safety',
  'config:browser': 'browser',
  'config:memory': 'memory',
  'config:voice': 'voice',
};

const VALID_PROVIDER_SUBVIEWS: ReadonlySet<ProviderSubView> = new Set([
  'accounts',
  'keys',
  'custom-endpoints',
  'local',
  'radar',
  'folders',
]);

const VALID_CREDENTIAL_SUBVIEWS: ReadonlySet<CredentialSubView> = new Set(['tools', 'settings']);

export function parseDesktopSettingsTab(
  value: string | null | undefined,
): DesktopSettingsTabId | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if ((DESKTOP_SETTINGS_TABS as readonly string[]).includes(normalized)) {
    return normalized as DesktopSettingsTabId;
  }
  if (normalized === 'mcp') return 'toolset';
  if (normalized in LEGACY_TAB_ALIASES) {
    return LEGACY_TAB_ALIASES[normalized];
  }
  return parseSettingsTab(normalized);
}

export interface SettingsLinkTarget {
  readonly requested: boolean;
  readonly tab: DesktopSettingsTabId | null;
  readonly pview?: ProviderSubView;
  readonly kview?: CredentialSubView;
  readonly server?: string;
  readonly plugin?: string;
  readonly unavailable?: boolean;
}

export function readSettingsTargetFromLocation(): SettingsLinkTarget {
  if (typeof window === 'undefined') return { requested: false, tab: null };

  const search = new URLSearchParams(window.location.search);
  const raw = search.get('tab');
  if (raw === null || raw.trim() === '') return { requested: false, tab: null };

  const rawPview = search.get('pview')?.trim().toLowerCase() as ProviderSubView | undefined;
  const rawKview = search.get('kview')?.trim().toLowerCase() as CredentialSubView | undefined;
  const pview = rawPview && VALID_PROVIDER_SUBVIEWS.has(rawPview) ? rawPview : undefined;
  const kview = rawKview && VALID_CREDENTIAL_SUBVIEWS.has(rawKview) ? rawKview : undefined;
  const server = search.get('server')?.trim() || undefined;
  const plugin = search.get('plugin')?.trim() || undefined;

  const normalizedTab = raw.trim().toLowerCase();
  return {
    requested: true,
    tab: parseDesktopSettingsTab(normalizedTab),
    pview,
    kview,
    ...(normalizedTab === 'mcp' || normalizedTab === 'toolset' ? { server } : {}),
    ...(normalizedTab === 'plugins' ? { plugin } : {}),
    ...(normalizedTab === 'keys' ? { unavailable: true } : {}),
  };
}

function writeSettingsTabToLocation(tab: DesktopSettingsTabId): void {
  if (typeof window === 'undefined') return;

  const search = new URLSearchParams(window.location.search);
  search.set('tab', tab);

  replaceLocation(search.toString());
}

function clearSettingsLocation(): void {
  if (typeof window === 'undefined') return;

  const search = new URLSearchParams(window.location.search);
  for (const parameter of ['tab', 'pview', 'kview', 'key', 'plugin', 'server']) {
    search.delete(parameter);
  }
  replaceLocation(search.toString());
}

function replaceLocation(query: string): void {
  try {
    const suffix = query ? `?${query}` : '';
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${suffix}${window.location.hash}`,
    );
  } catch (error) {
    rendererLogger.warn('[SettingsBus] The settings tab could not be written to the address bar:', error);
  }
}

export function setProviderSubView(view: ProviderSubView): void {
  providerSubViewStore.set(view);
  if (typeof window === 'undefined') return;
  const search = new URLSearchParams(window.location.search);
  if (view === 'accounts') search.delete('pview');
  else search.set('pview', view);
  replaceLocation(search.toString());
}

export function setCredentialSubView(view: 'all' | CredentialSubView): void {
  credentialSubViewStore.set(view);
  if (typeof window === 'undefined') return;
  const search = new URLSearchParams(window.location.search);
  if (view === 'all') search.delete('kview');
  else search.set('kview', view);
  replaceLocation(search.toString());
}

export function setSettingsTab(tab: DesktopSettingsTabId): void {
  if (tab === 'providers' && typeof window !== 'undefined') {
    const raw = new URLSearchParams(window.location.search).get('pview')?.trim().toLowerCase() as ProviderSubView | undefined;
    providerSubViewStore.set(raw && VALID_PROVIDER_SUBVIEWS.has(raw) ? raw : 'accounts');
  }
  if (tab === 'vault' && typeof window !== 'undefined') {
    const rawKview = new URLSearchParams(window.location.search).get('kview')?.trim().toLowerCase() as CredentialSubView | undefined;
    credentialSubViewStore.set(rawKview && VALID_CREDENTIAL_SUBVIEWS.has(rawKview) ? rawKview : 'all');
  }
  settingsTabStore.set(tab);
  settingsNoticeStore.set(null);
  writeSettingsTabToLocation(tab);
}

export function openSettings(tab?: DesktopSettingsTabId): void {
  const target = tab ?? readSettingsTargetFromLocation().tab ?? settingsTabStore.get();
  setSettingsTab(target);
  openSurface('settings');
}

export function openSettingsFromLink(): void {
  const target = readSettingsTargetFromLocation();
  if (!target.requested) return;

  providerSubViewStore.set(target.pview ?? 'accounts');
  credentialSubViewStore.set(target.kview ?? 'all');
  settingsMcpServerSelectionStore.set(target.server ?? null);
  settingsPluginSelectionStore.set(target.plugin ?? null);
  if (target.tab !== null) {
    openSettings(target.tab);
    return;
  }

  settingsTabStore.set('model');
  settingsNoticeStore.set(target.unavailable ? 'statusbar.state.unavailable' : null);
  openSurface('settings');
}

export function startSettingsLocationSync(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleNavigation = () => {
    if (readSettingsTargetFromLocation().requested) {
      openSettingsFromLink();
      return;
    }
    if (activeSurfaceStore.get() === 'settings') {
      settingsNoticeStore.set(null);
      closeSurface();
    }
  };
  window.addEventListener('popstate', handleNavigation);
  return () => window.removeEventListener('popstate', handleNavigation);
}

const SECRET_KEY_PATTERN = /(api.?key|secret|password|token)/i;

/** Serializes non-secret scoped desktop settings to a JSON backup payload. */
export function exportDesktopSettingsSnapshot(): string {
  const entries: Record<string, string> = {};
  if (typeof localStorage !== 'undefined') {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (!k.startsWith('zavorth.settings.') && !k.startsWith('zavorth.profile.')) continue;
      if (SECRET_KEY_PATTERN.test(k)) continue;
      const val = localStorage.getItem(k);
      if (val !== null) {
        entries[k] = val;
      }
    }
  }
  return JSON.stringify({ version: 1, settings: entries }, null, 2);
}

/** Imports a validated desktop settings snapshot while stripping any secret-like entries. */
export function importDesktopSettingsSnapshot(rawJson: string): { ok: boolean; count: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, count: 0 };
  }
  if (!parsed || typeof parsed !== 'object') return { ok: false, count: 0 };
  const record = parsed as { settings?: unknown };
  if (!record.settings || typeof record.settings !== 'object' || Array.isArray(record.settings)) {
    return { ok: false, count: 0 };
  }
  let count = 0;
  for (const [key, value] of Object.entries(record.settings as Record<string, unknown>)) {
    if (!key.startsWith('zavorth.settings.') && !key.startsWith('zavorth.profile.')) continue;
    if (SECRET_KEY_PATTERN.test(key)) continue;
    if (typeof value !== 'string') continue;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
    count += 1;
  }
  return { ok: true, count };
}

/** Resets scoped desktop settings keys in storage without removing encrypted vault credentials. */
export function resetDesktopSettings(): void {
  if (typeof localStorage === 'undefined') return;
  const toRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (k && (k.startsWith('zavorth.settings.') || k.startsWith('zavorth.profile.'))) {
      toRemove.push(k);
    }
  }
  for (const k of toRemove) {
    localStorage.removeItem(k);
  }
}

export function closeSettings(): void {
  clearSettingsLocation();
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
    rendererLogger.error('[SettingsBus] Failed to read the system information:', error);
    systemInfoStore.set(null);
    systemInfoStatusStore.set('error');
  }
}
