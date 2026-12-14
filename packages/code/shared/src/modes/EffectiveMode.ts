/**
 * EffectiveMode — the resolved, least-privilege result of composing a mode
 * with every policy ceiling (PLAN §10.2).
 *
 *   EffectiveMode = ModeSpec ∩ UserAuthority ∩ WorkspacePolicy
 *                          ∩ SandboxPolicy ∩ ApprovalPolicy
 *
 * Intersection means: the lowest privilege wins. A mode never gains power its
 * policies did not grant, and never loses a deny any layer declared.
 */
import type { ModeSpec } from './ModeSpec.js';
import type { ModeId } from './ModeId.js';
import type { SecurityTier } from './SecurityTier.js';

export interface EffectiveMode {
  readonly modeId: ModeId;
  readonly modeVersion: number;
  /** The tier after intersecting every ceiling. */
  readonly tier: SecurityTier;
  /** Capabilities that survived every allow/deny intersection. */
  readonly capabilities: readonly string[];
  /** Concrete tools implied by the effective capabilities. */
  readonly tools: readonly string[];
  /** Whether network egress survived the composition. */
  readonly network: boolean;
  /** Whether SSRF-guarded read-only web access survived the composition. */
  readonly networkRead: boolean;
  /** Whether mutating external network egress survived the composition. */
  readonly networkEgress: boolean;
  /** The approval policy the effective mode must honor. */
  readonly approval: ModeSpec['security']['approval'];
  /** Which layer constrained the tier most — for observability. */
  readonly constrainedBy: readonly string[];
}
