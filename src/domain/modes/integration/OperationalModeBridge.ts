/**
 * OperationalModeBridge — the frozen legacy tier NAME vocabulary (MIGRATION-MAP
 * Eixo 2). The legacy OperationalMode enum and ModeManager are deleted; what
 * survives is the NAME TABLE only: the old `/mode READ_ONLY|WORKSPACE|BUILD|`
 * tokens and state files written by older builds still resolve onto
 * SecurityTier. Nothing here re-creates a second permission axis — it maps
 * historical names onto the one that exists.
 */
import { SecurityTier } from '../../../../packages/code/shared/src/modes/SecurityTier.js';

const FROZEN_LEGACY_TIER_NAMES: Readonly<Record<string, SecurityTier>> = {
  READ_ONLY: SecurityTier.ReadOnly,
  WORKSPACE: SecurityTier.Workspace,
  BUILD: SecurityTier.Execute,
  PRIVILEGED: SecurityTier.Privileged,
};

/**
 * Resolve a legacy tier NAME (as typed in the old /mode command, or persisted
 * by an older build) to the modern tier. Case-insensitive on the frozen
 * vocabulary; anything else returns undefined so the caller can treat it as a
 * mode id instead.
 */
export function legacyTierNameToTier(token: string): SecurityTier | undefined {
  const normalized = token.trim().toUpperCase();
  return FROZEN_LEGACY_TIER_NAMES[normalized];
}
