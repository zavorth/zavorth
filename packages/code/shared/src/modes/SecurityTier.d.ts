/**
 * SecurityTier — the permission axis of the mode system (PLAN §10, NAMING §2).
 *
 * A tier answers "how much may this execution touch?" It replaces the legacy
 * `OperationalMode` enum (Phase 4 migration). A mode *requests* a tier; the
 * effective tier is the intersection of every policy ceiling — least privilege
 * wins.
 *
 * Note: `execute` intentionally replaces the legacy `BUILD` name. "build" is
 * already a mode id (`core/build`); the tier describes the permission, not the
 * workflow.
 */
export declare enum SecurityTier {
    ReadOnly = "read-only",
    Workspace = "workspace",
    Execute = "execute",
    Privileged = "privileged"
}
/** Ascending privilege rank. Used to compute intersections. */
export declare const TIER_RANK: Readonly<Record<SecurityTier, number>>;
/** The stable capability vocabulary a tier grants, transitively. */
export declare const TIER_CAPABILITIES: Readonly<Record<SecurityTier, readonly string[]>>;
/** The tier every policy ceiling resolves to when two tiers intersect. */
export declare function leastTier(a: SecurityTier, b: SecurityTier): SecurityTier;
/** Whether the tier grants the capability (directly or transitively). */
export declare function tierGrants(tier: SecurityTier, capability: string): boolean;
/** Parse a raw tier value. Throws instead of guessing — no rigid fallbacks. */
export declare function parseSecurityTier(raw: string): SecurityTier;
//# sourceMappingURL=SecurityTier.d.ts.map