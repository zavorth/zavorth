export declare const STALE_LOCK_MIN_AGE_MS: number;
export declare const LOCK_NAMES: string[];
export declare function clearStaleGitLocks(repoRoot: string, { minAgeMs, isGitRunning }?: {
    minAgeMs?: number;
    isGitRunning?: () => Promise<boolean>;
}): Promise<string[]>;
