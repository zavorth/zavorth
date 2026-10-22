/**
 * Derivation of the sandbox profile a provider plugin declares.
 *
 * The derivation reads what the plugin actually needs, not what kind of model
 * it talks to: a hosted API, a local runtime (ollama), a private cluster or a
 * provider that does not exist yet all end up with the same shape — one
 * network capability (local or external) and, when the plugin authenticates,
 * one secret capability. The vocabulary is the platform's own package
 * vocabulary, so the manifest of a provider plugin reads like the manifest of
 * any other package.
 */

import type {
  ZavorthPackagePermission,
  ZavorthPackageSandboxProfile,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';

export type ProviderPluginProfile = {
  sandboxProfile: ZavorthPackageSandboxProfile;
  permissions: ZavorthPackagePermission[];
};

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0', '[::1]']);

export type ProviderPluginEndpoint = {
  baseUrl?: string | null;
  authType?: string | null;
  envVars?: string[];
  secretRef?: string | null;
};

/**
 * Tells whether the endpoint lives on the host or in the local network.
 *
 * The check is about the network location, not about the model: a runtime
 * bound to the loopback interface and a private cluster are both "not the
 * public internet", and both are covered by the local network capability.
 */
export function isLocalProviderEndpoint(baseUrl: string | null | undefined): boolean {
  const raw = String(baseUrl ?? '').trim();
  if (raw.length === 0) {
    return false;
  }
  let hostname: string;
  try {
    hostname = new URL(raw).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (LOOPBACK_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    return true;
  }
  return /^10\./.test(hostname)
    || /^192\.168\./.test(hostname)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
}

function endpointHost(baseUrl: string | null | undefined): string | null {
  const raw = String(baseUrl ?? '').trim();
  if (raw.length === 0) {
    return null;
  }
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function hasCredential(input: ProviderPluginEndpoint): boolean {
  if (input.secretRef) {
    return true;
  }
  if (input.authType && input.authType !== 'none') {
    return true;
  }
  return (input.envVars ?? []).length > 0;
}

/**
 * Derives the profile of a plugin from its endpoint and its credential.
 *
 * The result is the declaration of what the plugin is allowed to touch; the
 * capability gate refuses a source that does more than this, and the sandbox
 * enforces it at run time.
 */
export function deriveProviderPluginProfile(input: ProviderPluginEndpoint): ProviderPluginProfile {
  const local = isLocalProviderEndpoint(input.baseUrl);
  const host = endpointHost(input.baseUrl);
  const permissions: ZavorthPackagePermission[] = [
    local
      ? {
          kind: 'network.local',
          scope: 'local',
          reason: host
            ? `Provider plugin reaches the model runtime hosted at ${host}`
            : 'Provider plugin reaches a model runtime on the host',
          required: true,
        }
      : {
          kind: 'network.http',
          scope: 'external',
          reason: host
            ? `Provider plugin reaches the model endpoint hosted at ${host}`
            : 'Provider plugin reaches the remote model endpoint',
          required: true,
        },
  ];

  if (hasCredential(input)) {
    permissions.push({
      kind: 'secret.read',
      scope: local ? 'local' : 'external',
      reason: 'Provider plugin reads its own credential from the vault',
      required: true,
    });
  }

  return {
    sandboxProfile: local ? 'local-exec' : 'networked',
    permissions,
  };
}
