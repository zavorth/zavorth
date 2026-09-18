export declare const REMOTE_LIVENESS_TIMEOUT_MS = 10000;
export declare const POOLED_REMOTE_DISPATCH_PROBE_TIMEOUT_MS = 2500;
export declare const REMOTE_LIVENESS_FAILURE_LIMIT = 3;
export declare const REMOTE_LIVENESS_FAILURE_WINDOW_MS = 60000;
export interface RemoteLivenessFailure {
    failures: number;
    shouldReset: boolean;
}
interface RemoteConnectionDescriptor {
    baseUrl?: null | string;
    mode?: null | string;
}
export interface RevalidateRemoteConnectionOptions<TConnection extends RemoteConnectionDescriptor> {
    connectionPromise: Promise<TConnection>;
    currentConnectionPromise: () => null | Promise<TConnection>;
    log: (message: string) => void;
    probe: (connection: TConnection, path: string, options: {
        timeoutMs: number;
    }) => Promise<unknown>;
    resetConnection: () => void;
    tracker: RemoteLivenessTracker;
}
export interface RemoteRevalidationResult {
    ok: true;
    rebuilt: boolean;
}
/**
 * Coalesces revalidation work for one cached connection promise.
 *
 * Every Desktop BrowserWindow owns a renderer gateway loop. When several
 * windows observe the same disconnect they can all ask the Electron main
 * process to revalidate the shared primary connection at once. Those calls
 * must count as one probe, not several consecutive failures.
 */
export declare class RemoteRevalidationCoordinator {
    #private;
    run<T>(connection: object, task: () => Promise<T>): Promise<T>;
}
interface EnsureHealthyPooledRemoteBackendForDispatchOptions<TConnection extends RemoteConnectionDescriptor> {
    connectionPromise: Promise<TConnection>;
    currentConnectionPromise: () => null | Promise<TConnection>;
    probe: (connection: TConnection, path: string, options: {
        timeoutMs: number;
    }) => Promise<unknown>;
    reconnect: () => Promise<TConnection>;
    retire: (error: unknown) => Promise<void> | void;
}
/**
 * Gate dispatch through a cheap health probe of the exact cached descriptor.
 *
 * A failed descriptor is retired before reconnecting, while identity checks
 * prevent a late probe from tearing down a replacement installed by another
 * caller. The caller should single-flight this function per cached promise so
 * concurrent dispatches share one retire/reconnect sequence.
 */
export declare function ensureHealthyPooledRemoteBackendForDispatch<TConnection extends RemoteConnectionDescriptor>({ connectionPromise, currentConnectionPromise, probe, reconnect, retire }: EnsureHealthyPooledRemoteBackendForDispatchOptions<TConnection>): Promise<TConnection>;
/**
 * Tracks consecutive remote liveness failures independently per gateway.
 * A successful probe clears the streak, and reaching the limit consumes it so
 * a rebuilt connection starts from a clean state.
 */
export declare class RemoteLivenessTracker {
    #private;
    constructor(failureLimit?: number, failureWindowMs?: number, now?: () => number);
    recordSuccess(baseUrl: string): void;
    recordFailure(baseUrl: string): RemoteLivenessFailure;
    clear(): void;
}
export interface PooledRemoteEntry<TConnection extends RemoteConnectionDescriptor = RemoteConnectionDescriptor> {
    connectionPromise?: null | Promise<TConnection>;
    process?: unknown;
    remoteBaseUrl?: null | string;
}
export interface RevalidatePooledRemoteBackendsOptions<TConnection extends RemoteConnectionDescriptor> {
    entries: Iterable<[string, PooledRemoteEntry<TConnection>]>;
    log: (message: string) => void;
    probe: (connection: TConnection, path: string, options: {
        timeoutMs: number;
    }) => Promise<unknown>;
    stopBackend: (profile: string) => void;
    tracker: RemoteLivenessTracker;
}
/**
 * Probe pooled REMOTE descriptors and drop the dead ones.
 *
 * A pooled entry backed by a remote host has no child process, so the 'exit'
 * handler that clears a dead local backend never fires, and the renderer's
 * keepalive touch keeps the idle reaper off it. Without this the pool serves a
 * descriptor for an unreachable host indefinitely.
 *
 * Entries share the primary's failure policy, keyed per base URL, so a profile
 * pointing at the same host as another does not burn the streak twice as fast.
 */
