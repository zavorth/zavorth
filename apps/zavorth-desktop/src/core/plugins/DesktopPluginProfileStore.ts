import { atom } from 'nanostores';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import {
  IPC_CHANNELS,
  type DesktopPluginProfilePayload,
  type DesktopPluginProfileSetPayload,
} from '../../../electron/bridge/IpcContracts';
import { rendererLogger } from '../logging/rendererLogger.js';

const STORAGE_KEY = 'zavorth.desktop.plugin.profile.v1';

function createDefaultProfile(): DesktopPluginProfilePayload {
  return {
    schemaVersion: 'zavorth.desktop-profile/1',
    disabledPluginIds: [],
    updatedAt: new Date().toISOString(),
  };
}

function readLocalProfile(): DesktopPluginProfilePayload {
  try {
    if (typeof localStorage === 'undefined') return createDefaultProfile();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<DesktopPluginProfilePayload>;
    const disabled = Array.isArray(parsed.disabledPluginIds)
      ? parsed.disabledPluginIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [];
    return {
      schemaVersion: 'zavorth.desktop-profile/1',
      disabledPluginIds: Array.from(new Set(disabled)).sort(),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createDefaultProfile();
  }
}

function writeLocalProfile(profile: DesktopPluginProfilePayload): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    }
  } catch (error) { rendererLogger.debug('Ignore storage quota errors.', error); }
}

export const $desktopPluginProfile = atom<DesktopPluginProfilePayload>(readLocalProfile());

export function isPluginDisabledInProfile(pluginId: string): boolean {
  return $desktopPluginProfile.get().disabledPluginIds.includes(pluginId);
}

export async function syncDesktopPluginProfile(): Promise<DesktopPluginProfilePayload> {
  if (!desktopBridge.isElectron) {
    return $desktopPluginProfile.get();
  }
  try {
    const remote = await desktopBridge.sendIpc<DesktopPluginProfilePayload>(
      IPC_CHANNELS.DESKTOP_PLUGIN_PROFILE_GET,
    );
    if (remote && Array.isArray(remote.disabledPluginIds)) {
      $desktopPluginProfile.set(remote);
      writeLocalProfile(remote);
      return remote;
    }
  } catch (err) {
    rendererLogger.warn('[DesktopPluginProfileStore] Failed to load profile from Electron IPC:', err);
  }
  return $desktopPluginProfile.get();
}

export async function setPluginEnabledInProfile(
  pluginId: string,
  enabled: boolean,
): Promise<DesktopPluginProfilePayload> {
  const normalizedId = pluginId.trim();
  const current = $desktopPluginProfile.get();
  if (!normalizedId) return current;

  const disabledSet = new Set(current.disabledPluginIds);
  if (enabled) disabledSet.delete(normalizedId);
  else disabledSet.add(normalizedId);

  const optimistic: DesktopPluginProfilePayload = {
    schemaVersion: 'zavorth.desktop-profile/1',
    disabledPluginIds: Array.from(disabledSet).sort(),
    updatedAt: new Date().toISOString(),
  };
  $desktopPluginProfile.set(optimistic);
  writeLocalProfile(optimistic);

  if (desktopBridge.isElectron) {
    try {
      const saved = await desktopBridge.sendIpc<
        DesktopPluginProfilePayload,
        DesktopPluginProfileSetPayload
      >(IPC_CHANNELS.DESKTOP_PLUGIN_PROFILE_SET, {
        pluginId: normalizedId,
        enabled,
      });
      if (saved && Array.isArray(saved.disabledPluginIds)) {
        $desktopPluginProfile.set(saved);
        writeLocalProfile(saved);
        return saved;
      }
    } catch (err) {
      rendererLogger.warn('[DesktopPluginProfileStore] Failed to persist profile via IPC:', err);
    }
  }

  return optimistic;
}

export function resetDesktopPluginProfileForTests(): void {
  const def = createDefaultProfile();
  $desktopPluginProfile.set(def);
  writeLocalProfile(def);
}
