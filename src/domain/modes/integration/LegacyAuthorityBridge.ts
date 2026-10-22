/**
 * LegacyAuthorityBridge — the user-authority axis during migration.
 *
 * The legacy `/mode <TIER>` command never switched a "mode": it mutated the
 * global permission tier, which in the modern system is the USER AUTHORITY
 * ceiling — a policy, not a mode. This bridge holds the current authority as
 * a mutable policy provider (so the composer always composes against the
 * live ceiling), dual-writes every change into the legacy ModeManager, and
 * enforces the §10.3 rule: lowering authority applies immediately; raising
 * it must ride the central approval flow before it ever lands here.
 */
import type { ModePolicyProvider, SessionPolicies } from '../ModeSwitchService.js';
import { TIER_RANK, type SecurityTier } from '../SecurityTier.js';
import { tierToLegacy } from './OperationalModeBridge.js';
import type { LegacyModeSink } from './ModeShadowSync.js';
import { ModeDivergenceLog } from './ModeDivergenceLog.js';

export class LegacyAuthorityBridge implements ModePolicyProvider {
  private ceiling: SecurityTier;

  constructor(
    private readonly legacy: LegacyModeSink,
    private readonly divergence: ModeDivergenceLog,
    private readonly base: ModePolicyProvider | undefined = undefined,
  ) {
    // The live legacy tier IS the user authority during migration — read it,
    // never guess it.
    this.ceiling = legacy.getTier();
  }

  policiesFor(sessionId: string): SessionPolicies {
    const base = this.base?.policiesFor(sessionId) ?? { userAuthority: { ceiling: this.ceiling } };
    return {
      ...base,
      userAuthority: { ceiling: this.ceiling },
    };
  }

  currentCeiling(): SecurityTier {
    return this.ceiling;
  }

  /**
   * Apply an authority change (already approved where §10.3 required it).
   * Writes the modern provider and the legacy sink together, then verifies
   * the sink — a mismatch is a divergence, never a silent no-op.
   */
  applyAuthorityChange(tier: SecurityTier, actor: string, reason: string): void {
    const before = this.ceiling;
    if (before === tier) return;
    this.ceiling = tier;
    this.legacy.setTier(tier, actor);
    const observed = this.legacy.getTier();
    if (observed !== tier) {
      this.divergence.add({
        sessionId: '',
        at: new Date().toISOString(),
        legacyTier: observed,
        modernTier: tier,
        source: 'authority-change',
        detail: `authority change to ${tier} did not stick in the legacy sink (${reason})`,
      });
    }
  }

  /** True when moving from the current ceiling to `tier` raises privilege. */
  isEscalation(tier: SecurityTier): boolean {
    return TIER_RANK[tier] > TIER_RANK[this.ceiling];
  }

  /** Legacy-facing helpers for audit and replies. */
  legacyName(): string {
    return String(tierToLegacy(this.ceiling));
  }
}
