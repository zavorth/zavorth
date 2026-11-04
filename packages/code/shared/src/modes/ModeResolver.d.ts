/**
 * ModeResolver — resolves the active mode for a session (PLAN §11.1 step 3).
 *
 * Resolution is where a mode id becomes a validated, composed spec: pinned
 * versions are honored, disabled modes refuse to resolve, and handoff
 * targets must exist by the time a mode is actually used.
 */
import { type ModeSpec } from './ModeSpec.js';
import type { ModeRegistry } from './ModeRegistry.js';
export declare class ModeResolver {
    private readonly registry;
    constructor(registry: ModeRegistry);
    /** Resolve a session's mode (honoring its pinned version when present). */
    resolve(modeId: string, pinnedVersion?: number): ModeSpec;
    private registryLookup;
}
//# sourceMappingURL=ModeResolver.d.ts.map