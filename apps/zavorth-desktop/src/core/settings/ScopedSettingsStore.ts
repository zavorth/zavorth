import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export type SettingsScope = 'global' | 'profile';

export interface ScopedSettingOptions {
  readonly scope?: SettingsScope;
  readonly profileId?: string;
  readonly legacyKey?: string;
  readonly syncLegacyKey?: boolean;
  readonly throwOnError?: boolean;
}

/** Prefix constants for scoped settings storage */
export const SETTINGS_GLOBAL_PREFIX = 'zavorth.settings.';
export const SETTINGS_PROFILE_PREFIX = 'zavorth.profile.';

/** Well-known setting keys */
export const KNOWN_SETTINGS = {
  LOCALE: 'locale',
  LOCALE_FOLLOWS_SYSTEM: 'locale_follows_system',
  THEME_MODE: 'theme_mode',
  THEME_SKIN: 'theme_skin',
  HAPTICS_MUTED: 'haptics.muted',
  HAPTICS_SOUND: 'haptics.sound',
  HAPTICS_VIBRATION: 'haptics.vibration',
  KEYBINDS: 'keybinds',
  PROVIDERS: 'providers',
  RESUME_SESSION: 'resume_session',
  INLINE_AUTOCOMPLETE: 'inline_autocomplete',
  DOUBLE_CLICK_EDIT: 'double_click_edit',
} as const;

/** Currently active profile identifier for scoped profile settings */
export const activeProfileIdStore = atom<string>('default');

/** Reactive version incremented whenever any scoped setting is written or removed */
export const settingsVersionStore = atom<number>(0);

export function getActiveProfileId(): string {
  return activeProfileIdStore.get();
}

export function setActiveProfileId(profileId: string): void {
  const normalized = profileId.trim() || 'default';
  activeProfileIdStore.set(normalized);
  settingsVersionStore.set(settingsVersionStore.get() + 1);
}

/**
 * Builds the canonical storage key according to ADR / brief specification:
 * - Global: `zavorth.settings.<key>`
 * - Profile: `zavorth.profile.<id>.settings.<key>`
 */
export function buildSettingsStorageKey(
  key: string,
  scope: SettingsScope = 'global',
  profileId?: string,
): string {
  const cleanKey = key.trim().replace(/^zavorth\.(settings\.|profile\.[^.]+\.settings\.)/, '');
  if (scope === 'profile') {
    const id = (profileId ?? activeProfileIdStore.get()).trim() || 'default';
    return `${SETTINGS_PROFILE_PREFIX}${id}.settings.${cleanKey}`;
  }
  return `${SETTINGS_GLOBAL_PREFIX}${cleanKey}`;
}

export interface ParsedStorageKey {
  readonly scope: SettingsScope;
  readonly profileId?: string;
  readonly settingKey: string;
}

/**
 * Parses a raw localStorage key into scope, optional profileId, and settingKey.
 * Returns null if the key does not match either pattern.
 */
export function parseSettingsStorageKey(rawKey: string): ParsedStorageKey | null {
  const profileMatch = rawKey.match(/^zavorth\.profile\.([^.]+)\.settings\.(.+)$/);
  if (profileMatch && profileMatch[1] && profileMatch[2]) {
    return {
      scope: 'profile',
      profileId: profileMatch[1],
      settingKey: profileMatch[2],
    };
  }

  const globalMatch = rawKey.match(/^zavorth\.settings\.(.+)$/);
  if (globalMatch && globalMatch[1]) {
    return {
      scope: 'global',
      settingKey: globalMatch[1],
    };
  }

  return null;
}

/** Safe storage wrapper handling Node / SSR / browser environments */
function getStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  if (typeof localStorage !== 'undefined') {
    return localStorage;
  }
  return null;
}

/**
 * Reads a typed setting from localStorage with automatic scope resolution and legacy fallback.
 */
export function readScopedSetting<T>(
  key: string,
  defaultValue: T,
  options?: ScopedSettingOptions,
): T {
  const storage = getStorage();
  if (!storage) {
    return defaultValue;
  }

  const scope = options?.scope ?? 'global';
  const profileId = options?.profileId;
  const canonicalKey = buildSettingsStorageKey(key, scope, profileId);

  try {
    const rawValue = storage.getItem(canonicalKey);
    if (rawValue !== null) {
      return JSON.parse(rawValue) as T;
    }

    // Check legacy key fallback if specified
    if (options?.legacyKey) {
      const legacyRaw = storage.getItem(options.legacyKey);
      if (legacyRaw !== null) {
        try {
          return JSON.parse(legacyRaw) as T;
        } catch {
          // If legacy was a raw string or boolean string
          if (typeof defaultValue === 'boolean') {
            return (legacyRaw === 'true') as unknown as T;
          }
          if (typeof defaultValue === 'string') {
            return legacyRaw as unknown as T;
          }
        }
      }
    }
  } catch (err: unknown) {
    rendererLogger.warn(`[ScopedSettingsStore] Error reading setting ${canonicalKey}:`, err);
  }

  return defaultValue;
}

