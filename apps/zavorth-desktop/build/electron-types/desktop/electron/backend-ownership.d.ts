export interface BackendIdentity {
    nonce: string;
    pid: number;
    profile: string;
    startMarker: string;
}
export interface BackendOwnershipEntry extends BackendIdentity {
    command?: string;
    /** PID of the Electron parent that spawned this backend, when known. */
    parentPid?: number;
    /** Start marker of that parent, so a reused PID is not mistaken for it. */
    parentStartMarker?: string;
}
export interface BackendOwnershipStore {
    read: () => string | null;
    write: (contents: string) => void;
    /** Move an unreadable ownership file aside (e.g. rename to `.corrupt`) so
     *  its contents survive for inspection instead of being rewritten away.
     *  Optional: stores that can't quarantine simply skip the sweep. */
    quarantine?: () => void;
}
export interface BackendOwnershipDeps {
    matchesIdentity: (identity: BackendIdentity) => Promise<boolean | undefined>;
    /** True when the recorded parent is still running; undefined when unknown. */
    matchesParent: (entry: BackendOwnershipEntry) => Promise<boolean | undefined>;
    stop: (identity: BackendIdentity) => Promise<void> | void;
    store: BackendOwnershipStore;
    /**
     * Overall time budget for one reap sweep. The ownership file legitimately
     * accumulates one record per profile per launch, and each record can cost
     * up to two identity probes (parent + backend) plus a stop — on Windows
     * those shell out to PowerShell, whose 5.1 cold starts are slow (#87169).
     * Without a bound, a large roster could stall boot for minutes while the
     * renderer's 45s backend-boot budget expires and the user stares at the
     * connecting screen. When the budget is exhausted the sweep preserves the
     * unprocessed records for the next launch and returns what it reaped.
     */
    reapDeadlineMs?: number;
}
/** Default budget for one reap sweep (see `reapDeadlineMs`). */
export declare const REAP_ORPHANS_DEADLINE_MS = 5000;
export interface BackendClaim extends BackendIdentity {
    command?: string;
    parentPid?: number;
    parentStartMarker?: string;
}
export declare function parseBackendOwnership(contents: unknown): BackendOwnershipEntry[];
/** Parse result that distinguishes "empty/valid" from "unreadable". A corrupt
 *  ownership file must NOT read as an empty roster: `reapOrphans` rewrites the
 *  file with its survivors, so treating garbage as `[]` permanently erased the
 *  records of still-running backends — the exact shape of the #89298 report
 *  (ownership file gone, 28 leaked serve processes nothing will ever reap). */
export declare function parseBackendOwnershipDetailed(contents: unknown): {
    corrupt: boolean;
    entries: BackendOwnershipEntry[];
};
export declare function serializeBackendOwnership(entries: BackendOwnershipEntry[]): string;
/**
 * Persistent ownership for local backend roots.
 *
 * Claiming is asynchronous so a failed persistence transaction can await child
 * cleanup before reporting failure to the caller.
 */
export declare function createBackendOwnership(deps: BackendOwnershipDeps): {
    claim(claim: BackendClaim): Promise<BackendOwnershipEntry>;
    release(identity: BackendIdentity): void;
    reapOrphans(): Promise<number[]>;
    clear(): void;
};
export declare function backendCommandMatches(command: unknown): boolean;
/** Coordinates all quit paths so asynchronous backend teardown runs once. */
export declare function createBackendShutdownCoordinator(teardown: () => Promise<void> | void): {
    run(): Promise<void>;
    hasStarted(): boolean;
};
