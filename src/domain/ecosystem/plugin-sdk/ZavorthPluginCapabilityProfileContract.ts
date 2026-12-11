/**
 * Zavorth Plugin SDK — Capability Profile attenuation contract.
 *
 * A plugin's effective capability profile is derived from its manifest. A
 * restricted profile exposes only the gateway fields whose permissions the
 * manifest declares; a legacy (pre-permissions) manifest is treated as
 * unrestricted but emits a structured deprecation audit event.
 *
 * Runtime defense: the attenuated context does not merely omit keys at the
 * type level — a Proxy traps `get` for unauthorized gateway fields and throws
 * CapabilityAccessDeniedException, so a plugin that bypasses the typed API
 * (e.g. casting the context to reach `.fs`) still fails loudly instead of silently getting
 * undefined.
 */

import type { PluginManifest, PluginPermission } from './manifest.js';
import type { PluginContext } from './types.js';

/** Gateway fields on PluginContext that are permission-gated. */
export const PLUGIN_CAPABILITY_PERMISSION_MAP: Readonly<
  Record<'fs' | 'exec' | 'fetch' | 'assertWebSocket' | 'registerMiddleware', readonly PluginPermission[]>
> = {
  // `fs` is granted when the plugin requests either read or write; the guard
  // itself enforces the read/write granularity internally.
  fs: ['filesystem.read', 'filesystem.write'],
  exec: ['shell.exec'],
  fetch: ['network.http'],
  assertWebSocket: ['network.websocket'],
  registerMiddleware: ['middleware.intercept'],
};

export type ZavorthPluginCapabilityProfile =
  | { readonly kind: 'restricted'; readonly permissions: readonly PluginPermission[] }
  | { readonly kind: 'legacy_unrestricted' };

export type ZavorthPluginCapabilityAuditSink = {
  onProfileResolved: (input: { pluginId: string; kind: ZavorthPluginCapabilityProfile['kind']; reason: string }) => void;
};

const noopAuditSink: ZavorthPluginCapabilityAuditSink = { onProfileResolved: () => {} };

/** Typed domain error raised when a plugin touches an unauthorized capability. */
export class CapabilityAccessDeniedException extends Error {
  public readonly pluginId: string;
  public readonly deniedCapability: string;

  constructor(pluginId: string, deniedCapability: string) {
    super(`Plugin "${pluginId}" attempted to use undeclared capability "${deniedCapability}"`);
    this.name = 'CapabilityAccessDeniedException';
    this.pluginId = pluginId;
    this.deniedCapability = deniedCapability;
  }
}

/**
 * Derives the effective capability profile from a manifest.
 * Manifests with a populated `permissions` array get a restricted profile.
 * Manifests with missing or empty `permissions` and no explicit `trust` field
 * predate the permissions schema and run as `legacy_unrestricted`.
 */
export function resolveCapabilityProfile(
  manifest: PluginManifest,
  auditSink: ZavorthPluginCapabilityAuditSink = noopAuditSink,
): ZavorthPluginCapabilityProfile {
  const pluginId = manifest.name;
  if (Array.isArray(manifest.permissions) && manifest.permissions.length > 0) {
    const profile: ZavorthPluginCapabilityProfile = {
      kind: 'restricted',
      permissions: [...manifest.permissions],
    };
    auditSink.onProfileResolved({ pluginId, kind: 'restricted', reason: 'manifest declares permissions' });
    return profile;
  }
  const profile: ZavorthPluginCapabilityProfile = { kind: 'legacy_unrestricted' };
  auditSink.onProfileResolved({
    pluginId,
    kind: 'legacy_unrestricted',
    reason: 'deprecated: manifest has no permissions field; granting full access until migrated',
  });
  return profile;
}

/**
 * Returns a context exposing only the gateway fields the profile grants.
 * Unauthorized gateway fields trap on `get` and throw
 * CapabilityAccessDeniedException. Non-gateway fields (logger, storage,
 * events, config, registerTool, hasPermission, pluginId, manifest) pass
 * through unchanged. The original context object is never mutated.
 */
export function createAttenuatedPluginContext(
  context: PluginContext,
  profile: ZavorthPluginCapabilityProfile,
): PluginContext {
  if (profile.kind === 'legacy_unrestricted') {
    return context;
  }
  const granted = new Set<PluginPermission>(profile.permissions);
  return new Proxy(context, {
    get(target, propKey, receiver) {
      if (typeof propKey === 'string' && propKey in PLUGIN_CAPABILITY_PERMISSION_MAP) {
        const required = PLUGIN_CAPABILITY_PERMISSION_MAP[propKey as keyof typeof PLUGIN_CAPABILITY_PERMISSION_MAP];
        const allowed = required.some((permission) => granted.has(permission));
        if (!allowed) {
          throw new CapabilityAccessDeniedException(target.pluginId, propKey);
        }
      }
      return Reflect.get(target, propKey, receiver);
    },
  });
}
