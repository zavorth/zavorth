import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DesktopPluginProfileSchema,
  createDefaultDesktopPluginProfile,
  parseDesktopPluginProfile,
  togglePluginInProfile,
  type DesktopPluginProfile,
} from './DesktopPluginProfileContract.js';

export const DEFAULT_BACKEND_PLUGIN_PROFILE_PATH = path.join(
  os.homedir(),
  '.zavorth',
  'backend-plugin-profile.json',
);

export function readBackendPluginProfile(
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): DesktopPluginProfile {
  try {
    if (!fs.existsSync(profilePath)) {
      return createDefaultDesktopPluginProfile();
    }
    const raw = JSON.parse(fs.readFileSync(profilePath, 'utf8')) as unknown;
    return parseDesktopPluginProfile(raw);
  } catch {
    return createDefaultDesktopPluginProfile();
  }
}

export function writeBackendPluginProfile(
  profile: DesktopPluginProfile,
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): void {
  const normalized = DesktopPluginProfileSchema.parse(profile);
  fs.mkdirSync(path.dirname(profilePath), { recursive: true });
  fs.writeFileSync(profilePath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
}

export function isBackendPluginDisabledInProfile(
  pluginId: string,
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): boolean {
  const profile = readBackendPluginProfile(profilePath);
  return profile.disabledPluginIds.includes(pluginId);
}

export function setBackendPluginEnabledInProfile(
  pluginId: string,
  enabled: boolean,
  profilePath: string = DEFAULT_BACKEND_PLUGIN_PROFILE_PATH,
): DesktopPluginProfile {
  const current = readBackendPluginProfile(profilePath);
  const next = togglePluginInProfile(current, pluginId, enabled);
  writeBackendPluginProfile(next, profilePath);
  return next;
}
