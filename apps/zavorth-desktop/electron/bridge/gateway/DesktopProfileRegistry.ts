import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GATEWAY_PORT,
  ZAVORTH_CONFIG_DIR,
  gatewayControlUrl,
  normalizeRemoteHeaders,
  normalizeSshConfig,
  normAuthMode,
  type GatewayConnectionProfile,
  type SshProfileConfig,
} from './ConnectionProfile.js';

export interface DesktopGatewayProfile extends GatewayConnectionProfile {
  readonly id: string;
  readonly label: string;
  readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
  readonly managedLocal?: boolean;
  readonly isDefault?: boolean;
  /** SSH endpoint facts when kind is 'ssh'. */
  readonly ssh?: SshProfileConfig;
  /** Extra per-connection remote headers (access proxies etc.), sanitized. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Cloud organization the envelope belongs to (identity-relevant for cloud). */
  readonly org?: string;
  /** Remote auth mode; identity and dial behavior branch on it. */
  readonly authMode?: 'token' | 'oauth';
}

export interface DesktopProfileRegistry {
  readonly activeProfileId: string;
  readonly profiles: readonly DesktopGatewayProfile[];
}

interface RegistryFile {
  readonly activeProfileId?: unknown;
  readonly profiles?: unknown;
}

export const DESKTOP_PROFILE_REGISTRY_FILE = path.join(ZAVORTH_CONFIG_DIR, 'desktop-profiles.json');

function optionalText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function validProfile(value: unknown): DesktopGatewayProfile | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const id = optionalText(record.id);
  const label = optionalText(record.label);
  if (!id || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id) || !label) return null;

  const ssh = normalizeSshConfig(record.ssh);
  const rawUrl = optionalText(record.url);
  const url = rawUrl ?? (ssh ? gatewayControlUrl(DEFAULT_GATEWAY_PORT) : undefined);
  if (!url) return null;
  if (!url.startsWith('ws://') && !url.startsWith('wss://')) return null;
  try {
    new URL(url);
  } catch {
    return null;
  }

  const httpUrl = optionalText(record.httpUrl);
  const token = optionalText(record.token);
  const password = optionalText(record.password);
  const deviceToken = optionalText(record.deviceToken);
  const declaredKind =
    record.kind === 'local' ||
    record.kind === 'remote' ||
    record.kind === 'cloud' ||
    record.kind === 'ssh'
      ? record.kind
      : undefined;
  const kind = ssh ? 'ssh' : declaredKind;
  if (kind === 'ssh' && !ssh) return null;

  const headers = normalizeRemoteHeaders(record.headers);
  const org = optionalText(record.org);
  const authMode =
    record.authMode === 'oauth' || record.authMode === 'token' ? normAuthMode(record.authMode) : undefined;

  return {
    id,
    label,
    url,
    ...(kind ? { kind } : {}),
    ...(record.managedLocal === true ? { managedLocal: true } : {}),
    ...(httpUrl ? { httpUrl } : {}),
    ...(token ? { token } : {}),
    ...(password ? { password } : {}),
    ...(deviceToken ? { deviceToken } : {}),
    ...(record.isDefault === true ? { isDefault: true } : {}),
    ...(ssh ? { ssh } : {}),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    ...(org ? { org } : {}),
    ...(authMode ? { authMode } : {}),
  };
}

export function createDefaultProfileRegistry(connection: GatewayConnectionProfile): DesktopProfileRegistry {
  return {
    activeProfileId: 'default',
    profiles: [{ id: 'default', label: 'default', isDefault: true, ...connection }],
  };
}

export function loadDesktopProfileRegistry(
  connection: GatewayConnectionProfile,
  filePath = DESKTOP_PROFILE_REGISTRY_FILE,
): DesktopProfileRegistry {
  const fallback = createDefaultProfileRegistry(connection);
  let parsed: RegistryFile;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as RegistryFile;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    return fallback;
  }
  const parsedProfiles = Array.isArray(parsed.profiles)
    ? parsed.profiles.map(validProfile).filter((profile): profile is DesktopGatewayProfile => profile !== null)
    : [];
  const seenIds = new Set<string>();
  const profiles = parsedProfiles.filter((profile) => {
    if (seenIds.has(profile.id)) return false;
    seenIds.add(profile.id);
    return true;
  });
  const withDefault = profiles.some((profile) => profile.id === 'default')
    ? profiles
    : [fallback.profiles[0], ...profiles];
  const requestedActive = optionalText(parsed.activeProfileId);
  return {
    activeProfileId: withDefault.some((profile) => profile.id === requestedActive)
      ? requestedActive!
      : 'default',
    profiles: withDefault,
  };
}

/**
 * Remove a profile by id. Refuses unknown ids and removing the final
 * remaining profile. When the removed profile was active, the active
 * pointer falls back to the default profile (then the first remaining).
 */
export function removeDesktopProfile(
  registry: DesktopProfileRegistry,
  id: string,
): DesktopProfileRegistry | null {
  if (!registry.profiles.some((profile) => profile.id === id)) {
    return null;
  }
  const profiles = registry.profiles.filter((profile) => profile.id !== id);
  if (profiles.length === 0) {
    return null;
  }
  const activeProfileId =
    registry.activeProfileId !== id
      ? registry.activeProfileId
      : (profiles.find((profile) => profile.isDefault)?.id ?? profiles[0]?.id ?? registry.activeProfileId);
  return { activeProfileId, profiles };
}

/**
 * Make a profile the primary (default): it becomes the sole `isDefault`
 * carrier and the active profile. Returns null for unknown ids.
 */
export function setPrimaryDesktopProfile(
  registry: DesktopProfileRegistry,
  id: string,
): DesktopProfileRegistry | null {
  if (!registry.profiles.some((profile) => profile.id === id)) {
    return null;
  }
  return {
    activeProfileId: id,
    profiles: registry.profiles.map((profile) => {
      if (profile.id === id) {
        return { ...profile, isDefault: true };
      }
      if (profile.isDefault) {
        const { isDefault: _removed, ...rest } = profile;
        return rest;
      }
      return profile;
    }),
  };
}

export function saveDesktopProfileRegistry(
  registry: DesktopProfileRegistry,
  filePath = DESKTOP_PROFILE_REGISTRY_FILE,
): void {
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, JSON.stringify(registry, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temporaryPath, filePath);
}
