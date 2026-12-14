/**
 * ModeAuthority — the user-authority axis.
 *
 * The `/mode <TIER>` tokens never switched a "mode": they mutate the global
 * permission tier, which in this system is the USER AUTHORITY ceiling — a
 * policy, not a mode. The authority holds the current ceiling as a live
 * policy provider (so the composer always composes against it), dual-writes
 * every change into the global tier state, and enforces the §10.3 rule:
 * lowering authority applies immediately; raising it must ride the central
 * approval flow before it ever lands here.
 */
import type { ModePolicyProvider, SessionPolicies } from '../../../../packages/code/shared/src/modes/ModeSwitchService.js';
import { leastTier, TIER_RANK, type SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';
import type { TierSink } from './ModeShadowSync.js';
import { ModeDivergenceLog } from './ModeDivergenceLog.js';

export class ModeAuthority implements ModePolicyProvider {
  private ceiling: SecurityTier;
  private readonly sessionCeilings = new Map<string, SecurityTier>();

  constructor(
    private readonly globalTier: TierSink,
    private readonly divergence: ModeDivergenceLog,
    private readonly base: ModePolicyProvider | undefined = undefined,
  ) {
    // The live global tier IS the admin user authority ceiling — read it, never guess it.
    this.ceiling = globalTier.getTier();
  }

  policiesFor(sessionId: string): SessionPolicies {
    const sessionOverride = this.sessionCeilings.get(sessionId);
    const effectiveCeiling = sessionOverride
      ? leastTier(this.ceiling, sessionOverride)
      : this.ceiling;
    const base = this.base?.policiesFor(sessionId) ?? { userAuthority: { ceiling: effectiveCeiling } };
    return {
      ...base,
      userAuthority: { ceiling: effectiveCeiling },
    };
  }

  currentCeiling(sessionId?: string): SecurityTier {
    if (sessionId) {
      const sessionOverride = this.sessionCeilings.get(sessionId);
      if (sessionOverride) {
        return leastTier(this.ceiling, sessionOverride);
      }
    }
    return this.ceiling;
  }

  /**
   * Sets a per-session ceiling clamped by the global admin ceiling so Session A
   * changing posture never leaks into Session B, Telegram, cron, or Spark.
   */
  setSessionCeiling(sessionId: string, tier: SecurityTier): SecurityTier {
    const clamped = leastTier(this.ceiling, tier);
    this.sessionCeilings.set(sessionId, clamped);
    return clamped;
  }

  clearSessionCeiling(sessionId: string): void {
    this.sessionCeilings.delete(sessionId);
  }

  /**
   * Apply an authority change (already approved where §10.3 required it).
   * Writes the authority and the global tier state together, then verifies
   * the sink — a mismatch is a divergence, never a silent no-op.
   */
  applyAuthorityChange(tier: SecurityTier, actor: string, reason: string): void {
    const before = this.ceiling;
    if (before === tier) return;
    this.ceiling = tier;
    this.globalTier.setTier(tier, actor);
    const observed = this.globalTier.getTier();
    if (observed !== tier) {
      this.divergence.add({
        sessionId: '',
        at: new Date().toISOString(),
        globalTier: observed,
        composedTier: tier,
        source: 'authority-change',
        detail: `authority change to ${tier} did not stick in the global tier state (${reason})`,
      });
    }
  }

  /** True when moving from the current ceiling to `tier` raises privilege. */
  isEscalation(tier: SecurityTier): boolean {
    return TIER_RANK[tier] > TIER_RANK[this.ceiling];
  }
}