/**
 * Writes a typed setting to localStorage with automatic scope resolution and optional legacy sync.
 */
export function writeScopedSetting<T>(
  key: string,
  value: T,
  options?: ScopedSettingOptions,
): void {
  const storage = getStorage();
  if (!storage) return;

  const scope = options?.scope ?? 'global';
  const profileId = options?.profileId;
  const canonicalKey = buildSettingsStorageKey(key, scope, profileId);

  try {
    const serialized = JSON.stringify(value);
    storage.setItem(canonicalKey, serialized);

    // Sync to legacy key for backwards compatibility if requested
    if (options?.legacyKey && options.syncLegacyKey !== false) {
      if (typeof value === 'string' || typeof value === 'boolean') {
        storage.setItem(options.legacyKey, String(value));
      } else {
        storage.setItem(options.legacyKey, serialized);
      }
    }

    settingsVersionStore.set(settingsVersionStore.get() + 1);
  } catch (err: unknown) {
    rendererLogger.warn(`[ScopedSettingsStore] Error writing setting ${canonicalKey}:`, err);
    if (options?.throwOnError) {
      throw err;
    }
  }
}

/**
 * Removes a scoped setting from localStorage.
 */
export function removeScopedSetting(
  key: string,
  options?: ScopedSettingOptions,
): void {
  const storage = getStorage();
  if (!storage) return;

  const scope = options?.scope ?? 'global';
  const profileId = options?.profileId;
  const canonicalKey = buildSettingsStorageKey(key, scope, profileId);

  try {
    storage.removeItem(canonicalKey);
    if (options?.legacyKey) {
      storage.removeItem(options.legacyKey);
    }
    settingsVersionStore.set(settingsVersionStore.get() + 1);
  } catch (err: unknown) {
    rendererLogger.warn(`[ScopedSettingsStore] Error removing setting ${canonicalKey}:`, err);
  }
}

/**
 * Lists all settings under a given scope (and profileId if profile).
 */
export function listScopedSettings(
  options?: ScopedSettingOptions,
): Record<string, unknown> {
  const storage = getStorage();
  if (!storage) return {};

  const scope = options?.scope ?? 'global';
  const profileId = options?.profileId ?? activeProfileIdStore.get();
  const prefix =
    scope === 'profile'
      ? `${SETTINGS_PROFILE_PREFIX}${profileId}.settings.`
      : SETTINGS_GLOBAL_PREFIX;

  const result: Record<string, unknown> = {};

  try {
    for (let i = 0; i < storage.length; i++) {
      const storageKey = storage.key(i);
      if (storageKey && storageKey.startsWith(prefix)) {
        const settingName = storageKey.slice(prefix.length);
        const raw = storage.getItem(storageKey);
        if (raw !== null) {
          try {
            result[settingName] = JSON.parse(raw);
          } catch {
            result[settingName] = raw;
          }
        }
      }
    }
  } catch (err: unknown) {
    rendererLogger.warn('[ScopedSettingsStore] Error listing settings:', err);
  }

  return result;
}

/**
 * Returns all settings partitioned into global and per-profile records.
 */
export function getAllScopedSettings(): {
  readonly global: Record<string, unknown>;
  readonly profiles: Record<string, Record<string, unknown>>;
} {
  const storage = getStorage();
  if (!storage) return { global: {}, profiles: {} };

  const globalSettings: Record<string, unknown> = {};
  const profileSettings: Record<string, Record<string, unknown>> = {};

  try {
    for (let i = 0; i < storage.length; i++) {
      const storageKey = storage.key(i);
      if (!storageKey) continue;

      const parsed = parseSettingsStorageKey(storageKey);
      if (!parsed) continue;

      const raw = storage.getItem(storageKey);
      let val: unknown = raw;
      if (raw !== null) {
        try {
          val = JSON.parse(raw);
        } catch {
          val = raw;
        }
      }

      if (parsed.scope === 'global') {
        globalSettings[parsed.settingKey] = val;
      } else if (parsed.scope === 'profile' && parsed.profileId) {
        if (!profileSettings[parsed.profileId]) {
          profileSettings[parsed.profileId] = {};
        }
        profileSettings[parsed.profileId][parsed.settingKey] = val;
      }
    }
  } catch (err: unknown) {
    rendererLogger.warn('[ScopedSettingsStore] Error scanning all settings:', err);
  }

  return {
    global: globalSettings,
    profiles: profileSettings,
  };
}
