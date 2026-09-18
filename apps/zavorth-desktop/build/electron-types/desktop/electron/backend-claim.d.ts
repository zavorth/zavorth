/**
 * backend-claim.ts
 *
 * The start-marker probe and the claim decision for a freshly spawned local
 * backend child, extracted from main.ts so the policy is testable without
 * booting Electron — including on a Windows CI lane that drives the probe
 * with REAL PowerShell (`processStartMarker` shells out to powershell.exe).
 *
 * Why this exists (#93608): `claimBackendChild` used to hard-fail on ANY
 * probe error — `Get-Process` timing out on a PowerShell 5.1 cold start
 * (see #87169) killed a perfectly healthy backend, the renderer "repaired"
 * by respawning, and the next probe timeout killed that one too. The rule is
 * now the same one `createParentStartMarkerResolver` already applies to the
 * parent marker: a failed probe against a LIVE child degrades to PID-only
 * identity instead of killing the child; only a child that actually DIED
 * keeps the fail-closed throw (now carrying its stderr tail, so the real
 * exit reason reaches desktop.log and the boot UI).
 */
export declare function execText(command: string, args: string[], { timeout }?: {
    timeout?: number;
}): Promise<string>;
/**
 * Probe budget for the ORPHAN-REAP path (matchesParent / matchesIdentity /
 * stopOwnedBackend). The claim path keeps the full 30s headroom — a freshly
 * spawned backend's marker is load-bearing and a slow probe must not kill a
 * healthy child (#93608). Reap only needs to tell "same process" from "gone
 * or reused" for OLD records, and the ownership file can accumulate dozens of
 * them (one per profile per launch), so a 30s budget per record would let a
 * cold PowerShell 5.1 stall boot for minutes (#87169). 5s is plenty for a
 * warm probe; a timeout degrades to "unknown" and the record is preserved for
 * the next launch instead of blocking boot.
 */
export declare const REAP_PROBE_TIMEOUT_MS = 5000;
/**
 * Cross-platform process start marker: a value that changes when a PID is
 * reused, so `pid + marker` identifies one specific process incarnation.
 * Throws when the probe fails — callers decide what a failure means (see
 * `claimDecision` / `probeStartMarker`).
 */
export declare function processStartMarker(pid: number, timeoutMs?: number): Promise<string>;
export type StartMarkerProbe = {
    ok: true;
    startMarker: string;
} | {
    ok: false;
    reason: string;
};
/** Run the marker probe, converting a throw into a value the pure decision can consume. */
export declare function probeStartMarker(pid: number, probe?: (pid: number) => Promise<string>): Promise<StartMarkerProbe>;
/**
 * Degraded identity marker recorded when the start-marker probe failed but
 * the child was verifiably alive. It satisfies the ownership schema (a
 * non-empty startMarker) while telling identity matchers that only PID
 * liveness — plus the command-line check layered on top — can be verified.
 */
export declare function pidOnlyStartMarker(pid: number): string;
export declare function isPidOnlyStartMarker(startMarker: unknown): boolean;
export type ClaimDecision = {
    action: 'claim';
    startMarker: string;
} | {
    action: 'degrade';
    reason: string;
} | {
    action: 'fail';
    reason: string;
};
/**
 * Pure claim policy for a freshly spawned backend child:
 *
 * - probe succeeded            → claim with the full start marker (unchanged).
 * - probe failed, child ALIVE  → degrade to PID-only identity; NEVER kill a
 *                                healthy backend over a flaky identity probe.
 * - probe failed, child DEAD   → fail closed; the child's death is the real
 *                                story and the caller attaches its stderr tail.
 */
export declare function claimDecision(childAlive: boolean, probe: StartMarkerProbe): ClaimDecision;
export interface BackendOutputTail {
    /** Attach stdout/stderr data listeners to a just-spawned child. */
    attach(child: {
        stdout?: {
            on: (event: 'data', listener: (chunk: unknown) => void) => unknown;
        } | null;
        stderr?: {
            on: (event: 'data', listener: (chunk: unknown) => void) => unknown;
        } | null;
    }): void;
    append(chunk: unknown): void;
    /** The buffered tail (most recent `limit` characters), or ''. */
    text(): string;
    /** Human-readable suffix for error messages, or '' when nothing buffered. */
    describe(): string;
}
export declare const DEFAULT_OUTPUT_TAIL_LIMIT = 8192;
/**
 * Ring-buffered tail of a child's combined stdout+stderr, attached at SPAWN
 * time — before the claim, before the READY wait — so an early crash's real
 * stderr (traceback, missing module, bad config) survives into the ownership
 * error and the before-ready exit messages instead of a bare exit code.
 */
export declare function createBackendOutputTail(limit?: number): BackendOutputTail;
