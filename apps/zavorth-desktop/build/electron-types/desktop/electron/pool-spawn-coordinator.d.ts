export type ReleaseLocalBackendSlot = () => void;
export type LocalBackendSpawnPriority = 'foreground' | 'background';
export type LocalBackendSpawnRequest = {
    acquired: Promise<ReleaseLocalBackendSlot>;
    cancel: () => boolean;
    promote: (priority: LocalBackendSpawnPriority) => boolean;
    /** False when the slot was granted without waiting behind the queue. */
    queued: boolean;
};
/**
 * Slot-wait timeout. Background hydrations set `silent` so call sites can fail
 * quiet instead of toasting a user-visible backend-start failure.
 */
export declare class LocalBackendSlotWaitTimeoutError extends Error {
    readonly priority: LocalBackendSpawnPriority;
    readonly silent: boolean;
    constructor(key: string, priority: LocalBackendSpawnPriority);
}
export declare function isBackgroundSlotWaitTimeout(error: unknown): boolean;
export declare function releaseLocalBackendSlotAfterExit(release: ReleaseLocalBackendSlot, waitForExit: () => Promise<void>): Promise<void>;
/**
 * Bounds the number of local profile backends that are starting or running.
 *
 * A lease is acquired immediately before local start work and is held until
 * the child exits or the start fails. Remote descriptors never call request().
 *
 * When the cap is at least 2, one slot is reserved for foreground (user-open)
 * requests so background roster hydration cannot occupy the whole pool.
 * Untagged acquire() is foreground, so existing cap tests still fill `limit`.
 */
export declare class LocalBackendSpawnCoordinator {
    #private;
    constructor(limit: number);
    get activeCount(): number;
    get limit(): number;
    /**
     * Adopt a new cap at runtime (the pool size is a live device preference).
     * Raising it drains waiters into the newly freed slots immediately; lowering
     * it never revokes a granted slot — the running backends simply stay over
     * the cap until they exit, and LRU eviction (main.ts) converges the pool.
     */
    setLimit(limit: number): void;
    get queuedCount(): number;
    request(key: string, options?: {
        timeoutMs?: number;
        priority?: LocalBackendSpawnPriority;
    }): LocalBackendSpawnRequest;
    acquire(key: string): Promise<ReleaseLocalBackendSlot>;
}
