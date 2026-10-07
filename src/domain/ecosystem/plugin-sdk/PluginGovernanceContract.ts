/**
 * Zavorth Plugin SDK — Admission governance contract (Gatekeeper layer).
 *
 * Decides whether a plugin is allowed to load AT ALL, before any context is
 * built and before any plugin code runs. This is the admission leg of the
 * governance tripod:
 *   1. Admission (this contract) — may the plugin load?
 *   2. Capability scoping (ZavorthPluginCapabilityProfileContract) — which
 *      gateway fields does an accepted plugin see?
 *   3. Execution guardrails (middleware chain tiers) — at which tier may it
 *      intercept runtime events?
 */

import type { PluginManifest, PluginPermission } from './manifest.js';

export type PluginAuthorizationResult =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly reason: string; readonly code: string };

export interface PluginGovernancePort {
  authorize(manifest: PluginManifest): Promise<PluginAuthorizationResult>;
}

export const PLUGIN_GOVERNANCE_BLOCKED_STATUS = 'blocked' as const;

/**
 * Default adapter: allows every plugin. Preserves the pre-governance behavior
 * for local environments and existing tests (Open/Closed principle).
 */
export class PermissivePluginGovernanceAdapter implements PluginGovernancePort {
  async authorize(_manifest: PluginManifest): Promise<PluginAuthorizationResult> {
    return { allowed: true };
  }
}

export type PolicyBasedPluginGovernanceRules = {
  /** Plugin ids (manifest.name) that must never load. */
  readonly deniedPluginIds: readonly string[];
  /**
   * Permissions that require first-party trust. A plugin without
   * `trust: 'first_party'` (absent trust is treated as third_party)
   * requesting one of these is rejected at admission.
   */
  readonly sensitivePermissions: readonly PluginPermission[];
};

const DEFAULT_SENSITIVE_PERMISSIONS: readonly PluginPermission[] = [
  'shell.exec',
  'middleware.intercept',
];

/**
 * Policy-driven adapter: denylist plus trust-tier enforcement for sensitive
 * permissions. Administrators compose rules at bootstrap; the adapter itself
 * stays free of infrastructure concerns.
 */
export class PolicyBasedPluginGovernanceAdapter implements PluginGovernancePort {
  private readonly deniedPluginIds: ReadonlySet<string>;
  private readonly sensitivePermissions: ReadonlySet<PluginPermission>;

  constructor(rules: PolicyBasedPluginGovernanceRules) {
    this.deniedPluginIds = new Set(rules.deniedPluginIds);
    this.sensitivePermissions = new Set(
      rules.sensitivePermissions.length > 0
        ? rules.sensitivePermissions
        : DEFAULT_SENSITIVE_PERMISSIONS,
    );
  }

  async authorize(manifest: PluginManifest): Promise<PluginAuthorizationResult> {
    if (this.deniedPluginIds.has(manifest.name)) {
      return {
        allowed: false,
        code: 'PLUGIN_DENYLISTED',
        reason: `Plugin "${manifest.name}" is on the governance denylist`,
      };
    }
    const trust = manifest.trust ?? 'third_party';
    if (trust !== 'first_party') {
      const requestedSensitive = manifest.permissions.filter((permission) =>
        this.sensitivePermissions.has(permission),
      );
      if (requestedSensitive.length > 0) {
        return {
          allowed: false,
          code: 'UNTRUSTED_SENSITIVE_PERMISSION',
          reason: `Untrusted plugin "${manifest.name}" (trust="${trust}") requests sensitive permissions: ${requestedSensitive.join(', ')}`,
        };
      }
    }
    return { allowed: true };
  }
}
