interface ApplyConnectionConfigAtomicallyOptions<TConfig, TRegistry> {
    apply: () => Promise<void>;
    nextConfig: TConfig;
    nextRegistry: TRegistry;
    /**
     * Optional reachability check (authenticated REST + a real WebSocket leg).
     * Runs BEFORE either file is written, so a rejected OAuth session or a
     * blocked /api/ws leaves the previous primary/current connection intact
     * rather than committing a gateway the app cannot actually reach.
     */
    preflight?: () => Promise<unknown>;
    previousConfig: TConfig;
    previousRegistry: TRegistry;
    writeConfig: (config: TConfig) => void;
    writeRegistry: (registry: TRegistry) => void;
}
/**
 * Commit the legacy config and v2 registry as one recoverable Apply boundary.
 * File replacement itself is atomic per file; this wrapper restores both
 * previous snapshots when the second write or synchronous re-home fails.
 */
export declare function applyConnectionConfigAtomically<TConfig, TRegistry>({ apply, nextConfig, nextRegistry, preflight, previousConfig, previousRegistry, writeConfig, writeRegistry }: ApplyConnectionConfigAtomicallyOptions<TConfig, TRegistry>): Promise<void>;
export {};
