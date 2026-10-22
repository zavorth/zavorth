/**
 * The runtime plan of a provider plugin.
 *
 * The manifest declares what the plugin needs (the sandbox profile and the
 * capabilities). The platform decides how that is served. This module owns
 * that decision for the supervised process runtime; the sandbox lifecycle
 * manager replaces it when the container and microvm runtimes arrive, and
 * nothing else has to change.
 *
 * A plugin that declares no profile keeps running in-process: that is the
 * behaviour of every first-party provider, and the plan does not touch it.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type {
  ZavorthPackagePermission,
  ZavorthPackageSandboxProfile,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';
import type { ProviderSandboxRuntime } from './ProviderSandboxPort.js';

export type ProviderSandboxPlan = {
  /** The adapter that will serve the plugin. */
  runtime: ProviderSandboxRuntime;
  /** The isolation the declared profile requires. */
  isolation: ExecutionIsolationRequirement;
  /** Why the platform chose this runtime. */
  basis: string;
  /** The declared profile, when the plugin carries one. */
  sandboxProfile: ZavorthPackageSandboxProfile | null;
  /** The declared capabilities, when the plugin carries them. */
  permissions: ZavorthPackagePermission[];
};

/**
 * The isolation a declared profile requires.
 *
 * The profile is the package vocabulary; the isolation requirement is the
 * execution vocabulary. The platform owns the mapping, so a manifest never
 * carries two vocabularies for the same axis.
 */
export function resolveIsolationRequirement(
  profile: ZavorthPackageSandboxProfile | null | undefined,
): ExecutionIsolationRequirement {
  switch (profile) {
    case 'metadata-only':
      return 'none';
    case 'restricted':
    case 'networked':
    case 'local-exec':
      return 'container';
    default:
      return 'none';
  }
}

/**
 * Plans how a provider plugin is served.
 *
 * A plugin that declares a profile that needs execution runs supervised: the
 * plugin's code never enters the runtime process. A plugin that declares
 * nothing, or declares a metadata-only profile, keeps running in-process.
 */
export function planProviderSandbox(input: {
  sandboxProfile?: ZavorthPackageSandboxProfile | null;
  permissions?: ZavorthPackagePermission[] | null;
}): ProviderSandboxPlan {
  const sandboxProfile = input.sandboxProfile ?? null;
  const permissions = [...(input.permissions ?? [])];

  if (!sandboxProfile || sandboxProfile === 'metadata-only') {
    return {
      runtime: 'in-process',
      isolation: resolveIsolationRequirement(sandboxProfile),
      basis: sandboxProfile
        ? 'provider.plugin.metadata-only'
        : 'provider.plugin.no-sandbox-declaration',
      sandboxProfile,
      permissions,
    };
  }

  return {
    runtime: 'supervised-process',
    isolation: resolveIsolationRequirement(sandboxProfile),
    basis: `provider.plugin.sandbox-profile.${sandboxProfile}`,
    sandboxProfile,
    permissions,
  };
}
