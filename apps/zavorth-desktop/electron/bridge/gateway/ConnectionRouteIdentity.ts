/**
 * Canonical registry route identity for desktop profiles.
 *
 * Identity is frozen before dialing, while the complete auth/transport
 * envelope still exists. Callers must never reconstruct a stronger identity
 * from post-dial metadata: two candidates match only when their full
 * pre-dial envelopes are equal.
 */

import {
  normAuthMode,
  normalizeRemoteBaseUrl,
  normalizeRemoteHeaders,
  normalizeSshConfig,
  type SshProfileConfig,
} from './ConnectionProfile.js';
import type { DesktopGatewayProfile, DesktopProfileRegistry } from './DesktopProfileRegistry.js';

/** The pre-dial envelope of a stored profile, normalized for identity. */
export interface StoredRoute {
  readonly authMode?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
  readonly kind: 'cloud' | 'remote' | 'ssh';
  readonly org?: string;
  readonly ssh?: SshProfileConfig;
  readonly token?: string;
  readonly url?: string;
}

function stableValue(value: unknown): string {
  if (!value || typeof value !== 'object') {
    return JSON.stringify(value ?? null);
  }

  if (Array.isArray(value)) {
    return `[${value.map(stableValue).join(',')}]`;
  }

  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableValue(item)}`)
    .join(',')}}`;
}

function canonicalHeaders(headers: Readonly<Record<string, string>> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(normalizeRemoteHeaders(headers ?? {}))
      .map(([name, value]): [string, string] => [name.toLowerCase(), value])
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

function sshRouteIdentity(sshRaw: SshProfileConfig | undefined): string | null {
  const ssh = normalizeSshConfig(sshRaw);
  if (!ssh) {
    return null;
  }

  return stableValue({
    host: ssh.host.trim().toLowerCase(),
    keyPath: ssh.identityFile || '',
    kind: 'ssh',
    port: ssh.port || 22,
    remoteZavorthPath: ssh.remotePath || '',
    remoteProfile: ssh.remoteProfile || '',
    user: (ssh.user || '').trim().toLowerCase(),
  });
}

export function routeIdentity(route: StoredRoute): string | null {
  if (route.kind === 'ssh') {
    return sshRouteIdentity(route.ssh);
  }

  try {
    const authMode = normAuthMode(route.authMode);
    // Profiles store WebSocket URLs; base-url normalization speaks http(s).
    const httpUrl = String(route.url ?? '')
      .trim()
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://');

    return stableValue({
      authMode,
      headers: canonicalHeaders(route.headers),
      kind: route.kind,
      org: route.kind === 'cloud' ? String(route.org || '').trim() : '',
      token: authMode === 'token' ? (route.token ?? null) : null,
      url: normalizeRemoteBaseUrl(httpUrl),
    });
  } catch {
    return null;
  }
}

function storedRouteForProfile(profile: DesktopGatewayProfile): StoredRoute | null {
  if (profile.kind === 'ssh') {
    return { kind: 'ssh', ...(profile.ssh ? { ssh: profile.ssh } : {}) };
  }
  if (profile.kind === 'remote' || profile.kind === 'cloud') {
    return {
      kind: profile.kind,
      url: profile.url,
      ...(profile.headers ? { headers: profile.headers } : {}),
      ...(profile.token ? { token: profile.token } : {}),
      ...(profile.org ? { org: profile.org } : {}),
      ...(profile.authMode ? { authMode: profile.authMode } : {}),
    };
  }
  return null;
}

/** Canonical pre-dial identity of a stored profile; null for local profiles. */
export function routeIdentityForProfile(profile: DesktopGatewayProfile): string | null {
  const route = storedRouteForProfile(profile);
  return route ? routeIdentity(route) : null;
}

function profileRoute(profile: DesktopGatewayProfile | undefined): StoredRoute | null {
  return profile ? storedRouteForProfile(profile) : null;
}

/**
 * Match a candidate envelope against the registry.
 *
 * `primary` accepts only the configured primary (the `isDefault` profile,
 * falling back to the active profile) when its full envelope is equal.
 * `unique` accepts exactly one full-envelope match. Zero and multiple
 * matches deliberately remain unresolved.
 */
export function matchingProfileId(
  registry: DesktopProfileRegistry,
  candidate: DesktopGatewayProfile,
  strategy: 'primary' | 'unique',
): string | undefined {
  const candidateRoute = storedRouteForProfile(candidate);
  const identity = candidateRoute ? routeIdentity(candidateRoute) : null;

  if (!identity) {
    return undefined;
  }

  if (strategy === 'primary') {
    const primary =
      registry.profiles.find((profile) => profile.isDefault) ??
      registry.profiles.find((profile) => profile.id === registry.activeProfileId);
    const primaryRoute = profileRoute(primary);

    if (!primary || !primaryRoute) {
      return undefined;
    }

    return routeIdentity(primaryRoute) === identity ? primary.id : undefined;
  }

  const matches = registry.profiles.filter((profile) => {
    const route = profileRoute(profile);
    return route ? routeIdentity(route) === identity : false;
  });

  return matches.length === 1 ? matches[0]?.id : undefined;
}
