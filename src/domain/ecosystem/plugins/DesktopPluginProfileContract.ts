import { z } from 'zod';

export const DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION = 'zavorth.desktop-profile/1' as const;

export const DesktopPluginProfileSchema = z.object({
  schemaVersion: z
    .literal(DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION)
    .default(DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION),
  disabledPluginIds: z.array(z.string().min(1)).default([]),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

export type DesktopPluginProfile = z.infer<typeof DesktopPluginProfileSchema>;

export function createDefaultDesktopPluginProfile(): DesktopPluginProfile {
  return {
    schemaVersion: DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION,
    disabledPluginIds: [],
    updatedAt: new Date().toISOString(),
  };
}

export function parseDesktopPluginProfile(raw: unknown): DesktopPluginProfile {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultDesktopPluginProfile();
  }
  const parsed = DesktopPluginProfileSchema.safeParse(raw);
  return parsed.success ? parsed.data : createDefaultDesktopPluginProfile();
}

export function togglePluginInProfile(
  profile: DesktopPluginProfile,
  pluginId: string,
  enabled: boolean,
): DesktopPluginProfile {
  const normalizedId = pluginId.trim();
  if (!normalizedId) return profile;

  const disabledSet = new Set(profile.disabledPluginIds);
  if (enabled) {
    disabledSet.delete(normalizedId);
  } else {
    disabledSet.add(normalizedId);
  }

  return {
    schemaVersion: DESKTOP_PLUGIN_PROFILE_SCHEMA_VERSION,
    disabledPluginIds: Array.from(disabledSet).sort(),
    updatedAt: new Date().toISOString(),
  };
}
