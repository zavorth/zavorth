import { atom } from 'nanostores';
import {
  isToolsetRecommendedForAudience,
  parseWorkspaceAudienceProfileId,
  resolveWorkspaceAudienceProfile,
  WORKSPACE_AUDIENCE_PROFILES,
  type WorkspaceAudienceProfileId,
} from '@zavorth/core';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../logging/rendererLogger.js';

export type WindowMaterialOption = 'none' | 'mica' | 'acrylic';
export type InterfaceModeOption = 'simple' | 'advanced';

export interface DesktopPreferences {
  readonly windowMaterial: WindowMaterialOption;
  readonly backgroundNotifications: boolean;
  readonly confirmCloseWithActiveTasks: boolean;
  readonly interfaceMode: InterfaceModeOption;
  readonly audienceProfile: WorkspaceAudienceProfileId;
}

export const DESKTOP_PREFERENCES_STORAGE_KEY = 'zavorth.desktop.preferences.v1';

export const DEFAULT_DESKTOP_PREFERENCES: DesktopPreferences = {
  windowMaterial: 'none',
  backgroundNotifications: true,
  confirmCloseWithActiveTasks: true,
  interfaceMode: 'advanced',
  audienceProfile: 'developer',
};

const WINDOW_SET_MATERIAL_CHANNEL = 'zavorth:window:set-material';
const WINDOW_SET_ACTIVE_TASKS_CHANNEL = 'zavorth:window:set-active-tasks';

function isWindowMaterialOption(value: unknown): value is WindowMaterialOption {
  return value === 'none' || value === 'mica' || value === 'acrylic';
}

function isInterfaceModeOption(value: unknown): value is InterfaceModeOption {
  return value === 'simple' || value === 'advanced';
}

export function readStoredDesktopPreferences(): DesktopPreferences {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return DEFAULT_DESKTOP_PREFERENCES;
  }

  try {
    const raw = window.localStorage.getItem(DESKTOP_PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_DESKTOP_PREFERENCES;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_DESKTOP_PREFERENCES;
    }
    const record = parsed as Record<string, unknown>;
    return {
      windowMaterial: isWindowMaterialOption(record.windowMaterial)
        ? record.windowMaterial
        : DEFAULT_DESKTOP_PREFERENCES.windowMaterial,
      backgroundNotifications:
        typeof record.backgroundNotifications === 'boolean'
          ? record.backgroundNotifications
          : DEFAULT_DESKTOP_PREFERENCES.backgroundNotifications,
      confirmCloseWithActiveTasks:
        typeof record.confirmCloseWithActiveTasks === 'boolean'
          ? record.confirmCloseWithActiveTasks
          : DEFAULT_DESKTOP_PREFERENCES.confirmCloseWithActiveTasks,
      interfaceMode: isInterfaceModeOption(record.interfaceMode)
        ? record.interfaceMode
        : DEFAULT_DESKTOP_PREFERENCES.interfaceMode,
      audienceProfile:
        parseWorkspaceAudienceProfileId(record.audienceProfile) ??
        DEFAULT_DESKTOP_PREFERENCES.audienceProfile,
    };
  } catch (error) {
    rendererLogger.warn('[DesktopPreferencesBus] Failed to read stored desktop preferences:', error);
    return DEFAULT_DESKTOP_PREFERENCES;
  }
}

function persistDesktopPreferences(prefs: DesktopPreferences): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(DESKTOP_PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch (error) {
    rendererLogger.warn('[DesktopPreferencesBus] Failed to persist desktop preferences:', error);
  }
}

export async function applyWindowMaterial(material: WindowMaterialOption): Promise<void> {
  if (!desktopBridge.isElectron) {
    return;
  }
  try {
    await desktopBridge.ipcInvoke(WINDOW_SET_MATERIAL_CHANNEL, material);
  } catch (error) {
    rendererLogger.warn('[DesktopPreferencesBus] Failed to apply window material:', error);
  }
}

