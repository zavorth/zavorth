/**
 * backend-release-gate.ts
 *
 * The Windows pre-update unlock gate: after the desktop tree-kills its own
 * backends, decide when it is actually safe to hand off to the updater.
 *
 * Why this exists (#74805): `taskkill /T /F` returns once termination is
 * INITIATED, not completed. A dying `python.exe -m hermes_cli.main serve`
 * stays in the process table while it unmaps .pyd files (AV / NTFS filter
 * drivers stretch this out), and it need not hold the venv `hermes.exe` shim
 * at all — so a gate that only probes the shim can pass on its very first
 * iteration, with zero dwell, while the killed pythons are still
 * terminating. The venv-blocker scan downstream has no liveness filter; it
 * enumerates those dying processes as holders and aborts the hand-off.
 * Result: the FIRST update attempt from the footbar always failed, and the
 * manual retry (by which time the table had settled) succeeded.
 *
 * The gate therefore requires BOTH: the shim unlocked AND every PID we have
 * ever signalled to have actually left the process table. On deadline, the
 * old shim-only criterion is kept as the escape hatch — lingering PIDs past
 * 15s are the venv-blocker re-scan's job, not a new failure mode.
 *
 * Extracted into its own dependency-free module (no electron import) so the
 * gate's decision logic can be asserted directly with fake clocks and fake
 * process tables, following the backend-child.ts pattern.
 */
export interface ReleaseGateDeps {
    /** Probe the venv hermes.exe shim (real: O_RDWR open attempt). */
    isShimLocked: () => boolean;
    /** True while `pid` is still enumerable in the process table. */
    isPidAlive: (pid: number) => boolean;
    /**
     * Re-collect PIDs that may have (re)spawned since the initial sweep —
     * the supervised primary backend and pool entries. Called every pass.
     */
    collectStragglerPids: () => number[];
    /** Tree-kill (real: taskkill /PID n /T /F). */
    killProcessTree: (pid: number) => void;
    /** Async sleep; injectable so tests run on a fake clock. */
    sleep: (ms: number) => Promise<void>;
    /** Monotonic-enough clock; injectable for tests. */
    now: () => number;
    /** Log sink (real: rememberLog). */
    log: (line: string) => void;
}
export interface ReleaseGateResult {
    unlocked: boolean;
    /** PIDs we signalled that were still enumerable when the gate resolved. */
    lingeringPids: number[];
}
export declare const RELEASE_GATE_DEADLINE_MS = 15000;
export declare const RELEASE_GATE_POLL_MS = 300;
/**
 * Wait until the install is genuinely releasable: shim unlocked AND every
 * signalled PID gone — or the deadline passes.
 *
 * `initialPids` are the PIDs the caller already signalled (primary backend +
 * pool) before invoking the gate; stragglers collected on each pass are
 * killed and added to the same watch set.
 */
export declare function waitForBackendRelease(initialPids: number[], deps: ReleaseGateDeps, tag: string, deadlineMs?: number): Promise<ReleaseGateResult>;
/**
 * Liveness probe for a PID on Windows. `process.kill(pid, 0)` delivers
 * nothing; it only probes existence: EPERM ⇒ exists but inaccessible (still
 * alive), ESRCH ⇒ gone.
 */
export declare function isPidAliveWindows(pid: number): boolean;
