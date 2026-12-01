import fs from 'node:fs';
import path from 'node:path';
import { ZAVORTH_CONFIG_DIR, type GatewayConnectionProfile } from './ConnectionProfile.js';

export interface DesktopGatewayProfile extends GatewayConnectionProfile {
  readonly id: string;
  readonly label: string;
  readonly kind?: 'local' | 'remote' | 'cloud' | 'ssh';
  readonly managedLocal?: boolean;
  readonly isDefault?: boolean;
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
  const url = optionalText(record.url);
  if (!id || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id) || !label || !url) return null;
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
  const kind =
    record.kind === 'local' ||
    record.kind === 'remote' ||
    record.kind === 'cloud' ||
    record.kind === 'ssh'
      ? record.kind
      : undefined;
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
  const profiles = Array.isArray(parsed.profiles)
    ? parsed.profiles.map(validProfile).filter((profile): profile is DesktopGatewayProfile => profile !== null)
    : [];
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
