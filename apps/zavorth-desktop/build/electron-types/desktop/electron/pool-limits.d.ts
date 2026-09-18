/**
 * Pool limits — how many bot backends may stay spawned, and how long an
 * unused one survives.
 *
 * A device-local preference (each machine trades RAM against switching
 * speed for itself), stored in userData like keep-awake. The main process
 * is authoritative: it owns the pool AND the persisted copy, and applies a
 * new max IMMEDIATELY by evicting least-recently-used idle backends — no
 * app restart. The renderer mirrors the values for its UI and prewarm
 * guard over IPC.
 *
 * Defaults preserve the historical hard-coded behavior (3 backends, 10min
 * idle) so machines that never open Settings behave exactly as before.
 */
export interface PoolLimits {
    /** Max concurrently spawned non-primary profile backends. */
    maxBackends: number;
    /** Idle lifetime of an unused pool backend, in milliseconds. */
    idleMs: number;
}
export declare const POOL_LIMITS_DEFAULTS: PoolLimits;
/** Hard floors — match the clamps the env-var path always applied. */
export declare const POOL_LIMITS_MIN: PoolLimits;
/** Shared bounds for both pool knobs — imported by the Settings UI so the
 *  advertised input ranges can never drift from what main actually clamps
 *  to. idleMs has no ceiling: a user who wants backends kept warm all week
 *  may have exactly that. */
export declare const POOL_LIMITS_BOUNDS: {
    readonly maxBackendsMax: 64;
    /** 7 days, matching the UI's suggestion ceiling. */
    readonly idleMsMax: number;
};
/** Clamp a raw partial to the floors/ceilings; missing keys fall to defaults. */
export declare function clampPoolLimits(raw: Partial<PoolLimits>): PoolLimits;
/** Parse + clamp a persisted JSON blob; anything unreadable falls back to
 *  defaults so a corrupted file can never wedge the pool. */
export declare function parsePoolLimits(json: string | null | undefined): PoolLimits;