export async function syncCloseGuardState(hasActiveTasks: boolean): Promise<void> {
  if (!desktopBridge.isElectron) {
    return;
  }
  const { confirmCloseWithActiveTasks } = desktopPreferencesStore.get();
  try {
    await desktopBridge.ipcInvoke(WINDOW_SET_ACTIVE_TASKS_CHANNEL, {
      hasActiveTasks,
      confirmOnClose: confirmCloseWithActiveTasks,
    });
  } catch (error) {
    rendererLogger.warn('[DesktopPreferencesBus] Failed to sync close guard state:', error);
  }
}

export const desktopPreferencesStore = atom<DesktopPreferences>(readStoredDesktopPreferences());

export function initializeDesktopPreferences(): DesktopPreferences {
  const stored = readStoredDesktopPreferences();
  desktopPreferencesStore.set(stored);
  void applyWindowMaterial(stored.windowMaterial);
  return stored;
}

export function updateDesktopPreferences(
  patch: Partial<DesktopPreferences>,
): DesktopPreferences {
  const current = desktopPreferencesStore.get();
  const next: DesktopPreferences = {
    windowMaterial:
      patch.windowMaterial !== undefined ? patch.windowMaterial : current.windowMaterial,
    backgroundNotifications:
      patch.backgroundNotifications !== undefined
        ? patch.backgroundNotifications
        : current.backgroundNotifications,
    confirmCloseWithActiveTasks:
      patch.confirmCloseWithActiveTasks !== undefined
        ? patch.confirmCloseWithActiveTasks
        : current.confirmCloseWithActiveTasks,
    interfaceMode:
      patch.interfaceMode !== undefined ? patch.interfaceMode : current.interfaceMode,
    audienceProfile:
      patch.audienceProfile !== undefined ? patch.audienceProfile : current.audienceProfile,
  };
  desktopPreferencesStore.set(next);
  persistDesktopPreferences(next);

  if (patch.windowMaterial !== undefined && patch.windowMaterial !== current.windowMaterial) {
    void applyWindowMaterial(next.windowMaterial);
  }
  if (
    patch.confirmCloseWithActiveTasks !== undefined &&
    patch.confirmCloseWithActiveTasks !== current.confirmCloseWithActiveTasks
  ) {
    void syncCloseGuardState(false);
  }

  return next;
}

export function resetDesktopPreferences(): DesktopPreferences {
  desktopPreferencesStore.set(DEFAULT_DESKTOP_PREFERENCES);
  persistDesktopPreferences(DEFAULT_DESKTOP_PREFERENCES);
  void applyWindowMaterial(DEFAULT_DESKTOP_PREFERENCES.windowMaterial);
  void syncCloseGuardState(false);
  return DEFAULT_DESKTOP_PREFERENCES;
}

const KNOWN_TOOLSET_KEYS = [
  'web',
  'browser',
  'terminal',
  'files',
  'vision',
  'voice',
  'schedule',
  'delegation',
  'memory',
] as const;

/**
 * Applies a multi-audience workspace profile by updating the preferred audience,
 * aligning `interfaceMode` (`simple` vs. `advanced`), and optionally synchronizing
 * recommended toolset toggles with the local gateway runtime.
 */
export async function applyAudienceProfile(
  profileId: WorkspaceAudienceProfileId,
  syncToolsets = false,
): Promise<DesktopPreferences> {
  const profile = resolveWorkspaceAudienceProfile(profileId);
  const updated = updateDesktopPreferences({
    audienceProfile: profile.id,
    interfaceMode: profile.defaultInterfaceMode,
  });

  if (syncToolsets) {
    await Promise.allSettled(
      KNOWN_TOOLSET_KEYS.map((toolsetId) =>
        fetchGatewayHttpJson('/api/marketplace/toolsets', {
          method: 'POST',
          body: JSON.stringify({
            toolsetId,
            enabled: isToolsetRecommendedForAudience(profile.id, toolsetId),
          }),
        }),
      ),
    );
  }

  return updated;
}

export { WORKSPACE_AUDIENCE_PROFILES };

if (typeof document !== 'undefined') {
  initializeDesktopPreferences();
}
