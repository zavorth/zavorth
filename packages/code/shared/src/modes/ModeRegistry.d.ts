/**
 * ModeRegistry — the versioned catalog of modes (PLAN §11.1 step 2).
 *
 * The registry is the single source of truth for what a mode IS. It is
 * append-only per id: updating a mode creates a new version, history is
 * immutable, and sessions pin the version they started with. Registration is
 * fail-closed: nothing enters the catalog without passing schema and semantic
 * validation.
 */
import { type ModeSpec } from './ModeSpec.js';
import type { SecurityTier } from './SecurityTier.js';
export interface Registration {
    readonly spec: ModeSpec;
    /** Monotonic per-id version, taken from the spec itself. */
    readonly registeredAt: number;
}
export interface RegisterOptions {
    /** Authority ceiling of whoever registers a custom mode. */
    creatorCeiling?: SecurityTier;
    /** Core specs are shipped by code; everything else goes through here. */
    allowCoreRegistration?: boolean;
}
/** Catalog-level events the registry emits; sessionId '' means broadcast. */
export interface ModeRegistryEvents {
    onCreated(spec: ModeSpec): void;
    onUpdated(previous: ModeSpec, next: ModeSpec): void;
    onStatusChanged(spec: ModeSpec, from: ModeSpec['status'], to: ModeSpec['status']): void;
}
export declare class ModeRegistry {
    private readonly versions;
    private readonly composedCache;
    private readonly events;
    constructor(events?: ModeRegistryEvents);
    /**
     * Register a spec. Full chain resolution + validation happens here; a spec
     * that fails any rule never enters the catalog.
     */
    register(rawInput: unknown, options?: RegisterOptions): ModeSpec;
    private newestOf;
    /** Get the newest active version of a mode, or an explicitly pinned one. */
    get(id: string, pinnedVersion?: number): ModeSpec;
    /** All active modes, newest version per id — the catalog surfaces list. */
    list(): readonly ModeSpec[];
    has(id: string): boolean;
    /** The composed-with-parent spec for the newest (or pinned) version. */
    getComposed(id: string, pinnedVersion?: number): ModeSpec;
    private tryLatestActive;
    private assertNoHandoffCycle;
    private asLookup;
}
//# sourceMappingURL=ModeRegistry.d.ts.map