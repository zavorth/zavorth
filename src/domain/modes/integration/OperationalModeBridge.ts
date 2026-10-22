/**
 * OperationalModeBridge — the legacy ↔ modern tier mapping (MIGRATION-MAP
 * Eixo 2, PLAN §10.1).
 *
 * The legacy `OperationalMode` enum IS the permission axis; it maps 1:1 onto
 * SecurityTier except BUILD, which becomes `execute` because "build" is a
 * mode id. Until the Phase 4 cutover this bridge is the compatibility layer:
 * the legacy ModeManager keeps enforcing, and every value that flows through
 * the new system translates through here — never by re-defining tiers.
 */
import { OperationalMode } from '../../security/OperationalMode.js';
import { SecurityTier } from '../SecurityTier.js';

export const LEGACY_TO_SECURITY_TIER: Readonly<Record<OperationalMode, SecurityTier>> = {
  [OperationalMode.READ_ONLY]: SecurityTier.ReadOnly,
  [OperationalMode.WORKSPACE]: SecurityTier.Workspace,
  [OperationalMode.BUILD]: SecurityTier.Execute,
  [OperationalMode.PRIVILEGED]: SecurityTier.Privileged,
};

export const SECURITY_TIER_TO_LEGACY: Readonly<Record<SecurityTier, OperationalMode>> = {
  [SecurityTier.ReadOnly]: OperationalMode.READ_ONLY,
  [SecurityTier.Workspace]: OperationalMode.WORKSPACE,
  [SecurityTier.Execute]: OperationalMode.BUILD,
  [SecurityTier.Privileged]: OperationalMode.PRIVILEGED,
};

/** Legacy enum value → modern tier. Throws on unknown values — no guessing. */
export function legacyToTier(legacy: OperationalMode): SecurityTier {
  const tier = LEGACY_TO_SECURITY_TIER[legacy];
  if (!tier) {
    throw new Error(`INVALID_SPEC: no SecurityTier mapping for legacy mode "${String(legacy)}"`);
  }
  return tier;
}

/** Modern tier → legacy enum value for the compat sink. */
export function tierToLegacy(tier: SecurityTier): OperationalMode {
  const legacy = SECURITY_TIER_TO_LEGACY[tier];
  if (!legacy) {
    throw new Error(`INVALID_SPEC: no legacy mapping for tier "${tier}"`);
  }
  return legacy;
}

/**
 * Resolve a legacy tier NAME (as typed in the old /mode command) to the
 * modern tier. Case-insensitive on the frozen legacy vocabulary; anything
 * else returns undefined so the caller can treat it as a mode id instead.
 */
export function legacyTierNameToTier(token: string): SecurityTier | undefined {
  const normalized = token.trim().toUpperCase();
  for (const [legacy, tier] of Object.entries(LEGACY_TO_SECURITY_TIER)) {
    if (legacy === normalized) return tier;
  }
  return undefined;
}