export declare function revalidatePooledRemoteBackends<TConnection extends RemoteConnectionDescriptor>({ entries, log, probe, stopBackend, tracker }: RevalidatePooledRemoteBackendsOptions<TConnection>): Promise<{
    dropped: string[];
}>;
export interface RevalidateSuspectPooledRemoteBackendsOptions<TConnection extends RemoteConnectionDescriptor> {
    entries: Iterable<[string, PooledRemoteEntry<TConnection>]>;
    log: (message: string) => void;
    probe: (connection: TConnection, path: string, options: {
        timeoutMs: number;
    }) => Promise<unknown>;
    /** Re-dial a retired pool key so the tunnel is rebuilt eagerly, not on the next click. */
    rebuild: (poolKey: string) => Promise<unknown>;
    /** Tear down the dead descriptor (pool entry + SSH tunnel/master) for this key. */
    retire: (poolKey: string) => Promise<void> | void;
    tracker: RemoteLivenessTracker;
}
/**
 * Post-resume sweep of pooled REMOTE descriptors (#93910).
 *
 * After a sleep/wake or network restore every pooled SSH tunnel is suspect:
 * the SSH master died with the network, but the local forward's descriptor is
 * still cached and the renderer keepalive keeps the idle reaper off it. Unlike
 * the background policy in revalidatePooledRemoteBackends — which tolerates a
 * failure streak because transient blips are common in steady state — a
 * suspect descriptor that fails ONE bounded probe after resume is dead: retire
 * it immediately and rebuild, instead of serving "Gateway offline" through two
 * more failure rounds.
 *
 * Bounded by construction: one probe per remote entry per invocation, retire
 * and rebuild each awaited once; the caller coalesces invocations and applies
 * the resume holdoff, so there is no polling loop here. A failed retire skips
 * the rebuild (never dial on top of a descriptor that is still installed) and
 * a failed rebuild is logged and left for the renderer's normal reconnect
 * path — fail closed, never throw out of the sweep.
 */
export declare function revalidateSuspectPooledRemoteBackends<TConnection extends RemoteConnectionDescriptor>({ entries, log, probe, rebuild, retire, tracker }: RevalidateSuspectPooledRemoteBackendsOptions<TConnection>): Promise<{
    rebuilt: string[];
    retired: string[];
}>;
export declare const POWER_RESUME_REVALIDATION_HOLDOFF_MS = 15000;
export interface AttachPowerResumeRemoteRevalidationOptions {
    log: (message: string) => void;
    now?: () => number;
    powerMonitor: {
        on(event: 'resume' | 'unlock-screen', listener: () => void): unknown;
    };
    revalidate: () => Promise<unknown>;
}
/**
 * Wire the suspect-pool sweep to the Electron powerMonitor seam (#93910).
 *
 * Returns the trigger so tests (and the network-restore nudge, if main ever
 * wants one) can drive the exact code path the events run. The trigger is a
 * plain function: holdoff first (one sweep per wake window, never a hot
 * loop), then a fire-and-forget revalidation whose rejection is logged and
 * swallowed — a broken sweep must never take down the resume handler or wedge
 * future wakes.
 */
export declare function attachPowerResumeRemoteRevalidation({ log, now, powerMonitor, revalidate }: AttachPowerResumeRemoteRevalidationOptions): () => Promise<void>;
/**
 * Probe the cached primary remote connection and apply the failure policy.
 * The caller owns single-flight coordination; identity checks here ensure an
 * old async result cannot mutate or reset a replacement connection.
 */
export declare function revalidateRemoteConnection<TConnection extends RemoteConnectionDescriptor>({ connectionPromise, currentConnectionPromise, log, probe, resetConnection, tracker }: RevalidateRemoteConnectionOptions<TConnection>): Promise<RemoteRevalidationResult>;
export {};
