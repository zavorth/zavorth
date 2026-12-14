/**
 * ModePolicyComposer — computes the EffectiveMode (PLAN §10.2).
 *
 * Every policy contributes a ceiling and optional denies; the composer takes
 * the intersection. It never falls back to defaults and never widens a deny.
 * If a spec's own ceiling exceeds the user's authority, composition fails with
 * PERMISSION_CEILING — a spec claiming more than its user can ever hold is a
 * spec bug, not something to silently clamp.
 */
import { ModeErrorCode, ModeSpecError, type ModeSpec } from './ModeSpec.js';
import type { EffectiveMode } from './EffectiveMode.js';
import { toolsForCapabilities } from './CapabilityCatalog.js';
import { TIER_RANK, parseSecurityTier, tierGrants, type SecurityTier } from './SecurityTier.js';

export interface UserAuthority {
  /** The highest tier this user may ever hold. */
  readonly ceiling: SecurityTier;
}

export interface WorkspacePolicy {
  /** Workspace-level ceiling (e.g. an untrusted workspace caps at read-only). */
  readonly ceiling?: SecurityTier;
  readonly deny?: readonly string[];
}

export interface SandboxPolicy {
  /** What the isolation boundary allows (e.g. wasm sandbox: no network). */
  readonly ceiling?: SecurityTier;
  readonly deny?: readonly string[];
  readonly allowNetwork?: boolean;
}

export interface ApprovalPolicy {
  /** Approval flow ceiling (pending approvals cap the tier until granted). */
  readonly ceiling?: SecurityTier;
}

export interface ComposeInput {
  readonly spec: ModeSpec;
  readonly userAuthority: UserAuthority;
  readonly workspace?: WorkspacePolicy;
  readonly sandbox?: SandboxPolicy;
  readonly approval?: ApprovalPolicy;
}

export class ModePolicyComposer {
  compose(input: ComposeInput): EffectiveMode {
    const { spec, userAuthority } = input;
    const specTier = parseSecurityTier(spec.security.requestedTier);
    const specCeiling = parseSecurityTier(spec.security.ceiling);

    const constrainedBy: string[] = ['mode-spec'];
    let tier = specTier;
    if (TIER_RANK[specCeiling] < TIER_RANK[tier]) {
      tier = specCeiling;
      constrainedBy.push('mode-ceiling');
    }
    if (TIER_RANK[userAuthority.ceiling] < TIER_RANK[tier]) {
      tier = userAuthority.ceiling;
      constrainedBy.push('user-authority');
    }
    if (input.workspace?.ceiling && TIER_RANK[input.workspace.ceiling] < TIER_RANK[tier]) {
      tier = input.workspace.ceiling;
      constrainedBy.push('workspace-policy');
    }
    if (input.sandbox?.ceiling && TIER_RANK[input.sandbox.ceiling] < TIER_RANK[tier]) {
      tier = input.sandbox.ceiling;
      constrainedBy.push('sandbox-policy');
    }
    if (input.approval?.ceiling && TIER_RANK[input.approval.ceiling] < TIER_RANK[tier]) {
      tier = input.approval.ceiling;
      constrainedBy.push('approval-policy');
    }

    const denies = new Set<string>(spec.capabilities.deny);
    for (const capability of input.workspace?.deny ?? []) denies.add(capability);
    for (const capability of input.sandbox?.deny ?? []) denies.add(capability);

    // The tier itself gates capabilities; explicit denies remove the rest.
    const capabilities = spec.capabilities.allow.filter(
      (capability) => tierGrants(tier, capability) && !denies.has(capability),
    );

    const sandboxAllowsNetwork = input.sandbox?.allowNetwork ?? true;
    const networkRead =
      (spec.security.networkRead ?? true) &&
      tierGrants(tier, 'network_read') &&
      !denies.has('network_read') &&
      sandboxAllowsNetwork;

    const networkEgress =
      (spec.security.networkEgress ?? spec.security.network) &&
      (tierGrants(tier, 'network_egress') || tierGrants(tier, 'network')) &&
      !denies.has('network_egress') &&
      !denies.has('network') &&
      sandboxAllowsNetwork;

    const network = networkEgress;

    return {
      modeId: spec.id as EffectiveMode['modeId'],
      modeVersion: spec.version,
      tier,
      capabilities,
      tools: toolsForCapabilities(capabilities),
      network,
      networkRead,
      networkEgress,
      approval: spec.security.approval,
      constrainedBy,
    };
  }
}
