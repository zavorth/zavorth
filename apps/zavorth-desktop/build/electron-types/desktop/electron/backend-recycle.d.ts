/**
 * Recycle a Desktop-owned backend after a code-skew 503.
 *
 * Closing the local tunnel/child is not enough for SSH: `serve --isolated`
 * detaches with setsid/nohup, so a reconnect would reuse the still-alive
 * stale process via the lockfile. Kill the owned remote serve first (while
 * the SSH channel can still exec), then tear down the local child — the
 * same order as connection apply (#97046, #91668).
 */
export type RecycleOwnedBackendTarget = 'pool' | 'primary';
export interface RecycleOwnedBackendDeps {
    notifyApplied: () => void;
    primaryProfile: string;
    profile?: null | string;
    teardownPool: (profile: string) => Promise<void>;
    teardownPrimary: () => Promise<void>;
    teardownSsh: (profile: string) => Promise<void>;
}
export declare function recycleOwnedBackendTarget(profile: null | string | undefined, primaryProfile: string): RecycleOwnedBackendTarget;
export declare function recycleOwnedBackend(deps: RecycleOwnedBackendDeps): Promise<RecycleOwnedBackendTarget>;
