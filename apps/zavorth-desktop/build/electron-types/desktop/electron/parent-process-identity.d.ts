export type ParentWatchdogEnv = {
    HERMES_PARENT_PID: string;
    HERMES_PARENT_START_MARKER?: string;
    HERMES_PARENT_NONCE?: string;
    /** Spawn tag consumed by hermes_cli.process_identity (`v1:<install>:<purpose>:<spawner_pid>:<spawner_create_s>`).
     *  Install is `-` (unknown) from the Desktop — the Python side scopes by
     *  venv membership, so the tag only needs lineage, not install identity. */
    HERMES_SPAWN?: string;
};
export interface ParentStartMarkerResolverOptions {
    load: () => Promise<string>;
    onError?: (error: unknown) => void;
}
/**
 * Build the cross-runtime marker for Electron's own process without spawning
 * an OS helper. Electron reports milliseconds since the Unix epoch; the Python
 * watchdog converts its exact Windows FILETIME to the same representation.
 */
export declare function electronProcessStartMarker(pid: number, ownPid: number, creationTime: unknown): string | null;
/** Cache a successful parent marker while allowing a transient failure to retry. */
export declare function createParentStartMarkerResolver(options: ParentStartMarkerResolverOptions): () => Promise<string | null>;
/**
 * Keep the watchdog's marker and nonce atomic. A failed marker probe degrades
 * to the legacy PID-only watchdog instead of preventing the backend spawn.
 */
export declare function parentWatchdogEnv(pid: number, startMarker: string | null, nonce: string): ParentWatchdogEnv;
/** Build the `HERMES_SPAWN` tag mirrored by hermes_cli/process_identity.py.
 *  The Desktop only ever spawns backend servers, so purpose is `serve`; the
 *  spawner create-time is derived from the same `winms:` marker the parent
 *  watchdog uses (seconds, 3 decimals), `-` when the marker probe failed. */
export declare function spawnTag(pid: number, startMarker: string | null): string;
